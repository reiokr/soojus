import express from 'express';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, chmodSync, readdirSync, readFileSync, existsSync, statSync, writeFileSync, renameSync, unlinkSync } from 'node:fs';
import { randomBytes, randomUUID, createHash, timingSafeEqual } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readLuxtronik, readLuxParametersRaw, writeLuxParameterRaw, luxValues, errorName, LUX_ID, LUX_MAP, overlayDirect, verifyMapping, isUsable, votePower, updatePowerChoice } from './luxtronik.js';
import { buildLuxParameterSnapshot, keyLuxParameters, listLuxParameterSnapshots, readLuxParameterChanges, readLuxParameterSnapshot, saveLuxParameterSnapshot, snapshotLuxParametersIfDue } from './lux-parameters.js';
import { parseCirculation, planCirculation, scheduleForProgram, writeCirculationSettings } from './circulation.js';
import { createWeather, searchPlaces, WeatherError } from './weather.js';
import { validatePlace, DEFAULT_PLACE } from '../src/weather-logic.js';
import { readAirobot, airobotValues, isPrivateIPv4, decodeErrors, effectiveMode, MODE_TEXT, parseControl, applyControl, parseSettings, applySettings, ControlError } from './airobot.js';
import { listAudio, audioFileName, uniqueAudioName, AUDIO_EXT } from './audio.js';
import { AppError, validatePoint, validateZone, pointResults, csvCell } from './domain.js';
import { createStore, RETENTION_DAYS, ARCHIVE_MIN_AGE_DAYS, DAY_MS } from './store.js';
import { energyReport, MAX_DAYS } from './energy.js';
import { ensurePriceTable, syncPrices, pricesFor } from './prices.js';
import { buildHeatingCurve } from './heating-curve.js';
import { buildDhwCycles } from './dhw-cycles.js';
import { analyzeDhwUsage, detectPatternChange, scheduleCoverage } from './dhw-usage.js';
import { NOTIFY_KEY, NOTIFY_LOG_KEY, parseNotifications, publicNotifications, dueAlerts, dueNotifications, sendSms, kdeconnectDevices, notificationChannelReady } from './notifications.js';
import { createPushStore } from './push.js';
import { createLogger } from './log.js';
import { BACKUP_KEY, BackupError, applyPendingRestore, backupFile, createBackup, deleteBackup, listBackups, parseBackupSettings, runNightlyBackup, saveUpload, stageRestore, validateBackup } from './backup.js';
import { advanceNext, beginRun, defaultLegionella, endRun, legionellaAction, legionellaPoke, legionellaPlateau, legionellaStop, normalizeLegionella, shiftAfterManual, WEEKDAY_NAMES } from './legionella.js';
import { ANALYSIS_PARAMS, MODE_NAMES, errorWindow, mean } from './analysis.js';
import { createRecentWrites } from './recent-writes.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = Number(process.env.PORT || 3210);
const origin = process.env.APP_ORIGIN || `http://localhost:${port}`;
const apiBase = 'https://api.myuplink.com';
const dataDir = path.join(root, 'data');
mkdirSync(dataDir, { recursive: true, mode: 0o700 });
const logger = createLogger({ dir: path.join(dataDir, 'logs') });
try { chmodSync(path.join(root, '.env'), 0o600); } catch {}
const dbFile = path.join(dataDir, 'soojus.sqlite');
const backupDir = path.join(dataDir, 'backups');
// Kasutaja üleslaaditud muusika: data-kataloogis, seega jääb alles ka konteineri uuendamisel.
const userAudioDir = path.join(dataDir, 'audio');
mkdirSync(userAudioDir, { recursive: true, mode: 0o700 });
const audioDir = () => path.join(root, process.argv.includes('--production') ? 'dist/audio' : 'public/audio');
const MAX_AUDIO_FILE = 40 * 1024 * 1024, MAX_AUDIO_TOTAL = 1024 * 1024 * 1024;
// Taaste rakendatakse enne andmebaasi avamist; nii ei jää pooleldi asendatud baasi.
try {
  const restored = applyPendingRestore({ dir: backupDir, dbFile });
  if (restored?.restored) logger.info(`Soojus: andmebaas taastatud varukoopiast ${restored.name}`);
} catch (e) { logger.error(`Soojus: taastamine ebaõnnestus: ${e.message}`); }
const db = new DatabaseSync(dbFile);
chmodSync(dbFile, 0o600);
db.exec(`PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS samples (device TEXT, point TEXT, time TEXT, value REAL, label TEXT, unit TEXT, PRIMARY KEY(device,point,time));
CREATE TABLE IF NOT EXISTS audit (id INTEGER PRIMARY KEY, time TEXT, device TEXT, action TEXT, detail TEXT);
CREATE INDEX IF NOT EXISTS samples_time ON samples(time);
CREATE TABLE IF NOT EXISTS pump_errors (time TEXT NOT NULL, code INTEGER NOT NULL, seen TEXT NOT NULL, PRIMARY KEY(time, code));`);
// Maakontuuri vedelikku kutsutakse neutraalselt soojakandjaks: ümbernimeta ka varem salvestatud mõõtepunktide sildid.
db.exec(`UPDATE samples SET label = REPLACE(REPLACE(REPLACE(REPLACE(label, 'Alkoholi', 'Soojakandja'), 'alkoholi', 'soojakandja'), 'Alkohol', 'Soojakandja'), 'alkohol', 'soojakandja') WHERE label LIKE '%lkohol%';
UPDATE samples SET label = REPLACE(label, 'Soojakandjai', 'Soojakandja') WHERE label LIKE '%Soojakandjai%'`);
const { compact, archiveSamples } = createStore(db, root);
ensurePriceTable(db);
const getSetting = key => { const row = db.prepare('SELECT value FROM settings WHERE key=?').get(key); return row ? JSON.parse(row.value) : null; };
const setSetting = (key, value) => db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)').run(key, JSON.stringify(value));
// Tarbevee mustri triivi baas ja teated. Baas uuendatakse iga ajakava kirjutuse järel.
const USAGE_BASELINE_KEY = 'usagePatternBaseline';
const USAGE_NOTICE_KEY = 'usagePatternNotice';
const USAGE_ACK_KEY = 'usagePatternAck';
const PATTERN_DAYS = 14;
const pushStore = createPushStore(db, getSetting, setSetting);
const audit = (device, action, detail) => db.prepare('INSERT INTO audit(time,device,action,detail) VALUES(?,?,?,?)').run(new Date().toISOString(), device, action, JSON.stringify(detail));
function credentials() { return getSetting('credentials') || { clientId: process.env.MYUPLINK_CLIENT_ID, clientSecret: process.env.MYUPLINK_CLIENT_SECRET }; }
let tokenFlight;
async function tokenRequest(params) {
  const c = credentials();
  if (!c.clientId || !c.clientSecret) throw new AppError('Ühendamiseks sisesta myUplinki rakenduse võtmed.', 401);
  const response = await fetch(`${apiBase}/oauth/token`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: c.clientId, client_secret: c.clientSecret, ...params }), signal: AbortSignal.timeout(20000) }).catch(e => { throw timeoutError(e, 20); });
  if (!response.ok) throw new AppError('myUplink ei kinnitanud ühendust. Kontrolli rakenduse võtmeid või logi uuesti sisse.', 401);
  const value = await response.json();
  if (!value.access_token) throw new AppError('myUplink ei tagastanud ligipääsutõendit.', 502);
  const stored = { ...value, expiresAt: Date.now() + Number(value.expires_in || 3600) * 1000 };
  setSetting('token', stored);
  return stored;
}
async function accessToken() {
  if (getSetting('disconnected')) throw new AppError('Ühendus on katkestatud. Ühenda seadete vaates uuesti.', 401);
  const t = getSetting('token');
  if (t?.expiresAt > Date.now() + 60000) return t.access_token;
  if (!tokenFlight) tokenFlight = tokenRequest(t?.refresh_token ? { grant_type: 'refresh_token', refresh_token: t.refresh_token } : { grant_type: 'client_credentials', scope: 'READSYSTEM WRITESYSTEM' }).finally(() => { tokenFlight = null; });
  return (await tokenFlight).access_token;
}
let backoffUntil = 0;
// Ajastus- ja võrguvead tõlgime arusaadavaks, mitte ei näita "The operation was aborted due to timeout".
function timeoutError(e, seconds = 25) {
  if (e?.name === 'TimeoutError' || e?.name === 'AbortError') return new AppError(`myUplink ei vastanud ${seconds} sekundi jooksul. Proovi uuesti.`, 504);
  return e;
}
// Korduvkatse lühikeste võrgutõrgete puhul (nt aeglane myUplink) – üksik tõrge ei tohi tsüklit rikkuda.
async function retry(fn, attempts = 3, delayMs = 1500) {
  let last;
  for (let i = 0; i < attempts; i++) {
    try { return await fn(); } catch (e) { last = e; if (i < attempts - 1) await new Promise(r => setTimeout(r, delayMs)); }
  }
  throw last;
}
async function upstream(url, options = {}) {
  if (Date.now() < backoffUntil) throw new AppError('myUplink palus päringutega oodata. Proovi minuti pärast.', 429);
  const response = await fetch(`${apiBase}${url}`, { ...options, headers: { Authorization: `Bearer ${await accessToken()}`, Accept: 'application/json', 'Accept-Language': 'et-EE', ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...options.headers }, signal: AbortSignal.timeout(25000) }).catch(e => { throw timeoutError(e, 25); });
  if (!response.ok) {
    if (response.status === 429) backoffUntil = Date.now() + Math.min(300000, Math.max(60000, Number(response.headers.get('retry-after') || 60) * 1000));
    const messages = { 401: 'myUplinki sessioon vajab uuesti ühendamist.', 403: 'myUplink ei luba seda toimingut. Kontrolli õigusi ja Premium-teenust.', 404: 'Seade ei paku seda funktsiooni.', 409: 'Seadistus on vastuolus seadme praeguse olekuga.', 429: 'myUplinki päringulimiit on täis. Proovi minuti pärast.' };
    throw new AppError(messages[response.status] || `myUplink tagastas vea (${response.status}).`, response.status);
  }
  if (response.status === 204) return null;
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}
const cache = new Map();
async function cached(url, ttl = 60000, force = false, staleOk = false) {
  const old = cache.get(url);
  // Lehe esimene värvimine ei tohi jääda myUplinki ootele: anna viimane hea vastus kohe
  // ja uuenda seda taustal. Muudatused kasutavad force=true, mis välistab vana vastuse.
  if (!force && staleOk && old?.value !== undefined) {
    if (!(old.until > Date.now()) && !old.flight) {
      const flight = upstream(url).then(value => { cache.set(url, { value, until: Date.now() + ttl }); return value; })
        .catch(error => { const current = cache.get(url); if (current?.value !== undefined) cache.set(url, { ...current, flight: null }); else cache.delete(url); throw error; });
      cache.set(url, { ...old, flight });
      flight.catch(() => {});
    }
    return old.value;
  }
  if (!force && old?.until > Date.now()) return old.value;
  if (old?.flight) return old.flight;
  const flight = upstream(url).then(value => { cache.set(url, { value, until: Date.now() + ttl }); return value; }).catch(error => { cache.delete(url); throw error; });
  cache.set(url, { ...old, flight });
  return flight;
}
const enc = encodeURIComponent;
let systemsSavedJson = '';
async function fetchSystems() {
  try {
    const all = [];
    let complete = false;
    for (let page = 1; page <= 50 && !complete; page++) {
      const data = await cached(`/v2/systems/me?page=${page}&itemsPerPage=100`, 300000, false, true);
      all.push(...(data.systems || []));
      if (!data.systems?.length || all.length >= data.numItems || data.systems.length < 100) complete = true;
    }
    if (!complete) throw new AppError('Süsteemide loend ületas toetatud mahu.', 502);
    const json = JSON.stringify(all);
    if (json !== systemsSavedJson) { systemsSavedJson = json; setSetting('systemsSnapshot', all); }
    return all;
  } catch (e) {
    // myUplink ei vasta: kasuta viimast head seadmete loendit, et otseandmetega pump töötaks edasi (ainult kui otseandmed on kasutatavad).
    const saved = getSetting('systemsSnapshot');
    if (Array.isArray(saved) && saved.length && !getSetting('disconnected') && isUsable(luxState)) { upstreamProblem = e.message; return saved; }
    throw e;
  }
}
async function systems() {
  const saved = getSetting('systemsSnapshot');
  const key = '/v2/systems/me?page=1&itemsPerPage=100';
  // Värske lehe avamisel ei pea ootama pilve: näita salvestatud seadmete loendit ja uuenda taustal.
  if (Array.isArray(saved) && saved.length && !getSetting('disconnected') && !cache.get(key)?.value) {
    fetchSystems().catch(() => {});
    return saved;
  }
  return fetchSystems();
}
async function ownedDevice(id) { for (const s of await systems()) if (s.devices?.some(d => d.id === id)) return s; throw new AppError('Seadet ei leitud sinu süsteemidest.', 404); }
async function ownedSystem(id) { const s = (await systems()).find(s => s.systemId === id); if (!s) throw new AppError('Süsteemi ei leitud.', 404); return s; }
function record(id, points) {
  const insert = db.prepare('INSERT OR IGNORE INTO samples VALUES(?,?,?,?,?,?)');
  db.exec('BEGIN');
  try {
    for (const p of points) if (p.value !== null && p.value !== '' && Number.isFinite(Number(p.value)) && p.timestamp && Number.isFinite(Date.parse(p.timestamp))) insert.run(id, String(p.parameterId), new Date(p.timestamp).toISOString(), Number(p.value), p.parameterName || p.parameterId, p.parameterUnit || '');
    db.exec('COMMIT');
  } catch (err) { db.exec('ROLLBACK'); throw err; }
}
const AIROBOT_ID = 'airobot';
const airobotConfig = () => getSetting('airobot');
const airobotState = { data: null, values: [], time: null, error: null };
let airobotBusy = false;
async function pollAirobot({ wait = false } = {}) {
  const cfg = airobotConfig();
  if (!cfg?.host) return;
  for (let i = 0; wait && airobotBusy && i < 60; i++) await new Promise(r => setTimeout(r, 100));
  if (airobotBusy) return;
  airobotBusy = true;
  try {
    const data = await readAirobot({ host: cfg.host });
    const values = airobotValues(data), time = new Date(Math.floor(Date.now() / 1000) * 1000).toISOString();
    record(AIROBOT_ID, values.map(v => ({ parameterId: v.id, parameterName: v.label, parameterUnit: v.unit, value: v.value, timestamp: time })));
    Object.assign(airobotState, { data, values, time, error: null });
  } catch (e) { airobotState.error = e.message; } finally { airobotBusy = false; }
}
const airobotView = () => {
  const cfg = airobotConfig(), d = airobotState.data;
  return { configured: Boolean(cfg?.host), host: cfg?.host || null, time: airobotState.time, error: airobotState.error, data: d,
    mode: d ? effectiveMode(d) : null, modeText: d ? MODE_TEXT[effectiveMode(d)] : null, errors: d ? decodeErrors(d.errorFlags) : [],
    points: airobotState.values.map(v => ({ parameterId: v.id, label: v.label, parameterUnit: v.unit, value: v.value })) };
};
// Soojuspumba kohtvõrguliides (Luxtronik, ainult lugemine): soojakandja temperatuurid, mida myUplinki API ei avalda.
const luxConfig = () => getSetting('luxtronik');
const luxParamsDir = path.join(dataDir, 'lux-params');
const luxState = { data: null, values: [], time: null, error: null, readAt: null, recordTime: null, verified: getSetting('luxVerified') && getSetting('luxVerified') === getSetting('luxtronik')?.host ? true : null };
let luxBusy = false;
const powerChoice = { source: getSetting('luxPowerSource') || null, votes: { acInput: 0, heatOutput: 0 }, strikes: 0 };
const savePowerChoice = () => { if ((getSetting('luxPowerSource') || null) !== powerChoice.source) setSetting('luxPowerSource', powerChoice.source); };
async function pollLux() {
  const cfg = luxConfig();
  if (!cfg?.host || luxBusy) return;
  luxBusy = true;
  try {
    const data = await readLuxtronik({ host: cfg.host }), values = luxValues(data), readAt = Date.now(), recordTime = new Date(Math.floor(readAt / 60000) * 60000).toISOString();
    Object.assign(luxState, { data, values, time: new Date(readAt).toISOString(), error: null, readAt, recordTime });
    const insertError = db.prepare('INSERT OR IGNORE INTO pump_errors(time, code, seen) VALUES(?,?,?)');
    for (const e of data.errors) insertError.run(e.time, e.code, new Date(readAt).toISOString());
    record(LUX_ID, values.map(v => ({ parameterId: v.id, parameterName: v.label, parameterUnit: v.unit, value: v.value, timestamp: recordTime })));
    // Sama minutiga pumba näidud ajalukku myUplinkist sõltumata, nii et ajalugu ei katke ka pilve katkestuse ajal.
    const pump = getSetting('pumpDevice'), snapshot = pump && snapshotFor(pump);
    if (pump && snapshot && isUsable(luxState)) record(pump, overlayDirect(snapshot, data, recordTime, { powerSource: powerChoice.source }).points.filter(p => p.source === 'direct'));
  } catch (e) { luxState.error = e.message; } finally { luxBusy = false; }
}
const pumpErrors = () => db.prepare('SELECT time, code FROM pump_errors ORDER BY time DESC LIMIT 30').all().map(e => ({ ...e, name: errorName(e.code) }));
const luxView = () => ({ errors: pumpErrors(), errorsAck: getSetting('pumpErrorsAck') || null, errors7d: db.prepare('SELECT COUNT(*) AS n FROM pump_errors WHERE time>=?').get(new Date(Date.now() - 7 * 86400000).toISOString()).n, configured: Boolean(luxConfig()?.host), host: luxConfig()?.host || null, time: luxState.time, error: luxState.error, data: luxState.data, usageNotice: getSetting(USAGE_NOTICE_KEY) || null,
  primary: isUsable(luxState), verified: luxState.verified, powerSource: powerChoice.source, powerVotes: powerChoice.votes, mismatch: luxState.verified === false, upstreamProblem, mapped: LUX_MAP.length,
  points: luxState.values.map(v => ({ parameterId: v.id, label: v.label, parameterUnit: v.unit, value: v.value })) });
async function historyDevice(id) {
  if (id === LUX_ID) { if (!luxConfig()?.host) throw new AppError('Soojuspumba kohtvõrguliidest pole seadistatud.', 404); return; }
  if (id !== AIROBOT_ID) return ownedDevice(id);
  if (!airobotConfig()?.host) throw new AppError('Ventilatsiooniseadet pole seadistatud.', 404);
}
// Viimane hea myUplinki vastus: kui pilv ei vasta, saab otseandmeid sellele peale kanda ja pump töötab edasi.
const lastGood = new Map(); let snapshotSavedAt = 0, rememberedPump = null, upstreamProblem = null;
const recentWrites = createRecentWrites();
function rememberPoints(id, data) {
  lastGood.set(id, data);
  if (Date.now() - snapshotSavedAt > 600000) { snapshotSavedAt = Date.now(); setSetting('pointsSnapshot', { id, at: new Date().toISOString(), data }); }
  if (rememberedPump !== id) { rememberedPump = id; setSetting('pumpDevice', id); }
}
function snapshotFor(id) { const m = lastGood.get(id); if (m) return m; const saved = getSetting('pointsSnapshot'); return saved?.id === id && Array.isArray(saved.data) ? saved.data : null; }
async function fetchPoints(id, force = false) {
  let data, fromSnapshot = false;
  try {
    data = await cached(`/v2/devices/${enc(id)}/points`, 60000, force, !force);
    if (!Array.isArray(data)) throw new AppError('Seadme näitude vastus ei olnud loend.', 502);
    upstreamProblem = null;
    if (luxState.data && luxState.readAt) {
      luxState.verified = verifyMapping(data, luxState.data).ok;
      const host = luxConfig()?.host;
      if (luxState.verified === true && host && getSetting('luxVerified') !== host) setSetting('luxVerified', host);
      if (isUsable(luxState)) { updatePowerChoice(powerChoice, votePower(data, luxState.data), data, luxState.data); savePowerChoice(); }
    }
  } catch (e) {
    const snapshot = snapshotFor(id);
    if (!snapshot || !isUsable(luxState)) throw e;
    data = snapshot; fromSnapshot = true; upstreamProblem = e.message;
  }
  if (isUsable(luxState)) data = overlayDirect(data, luxState.data, luxState.recordTime, { powerSource: powerChoice.source }).points;
  // Pilv võib kirjutuse järel hetk aega vana väärtust näidata – näita seni kirjutatut.
  data = recentWrites.apply(id, data);
  // Snapshot peab sisaldama sama allikat, mida parasjagu näidatakse (otseandurid, mitte pilve vana väärtus),
  // muidu hüppab näit vahemällu jäämise ja snapshot'i vahel.
  rememberPoints(id, data);
  record(id, fromSnapshot ? data.filter(p => p.source === 'direct') : data);
  return data;
}
async function points(id, force = false) {
  const url = `/v2/devices/${enc(id)}/points`;
  // Pärast serveri taaskäivitust (tühi mäluvahemälu) anna viimane hea vastus kohe,
  // lisa värsked otseandmed ja uuenda myUplinki andmeid taustal.
  if (!force && !cache.get(url)?.value) {
    const snapshot = snapshotFor(id);
    if (snapshot) {
      fetchPoints(id).catch(() => {});
      const data = isUsable(luxState) ? overlayDirect(snapshot, luxState.data, luxState.recordTime, { powerSource: powerChoice.source }).points : snapshot;
      return recentWrites.apply(id, data);
    }
  }
  return fetchPoints(id, force);
}
const app = express();
app.disable('x-powered-by');
app.use((req, res, next) => {
  const host = req.headers.host;
  if (![new URL(origin).host, `127.0.0.1:${port}`].includes(host)) return res.status(403).json({ error: 'Lubamatu host.' });
  res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY', 'Cache-Control': 'no-store' });
  if (req.path.startsWith('/api') && !['GET', 'HEAD'].includes(req.method) && (req.headers.origin !== origin || req.headers['x-soojus-request'] !== '1')) return res.status(403).json({ error: 'Päring peab tulema Soojuse rakendusest.' });
  if (req.headers['sec-fetch-site'] === 'cross-site' && req.path.startsWith('/api')) return res.status(403).json({ error: 'Ristsaidi päring ei ole lubatud.' });
  next();
});
app.use(express.json({ limit: '32kb' }));
app.get('/api/audio', (req, res) => {
  const files = [...listAudio(audioDir()), ...listAudio(userAudioDir, '/user-audio')];
  res.json({ files, limits: { fileBytes: MAX_AUDIO_FILE, totalBytes: MAX_AUDIO_TOTAL } });
});
// Kasutaja muusika on eraldi teel, et see ei seguneks kujutise sees olevate lugudega.
app.get('/user-audio/:file', (req, res, next) => {
  const name = req.params.file;
  if (!AUDIO_EXT.test(name) || name.startsWith('.') || path.basename(name) !== name) return next();
  const file = path.join(userAudioDir, name);
  if (!existsSync(file)) return next();
  res.sendFile(file, { headers: { 'Cache-Control': 'public, max-age=86400' } });
});
const uploadAudio = express.raw({ type: 'application/octet-stream', limit: MAX_AUDIO_FILE });
app.post('/api/audio', (req, res, next) => {
  if (Number(req.headers['content-length'] || 0) > MAX_AUDIO_FILE) return next(new AppError(`Fail on liiga suur (kuni ${Math.round(MAX_AUDIO_FILE / 1048576)} MB).`, 413));
  next();
}, uploadAudio, (req, res) => {
  if (typeof req.query.name !== 'string') throw new AppError('Faili nimi on puudu.');
  const name = audioFileName(req.query.name);
  if (!name) throw new AppError('Vali helifail (mp3, ogg, opus, m4a, aac, wav või flac).');
  if (!Buffer.isBuffer(req.body) || !req.body.length) throw new AppError('Fail on tühi.');
  const used = listAudio(userAudioDir).reduce((sum, file) => sum + file.size, 0);
  if (used + req.body.length > MAX_AUDIO_TOTAL) throw new AppError('Muusika salvestusruum on täis — kustuta vanu lugusid.', 413);
  const finalName = uniqueAudioName(userAudioDir, name);
  const temp = path.join(userAudioDir, `.upload-${randomUUID()}`);
  try {
    writeFileSync(temp, req.body, { mode: 0o600 });
    renameSync(temp, path.join(userAudioDir, finalName));
  } catch {
    try { unlinkSync(temp); } catch { /* temp ei pruugi tekkida */ }
    throw new AppError('Faili salvestamine ebaõnnestus.', 500);
  }
  res.json({ file: listAudio(userAudioDir, '/user-audio').find(file => file.name === finalName) });
});
app.delete('/api/audio/:name', (req, res) => {
  const name = req.params.name;
  if (!AUDIO_EXT.test(name) || name.startsWith('.') || path.basename(name) !== name) throw new AppError('Vale failinimi.');
  const file = path.join(userAudioDir, name);
  if (!existsSync(file)) throw new AppError('Faili ei leitud.', 404);
  unlinkSync(file);
  res.json({ ok: true });
});
app.get('/api/status', (req, res) => { const c = credentials(); const t = getSetting('token'); res.json({ configured: Boolean(c.clientId && c.clientSecret), connected: Boolean(t && !getSetting('disconnected')), callbackUrl: `${origin}/auth/callback`, pollSeconds: 60, collectorError, lastCollected, appVersion: '1.0.0' }); });
app.post('/api/connect', async (req, res) => {
  if (req.body.clientId || req.body.clientSecret) {
    if (typeof req.body.clientId !== 'string' || typeof req.body.clientSecret !== 'string' || req.body.clientSecret.length < 8) throw new AppError('Sisesta mõlemad rakenduse võtmed.');
    setSetting('credentials', { clientId: req.body.clientId.trim(), clientSecret: req.body.clientSecret.trim() });
    setSetting('token', null); cache.clear();
  }
  setSetting('disconnected', false);
  await accessToken();
  res.json({ connected: true });
});
app.post('/api/disconnect', (req, res) => { setSetting('disconnected', true); setSetting('token', null); cache.clear(); res.json({ ok: true }); });
app.get('/auth/start', (req, res) => {
  if (!credentials().clientId) return res.redirect('/?page=settings&authError=missing');
  const state = randomBytes(32).toString('hex');
  setSetting('oauthState', { hash: createHash('sha256').update(state).digest('hex'), expiry: Date.now() + 600000 });
  res.cookie('soojus_oauth', state, { httpOnly: true, sameSite: 'lax', secure: origin.startsWith('https'), maxAge: 600000, path: '/auth' });
  res.redirect(`${apiBase}/oauth/authorize?${new URLSearchParams({ response_type: 'code', client_id: credentials().clientId, scope: 'READSYSTEM WRITESYSTEM offline_access', redirect_uri: `${origin}/auth/callback`, state })}`);
});
app.get('/auth/callback', async (req, res) => {
  const saved = getSetting('oauthState'); const state = String(req.query.state || '');
  const cookie = req.headers.cookie?.split('; ').find(x => x.startsWith('soojus_oauth='))?.split('=')[1];
  if (!saved || saved.expiry < Date.now() || cookie !== state || !timingSafeEqual(Buffer.from(saved.hash), Buffer.from(createHash('sha256').update(state).digest('hex')))) return res.redirect('/?page=settings&authError=state');
  setSetting('oauthState', null); res.clearCookie('soojus_oauth', { path: '/auth' });
  if (req.query.error || typeof req.query.code !== 'string') return res.redirect('/?page=settings&authError=denied');
  try { await tokenRequest({ grant_type: 'authorization_code', code: req.query.code, redirect_uri: `${origin}/auth/callback` }); setSetting('disconnected', false); cache.clear(); res.redirect('/'); } catch { res.redirect('/?page=settings&authError=token'); }
});
app.get('/api/systems', async (req, res) => res.json(await systems()));
app.get('/api/devices/:id', async (req, res) => { await ownedDevice(req.params.id); res.json(await cached(`/v2/devices/${enc(req.params.id)}`, 300000, false, true)); });
app.get('/api/devices/:id/points', async (req, res) => { await ownedDevice(req.params.id); res.json(await points(req.params.id)); });
// Parameetrite kirjutamine on eraldi funktsioon, sest sama teed kasutab ka legionella graafik.
async function applyPointPatch(id, body) {
  const current = await points(id, true); const patch = {};
  for (const [pid, val] of Object.entries(body)) patch[pid] = validatePoint(current.find(p => p.parameterId === pid), val);
  // Zone temperature commands need the dedicated endpoint on some manufacturers.
  const result = {};
  const zoneCandidates = current.filter(p => Object.hasOwn(patch, p.parameterId) && p.zoneId && p.smartHomeCategories?.some(c => ['sh-indoorSpHeat', 'sh-indoorSpCool'].includes(c)));
  const zoneUrl = `/v2/devices/${enc(id)}/smart-home-zones`;
  const availableZones = zoneCandidates.length ? await cached(zoneUrl, 60000, true) : [];
  for (const p of zoneCandidates) {
    const field = p.smartHomeCategories.includes('sh-indoorSpCool') ? 'setpointCool' : 'setpointHeat';
    const zone = availableZones.find(z => z.zoneId === p.zoneId);
    if (!zone || zone[field] == null) continue;
    const patchBody = validateZone(zone, { [field]: Number(patch[p.parameterId]) });
    const reply = await upstream(`/v2/devices/${enc(id)}/zones/${enc(p.zoneId)}`, { method: 'PATCH', body: JSON.stringify(patchBody) });
    result[p.parameterId] = reply && Object.values(reply).length && Object.values(reply).every(v => String(v).toLowerCase() === 'modified') ? 'modified' : 'unknown';
    delete patch[p.parameterId]; cache.delete(zoneUrl);
  }
  if (Object.keys(patch).length) Object.assign(result, await upstream(`/v2/devices/${enc(id)}/points`, { method: 'PATCH', body: JSON.stringify(patch) }));
  const results = pointResults(result, Object.keys(body));
  // Järgmine GET ei tohi näidata kirjutuseelset snapshotti ega pilve hilinenud väärtust.
  const written = {};
  for (const item of results) if (item.success) written[item.id] = body[item.id];
  if (Object.keys(written).length) recentWrites.record(id, written);
  cache.delete(`/v2/devices/${enc(id)}/points`);
  return { results, allModified: results.every(x => x.success) };
}
app.patch('/api/devices/:id/points', async (req, res) => {
  await ownedDevice(req.params.id);
  if (!req.body || Array.isArray(req.body) || Object.keys(req.body).length < 1 || Object.keys(req.body).length > 20) throw new AppError('Vali 1–20 parameetrit.');
  const out = await applyPointPatch(req.params.id, req.body);
  audit(req.params.id, 'Parameetrite muutmine', { requested: req.body, results: out.results });
  res.json(out);
});
for (const name of ['smart-home-categories', 'smart-home-zones', 'firmware-info', 'aidMode']) app.get(`/api/devices/:id/${name}`, async (req, res) => { await ownedDevice(req.params.id); res.json(await cached(`/v2/devices/${enc(req.params.id)}/${name}`, 300000, false, true)); });
app.patch('/api/devices/:id/zones/:zone', async (req, res) => {
  await ownedDevice(req.params.id);
  const url = `/v2/devices/${enc(req.params.id)}/smart-home-zones`;
  const zones = await cached(url, 60000, true);
  const body = validateZone(zones.find(z => z.zoneId === req.params.zone), req.body);
  const result = await upstream(`/v2/devices/${enc(req.params.id)}/zones/${enc(req.params.zone)}`, { method: 'PATCH', body: JSON.stringify(body) });
  audit(req.params.id, 'Tsooni muutmine', { zone: req.params.zone, requested: body, result }); cache.delete(url);
  res.json({ result });
});
app.get('/api/systems/:id/mode', async (req, res) => { await ownedSystem(req.params.id); res.json(await cached(`/v2/systems/${enc(req.params.id)}/smart-home-mode`)); });
app.put('/api/systems/:id/mode', async (req, res) => {
  await ownedSystem(req.params.id);
  if (!['Default', 'Normal', 'Away', 'Vacation', 'Home'].includes(req.body.smartHomeMode)) throw new AppError('Tundmatu režiim.');
  const url = `/v2/systems/${enc(req.params.id)}/smart-home-mode`;
  await upstream(url, { method: 'PUT', body: JSON.stringify({ smartHomeMode: req.body.smartHomeMode }) }); cache.delete(url);
  audit(req.params.id, 'Kodurežiimi muutmine', req.body); res.json({ ok: true });
});
app.get('/api/systems/:id/subscriptions', async (req, res) => { await ownedSystem(req.params.id); res.json(await cached(`/v2/systems/${enc(req.params.id)}/subscriptions`, 300000)); });
app.get('/api/systems/:id/notifications', async (req, res) => {
  await ownedSystem(req.params.id);
  const page = Math.max(1, Math.min(10000, Number(req.query.page) || 1));
  res.json(await cached(`/v2/systems/${enc(req.params.id)}/notifications${req.query.active === 'true' ? '/active' : ''}?page=${Math.floor(page)}&itemsPerPage=20`));
});
// Ajavahemik: kas ?from=&to= (ISO, 1 min – 1 aasta) või ?hours= (viimased tunnid).
function historyWindow(query) {
  const from = Date.parse(query.from), to = Date.parse(query.to);
  if (Number.isFinite(from) && Number.isFinite(to) && to - from >= 60000 && to - from <= RETENTION_DAYS * 86400000) return { since: new Date(from).toISOString(), until: new Date(to).toISOString(), hours: (to - from) / 3600000 };
  const hours = Math.min(24 * RETENTION_DAYS, Math.max(1, Number(query.hours) || 24));
  return { since: new Date(Date.now() - hours * 3600000).toISOString(), until: '9999-12-31T00:00:00.000Z', hours };
}
// Andmeta vahemikud: kohad, kus ühegi antud seadme näitu ei salvestatud (üle 30 min), sh perioodi alguse ja lõpu puudujäägid.
function dataGaps(devices, since, until, slot = 600) {
  const gapAfter = Math.max(30 * 60000, slot * 2000);
  const times = db.prepare(`SELECT DISTINCT CAST(unixepoch(time)/? AS INTEGER)*? AS s FROM samples WHERE device IN (${devices.map(() => '?').join(',')}) AND time>=? AND time<? ORDER BY s`).all(slot, slot, ...devices, since, until).map(r => r.s * 1000);
  const gaps = [], edges = [Date.parse(since) - slot * 1000, ...times, Math.min(Date.parse(until), Date.now()) + slot * 1000];
  for (let i = 1; i < edges.length; i++) if (edges[i] - edges[i - 1] > gapAfter + slot * 1000) gaps.push({ from: new Date(edges[i - 1] + slot * 1000).toISOString(), to: new Date(edges[i] - (i === edges.length - 1 ? slot * 1000 : 0)).toISOString() });
  return gaps;
}
// Virtuaalne "toas vs väljas" ajalugu: välisõhk soojuspumbalt (?pump=&outdoor=) ja sisetemperatuur ventilatsiooni väljatõmbeõhult.
async function climateHistory(req, res) {
  const pump = String(req.query.pump || ''), outdoor = String(req.query.outdoor || '');
  await ownedDevice(pump);
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(outdoor)) throw new AppError('Vale välisõhu näit.', 400);
  if (!airobotConfig()?.host) throw new AppError('Ventilatsiooniseadet pole seadistatud.', 404);
  const { since, until, hours } = historyWindow(req.query), bucketSeconds = hours <= 24 ? 60 : hours <= 168 ? 600 : hours <= 720 ? 3600 : 86400;
  const query = db.prepare(`SELECT ? AS point, strftime('%Y-%m-%dT%H:%M:%fZ', CAST(unixepoch(time)/? AS INTEGER)*?, 'unixepoch') AS time, AVG(value) AS value FROM samples WHERE device=? AND point=? AND time>=? AND time<? GROUP BY CAST(unixepoch(time)/? AS INTEGER) ORDER BY time`);
  const rows = [['outdoor', pump, outdoor], ['indoor', AIROBOT_ID, 'extract_temp']].flatMap(([alias, device, point]) => query.all(alias, bucketSeconds, bucketSeconds, device, point, since, until, bucketSeconds));
  res.json({ rows, count: rows.length, limited: false, bucketSeconds, source: 'local', since, gaps: dataGaps([pump, AIROBOT_ID], since, until, bucketSeconds) });
}
// Ühendatud ajalugu: ?pump=<seadme id>&s=p:<näit>,a:<ventilatsiooni näit>,... (p = soojuspump, a = Airobot). Ühikute ühtsuse eest vastutab klient.
function parseMixSources(query) {
  const tokens = String(query.s || '').split(',').filter(Boolean);
  if (!tokens.length || tokens.length > 8) throw new AppError('Vali 1–8 näitu.', 400);
  return tokens.map(token => {
    const m = /^([pal]):([A-Za-z0-9_-]{1,40})$/.exec(token);
    if (!m) throw new AppError('Vale näit.', 400);
    return { token, kind: m[1], point: m[2] };
  });
}
async function mixHistory(req, res) {
  const sources = parseMixSources(req.query), pump = String(req.query.pump || '');
  const needPump = sources.some(x => x.kind === 'p'), needVent = sources.some(x => x.kind === 'a'), needLux = sources.some(x => x.kind === 'l');
  if (needPump) await ownedDevice(pump);
  if (needVent && !airobotConfig()?.host) throw new AppError('Ventilatsiooniseadet pole seadistatud.', 404);
  if (needLux && !luxConfig()?.host) throw new AppError('Soojuspumba kohtvõrguliidest pole seadistatud.', 404);
  const { since, until, hours } = historyWindow(req.query), deviceOf = x => x.kind === 'p' ? pump : x.kind === 'l' ? LUX_ID : AIROBOT_ID;
  if (req.query.format === 'csv') {
    res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="soojus-ajalugu.csv"' });
    const raw = db.prepare('SELECT time,value,label,unit FROM samples WHERE device=? AND point=? AND time>=? AND time<?');
    const all = sources.flatMap(x => raw.all(deviceOf(x), x.point, since, until).map(r => ({ ...r, point: x.token }))).sort((a, b) => a.time < b.time ? -1 : a.time > b.time ? 1 : 0);
    const { Readable } = await import('node:stream'), { pipeline } = await import('node:stream/promises');
    async function* chunks() {
      yield '\uFEFFAeg;Parameeter;Nimetus;Väärtus;Ühik\n';
      for (let i = 0; i < all.length; i += 500) yield all.slice(i, i + 500).map(r => [r.time, r.point, r.label, r.value, r.unit].map(csvCell).join(';') + '\n').join('');
    }
    try { await pipeline(Readable.from(chunks()), res); } catch { /* klient katkestas */ }
    return;
  }
  const bucketSeconds = hours <= 24 ? 60 : hours <= 168 ? 600 : hours <= 720 ? 3600 : 86400;
  const query = db.prepare(`SELECT ? AS point, strftime('%Y-%m-%dT%H:%M:%fZ', CAST(unixepoch(time)/? AS INTEGER)*?, 'unixepoch') AS time, AVG(value) AS value FROM samples WHERE device=? AND point=? AND time>=? AND time<? GROUP BY CAST(unixepoch(time)/? AS INTEGER) ORDER BY time`);
  const rows = sources.flatMap(x => query.all(x.token, bucketSeconds, bucketSeconds, deviceOf(x), x.point, since, until, bucketSeconds));
  res.json({ rows, count: rows.length, limited: false, bucketSeconds, source: 'local', since, gaps: dataGaps([...new Set(sources.map(deviceOf))], since, until, bucketSeconds) });
}
// Energia- ja kuluaruanne: soojus- ja elektrivõimsuse ööpäevane integraal.
app.get('/api/energy', async (req, res) => {
  const device = String(req.query.device || '');
  await historyDevice(device);
  const days = Math.max(1, Math.min(MAX_DAYS, Number(req.query.days) || 30));
  const to = new Date(), from = new Date(to.getTime() - days * DAY_MS);
  res.json(energyReport(db, { deviceId: device, from: from.toISOString(), to: to.toISOString(), luxId: LUX_ID }));
});
// Tarbevee tsüklid: kütmise/pauside ajalugu vee lehe jaoks.
app.get('/api/dhw/cycles', async (req, res) => {
  const device = String(req.query.device || '');
  await historyDevice(device);
  const days = Math.max(1, Math.min(30, Number(req.query.days) || 7));
  const to = new Date(), from = new Date(to.getTime() - days * DAY_MS);
  const rows = db.prepare(`SELECT substr(time,1,16) AS minute,
    AVG(CASE WHEN point='6' THEN value END) AS water,
    AVG(CASE WHEN point='7' THEN value END) AS target,
    AVG(CASE WHEN point='46' THEN value END) AS hw,
    AVG(CASE WHEN point='17' THEN value END) AS mode,
    AVG(CASE WHEN point='70' THEN value END) AS compressor,
    AVG(CASE WHEN point='21' THEN value END) AS power
    FROM samples WHERE device=? AND time>=? AND time<? AND point IN ('6','7','46','17','70','21')
    GROUP BY minute ORDER BY minute`).all(device, from.toISOString(), to.toISOString());
  const result = buildDhwCycles(rows.map(row => ({ time: `${row.minute}:00.000Z`, ...row })), { now: to.getTime() });
  res.json({ from: from.toISOString(), to: to.toISOString(), days, ...result });
});
// Tarbevee kasutuse muster: tõmbesündmuste sagedus nädalapäeva ja tunni kaupa.
const usageCache = new Map();
async function usageFor(device, days) {
  const key = `${device}|${days}`;
  const cached = usageCache.get(key);
  if (cached && Date.now() - cached.at < 300000) return cached.data;
  const to = new Date(), from = new Date(to.getTime() - days * DAY_MS);
  const rows = db.prepare(`SELECT substr(time,1,16) AS minute, AVG(value) AS water
    FROM samples WHERE device=? AND point='6' AND time>=? AND time<?
    GROUP BY minute ORDER BY minute`).all(device, from.toISOString(), to.toISOString());
  const data = analyzeDhwUsage(rows, { days, now: to.getTime() });
  usageCache.set(key, { at: Date.now(), data });
  return data;
}
app.get('/api/dhw/usage', async (req, res) => {
  const device = String(req.query.device || '');
  await historyDevice(device);
  const days = Math.max(1, Math.min(30, Number(req.query.days) || 30));
  const data = await usageFor(device, days);
  res.json({ ...data, notice: getSetting(USAGE_NOTICE_KEY) || null });
});
app.get('/api/dhw/notice', (req, res) => res.json(getSetting(USAGE_NOTICE_KEY) || null));
app.post('/api/dhw/notice/ack', (req, res) => {
  const notice = getSetting(USAGE_NOTICE_KEY);
  if (notice) {
    setSetting(USAGE_ACK_KEY, { id: notice.id, time: new Date().toISOString() });
    setSetting(USAGE_NOTICE_KEY, null);
    audit('local', 'usage-pattern-ack', { id: notice.id });
  }
  res.json({ ok: true });
});

// Ajakava rakendamise hetke katvus: baas, millega hilisemat mustrit võrrelda.
async function usageBaselineFor(view, time = new Date().toISOString()) {
  const device = getSetting('pumpDevice');
  if (!device || !view) return null;
  try {
    const usage = await usageFor(device, 30);
    const schedule = scheduleForProgram(view, view.program);
    const coverage = scheduleCoverage(usage, view.program, schedule);
    if (coverage == null) return null;
    return { time, device, program: view.program, coverage: Math.round(coverage * 1000) / 1000, schedule, source: 'apply' };
  } catch { return null; }
}

// Küttekõver: tagasivoolu siht (2) välisõhu (5) suhtes + tegelikud tööpunktid.
app.get('/api/heating-curve', async (req, res) => {
  const device = String(req.query.device || '');
  await historyDevice(device);
  const days = Math.max(7, Math.min(365, Number(req.query.days) || 30));
  const to = new Date(), from = new Date(to.getTime() - days * DAY_MS);
  const bucket = days <= 90 ? 600 : 3600;
  const rows = db.prepare(`SELECT strftime('%Y-%m-%dT%H:%M:%fZ', CAST(unixepoch(time)/? AS INTEGER)*?, 'unixepoch') AS time,
    AVG(CASE WHEN point='5' THEN value END) AS outdoor,
    AVG(CASE WHEN point='2' THEN value END) AS target,
    AVG(CASE WHEN point='1' THEN value END) AS "return",
    AVG(CASE WHEN point='0' THEN value END) AS supply,
    AVG(CASE WHEN point='70' THEN value END) AS compressor
    FROM samples WHERE device=? AND time>=? AND time<? AND point IN ('0','1','2','5','70')
    GROUP BY CAST(unixepoch(time)/? AS INTEGER) ORDER BY time`).all(bucket, bucket, device, from.toISOString(), to.toISOString(), bucket);
  // Värske kirjutus (nt kütte nihe) peab jõudma vastusesse enne järgmist 60 s mõõtmist.
  const last = id => {
    const written = recentWrites.get(device, id);
    return written != null && Number.isFinite(Number(written)) ? Number(written) : db.prepare('SELECT value FROM samples WHERE device=? AND point=? ORDER BY time DESC LIMIT 1').get(device, id)?.value ?? null;
  };
  const latest = { outdoor: last('5'), target: last('2'), return: last('1'), supply: last('0'), offset: last('5001'), limit: last('5700'), compressor: last('70') };
  res.json({ from: from.toISOString(), to: to.toISOString(), days, ...buildHeatingCurve(rows), latest });
});
// Börsihinna ajalugu (Nord Pool / Elering): tunnikeskmised hinnad kohalikus ajas, EUR/kWh ilma KM-ta.
let priceSync = null;
function syncPricesInBackground(from, to) {
  if (priceSync) return priceSync;
  priceSync = syncPrices(db, { from, to }).finally(() => { priceSync = null; });
  return priceSync;
}
app.get('/api/prices', (req, res) => {
  const days = Math.max(1, Math.min(365, Number(req.query.days) || 30));
  const to = new Date(), from = new Date(to.getTime() - days * DAY_MS);
  const prices = pricesFor(db, { from, to });
  const syncing = prices.length < days * 24 * 0.9;
  if (syncing) syncPricesInBackground(from, to);
  res.json({ from: from.toISOString(), to: to.toISOString(), source: 'elering', ok: !syncing, syncing, fetched: 0, error: null, prices });
});
app.get('/api/history/:id', async (req, res) => {
  if (req.params.id === 'climate') return climateHistory(req, res);
  if (req.params.id === 'mix') return mixHistory(req, res);
  await historyDevice(req.params.id);
  const { since, until, hours } = historyWindow(req.query);
  const params = [req.params.id, since, until, req.query.point || '', req.query.point || ''];
  const wantedPoints = String(req.query.points || '').split(',').filter(Boolean);
  const pointFilter = wantedPoints.length ? `AND point IN (${wantedPoints.map(() => '?').join(',')})` : '';
  if (req.query.format === 'csv') {
    res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="soojus-ajalugu.csv"' });
    // pipeline käsitleb vastusurvet ja kliendi katkestust; käsitsi 'drain'-ootus jäi suurte failide puhul seisma.
    const { Readable } = await import('node:stream'), { pipeline } = await import('node:stream/promises');
    const rows = db.prepare(`SELECT point,time,value,label,unit FROM samples WHERE device=? AND time>=? AND time<? AND (?='' OR point=?) ${pointFilter} ORDER BY time`);
    async function* chunks() {
      yield '\uFEFFAeg;Parameeter;Nimetus;Väärtus;Ühik\n';
      let lines = [];
      for (const r of rows.iterate(...params, ...wantedPoints)) { lines.push([r.time, r.point, r.label, r.value, r.unit].map(csvCell).join(';') + '\n'); if (lines.length >= 500) { yield lines.join(''); lines = []; } }
      if (lines.length) yield lines.join('');
    }
    try { await pipeline(Readable.from(chunks()), res); } catch { /* klient katkestas */ }
    return;
  }
  if (req.query.raw === '1' && req.query.point) {
    const prior = db.prepare('SELECT time,value FROM samples WHERE device=? AND point=? AND time<? ORDER BY time DESC LIMIT 1').get(req.params.id, req.query.point, since);
    const rows = db.prepare('SELECT time,value FROM samples WHERE device=? AND point=? AND time>=? AND time<? ORDER BY time LIMIT 20000').all(req.params.id, req.query.point, since, until);
    return res.json({ rows: prior ? [prior, ...rows] : rows, source: 'local', since });
  }
  const bucketSeconds = hours <= 24 ? 60 : hours <= 168 ? 600 : hours <= 720 ? 3600 : 86400;
  const rows = db.prepare(`SELECT point, strftime('%Y-%m-%dT%H:%M:%fZ', CAST(unixepoch(time)/? AS INTEGER)*?, 'unixepoch') AS time,
    AVG(value) AS value, label, unit FROM samples WHERE device=? AND time>=? AND time<? AND (?='' OR point=?) ${pointFilter} GROUP BY point, CAST(unixepoch(time)/? AS INTEGER) ORDER BY time`).all(bucketSeconds,bucketSeconds,...params,...wantedPoints,bucketSeconds);
  const gaps = dataGaps([req.params.id], since, until, bucketSeconds);
  res.json({ rows, count: rows.length, limited: false, bucketSeconds, source: 'local', since, gaps });
});
// Arhiveeri kõik andmed, mis on valitud kuupäevast vanemad: ekspordi CSV-faili ja eemalda
// aktiivsest andmebaasist. Uuemaid kui ARCHIVE_MIN_AGE_DAYS (365) päeva arhiveerida ei saa.
app.post('/api/archive', (req, res) => {
  const before = req.body?.before ? Date.parse(req.body.before) : NaN;
  if (!Number.isFinite(before)) throw new AppError('Vali arhiveerimise kuupäev.', 400);
  const limit = Date.now() - ARCHIVE_MIN_AGE_DAYS * DAY_MS;
  if (before > limit) throw new AppError(`Arhiveerida saab ainult andmeid, mis on vanemad kui ${ARCHIVE_MIN_AGE_DAYS} päeva.`, 400);
  const iso = new Date(before).toISOString();
  const result = archiveSamples({ from: '0000', to: iso, remove: true });
  audit('local', 'archive', { before: iso, ...result });
  res.json(result);
});
// Arhiivivaatur (ainult lugemine): failide loend, seeriate loend ja ajalugu otse CSV-failist.
const ARCHIVE_FILE_RE = /^[A-Za-z0-9._-]+\.csv$/;
function parseCsvLine(line) {
  const out = []; let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) { if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
    else if (ch === '"') q = true;
    else if (ch === ';') { out.push(cur); cur = ''; }
    else cur += ch;
  }
  out.push(cur); return out;
}
function readArchiveRows(name) {
  if (!ARCHIVE_FILE_RE.test(name)) throw new AppError('Vale arhiivifaili nimi.', 400);
  const file = path.join(root, 'data/archive', name);
  if (!existsSync(file)) throw new AppError('Arhiivifaili ei leitud.', 404);
  const rows = [];
  for (const line of readFileSync(file, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)) {
    if (!line) continue;
    const f = parseCsvLine(line);
    if (f.length < 6 || f[0] === 'Aeg') continue;
    const value = Number(f[4]);
    if (Number.isFinite(value)) rows.push({ time: f[0], device: f[1], point: f[2], label: f[3], value, unit: f[5] });
  }
  return rows;
}
app.get('/api/archive', (req, res) => {
  const dir = path.join(root, 'data/archive');
  let files = [];
  try { files = readdirSync(dir).filter(f => ARCHIVE_FILE_RE.test(f)).map(f => { const s = statSync(path.join(dir, f)); return { name: f, bytes: s.size, modified: s.mtime.toISOString() }; }).sort((a, b) => a.name < b.name ? 1 : -1); } catch {}
  res.json({ files });
});
app.get('/api/archive/:name/history', (req, res) => {
  const tokens = String(req.query.s || '').split(',').filter(Boolean);
  if (!tokens.length || tokens.length > 8) throw new AppError('Vali 1–8 seeriat.', 400);
  const { since, until, hours } = historyWindow(req.query);
  const bucketSeconds = hours <= 24 ? 60 : hours <= 168 ? 600 : hours <= 720 ? 3600 : 86400;
  const wanted = new Set(tokens), buckets = new Map();
  for (const r of readArchiveRows(req.params.name)) {
    const token = `${r.device}|${r.point}`;
    if (!wanted.has(token) || r.time < since || r.time >= until) continue;
    const b = Math.floor(Date.parse(r.time) / (bucketSeconds * 1000)) * bucketSeconds, key = `${token}|${b}`;
    const e = buckets.get(key) || { point: token, time: new Date(b * 1000).toISOString(), sum: 0, n: 0, label: r.label, unit: r.unit };
    e.sum += r.value; e.n++; buckets.set(key, e);
  }
  const rows = [...buckets.values()].map(e => ({ point: e.point, time: e.time, value: e.sum / e.n, label: e.label, unit: e.unit })).sort((a, b) => a.time < b.time ? -1 : a.time > b.time ? 1 : 0);
  res.json({ rows, count: rows.length, bucketSeconds, since, source: 'archive', gaps: [] });
});
app.get('/api/archive/:name', (req, res) => {
  const rows = readArchiveRows(req.params.name);
  const map = new Map();
  for (const r of rows) { const token = `${r.device}|${r.point}`; const s = map.get(token) || { token, device: r.device, point: r.point, label: r.label, unit: r.unit, count: 0 }; s.count++; map.set(token, s); }
  const series = [...map.values()].sort((a, b) => String(a.label).localeCompare(String(b.label)));
  res.json({ name: req.params.name, series, from: rows[0]?.time ?? null, to: rows.at(-1)?.time ?? null, rows: rows.length });
});
const weatherFor = createWeather();const currentPlace = () => { const saved = getSetting('location'); try { return saved ? validatePlace(saved) : DEFAULT_PLACE; } catch { return DEFAULT_PLACE; } };
const placeView = () => ({ ...currentPlace(), isDefault: !getSetting('location') });
app.get('/api/location', (req, res) => res.json(placeView()));
app.post('/api/location', (req, res) => {
  let place;
  try { place = validatePlace(req.body); } catch (e) { throw new AppError(e.message, 400); }
  setSetting('location', place); audit('location', 'location-change', place);
  res.json(placeView());
});
app.delete('/api/location', (req, res) => { setSetting('location', null); audit('location', 'location-reset', {}); res.json(placeView()); });
app.get('/api/location/search', async (req, res) => {
  try { res.json({ results: await searchPlaces(req.query.q) }); } catch (e) { throw new AppError(e instanceof WeatherError ? e.message : 'Otsing ebaõnnestus.', e instanceof WeatherError && /märki/.test(e.message) ? 400 : 502); }
});
app.get('/api/weather', async (req, res) => { const place = placeView(); res.json({ location: place, source: 'Open-Meteo', ...await weatherFor(place) }); });
app.get('/api/luxtronik', (req, res) => res.json(luxView()));

// Tarbevee tsirkulatsioonipump (Luxtronik ZIP). Kirjutamine on valge nimekirjaga
// ja nõuab serveripoolset administraatori parooli; enne kirjutamist tehakse täisvarukoopia.
const circulationCache = { at: 0, host: null, view: null };
const adminAttempts = new Map();
let circulationBusy = false;
const adminConfigured = () => Boolean(process.env.SOOJUS_ADMIN_PASSWORD);
function requireAdmin(req) {
  const expected = process.env.SOOJUS_ADMIN_PASSWORD;
  if (!expected) throw new AppError('Administraatori parool on seadistamata. Lisa serveri .env-i SOOJUS_ADMIN_PASSWORD.', 503);
  const key = req.ip || 'unknown', now = Date.now();
  const attempt = adminAttempts.get(key);
  if (attempt?.blockedUntil > now) throw new AppError('Liiga palju valesid katseid. Proovi 15 minuti pärast.', 429);
  const digest = value => createHash('sha256').update(value).digest();
  const given = String(req.body?.password || '');
  if (!given || !timingSafeEqual(digest(given), digest(expected))) {
    const count = (attempt?.count || 0) + 1;
    adminAttempts.set(key, { count, blockedUntil: count >= 5 ? now + 15 * 60000 : 0 });
    throw new AppError('Vale administraatori parool.', 401);
  }
  adminAttempts.delete(key);
}
async function circulationView(force = false) {
  const cfg = luxConfig();
  if (!cfg?.host) throw new AppError('Soojuspumba kohtvõrguliides pole seadistatud.', 404);
  if (!force && circulationCache.host === cfg.host && Date.now() - circulationCache.at < 30000 && circulationCache.view) return circulationCache.view;
  const view = { configured: true, host: cfg.host, admin: adminConfigured(), last: getSetting('luxCirculationLast') || null, ...parseCirculation(await readLuxParametersRaw({ host: cfg.host })) };
  Object.assign(circulationCache, { at: Date.now(), host: cfg.host, view });
  return view;
}
app.get('/api/luxtronik/circulation', async (req, res) => { res.json(await circulationView()); });
app.post('/api/luxtronik/circulation', async (req, res) => {
  requireAdmin(req);
  if (circulationBusy) throw new AppError('Eelmine kirjutus on veel pooleli. Proovi hetke pärast uuesti.', 409);
  const cfg = luxConfig();
  if (!cfg?.host) throw new AppError('Soojuspumba kohtvõrguliides pole seadistatud.', 404);
  circulationBusy = true;
  try {
    const beforeParams = await readLuxParametersRaw({ host: cfg.host });
    const before = parseCirculation(beforeParams);
    if (!before.zip) throw new AppError('Luxtroniku OUT2 on BLP (tarbevee laadimispump), mitte tsirkulatsioonipump.', 409);
    let plan;
    try { plan = planCirculation(beforeParams, req.body); } catch (e) { throw new AppError(e.message, 400); }
    if (!plan.writes.length) return res.json({ ok: true, changed: false, view: await circulationView(true) });
    // Enne kirjutamist täisvarukoopia; kui see ebaõnnestub, ei kirjutata midagi.
    let backup, backupFile;
    try {
      const snapshot = await buildLuxParameterSnapshot({ host: cfg.host });
      backup = saveLuxParameterSnapshot(snapshot, luxParamsDir);
      // Iga kirjutuse eel eraldi täisvarukoopia, sest päevane snapshot võib olla hommikune.
      backupFile = path.join(luxParamsDir, `circulation-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
      writeFileSync(backupFile, readFileSync(backup.latest), { mode: 0o600 });
    } catch (e) { throw new AppError(`Varukoopiat ei saanud teha, seetõttu ei muudetud midagi: ${e.message}`, 502); }
    let result;
    try {
      result = await writeCirculationSettings({ host: cfg.host, input: req.body, read: readLuxParametersRaw, write: writeLuxParameterRaw });
    } catch (e) { throw new AppError(`Kirjutamine ebaõnnestus: ${e.message}`, 502); }
    const snapshotOf = view => ({ program: view.program, onMinutes: view.onMinutes, offMinutes: view.offMinutes, schedule: scheduleForProgram(view, view.program) });
    const last = { time: new Date().toISOString(), host: cfg.host, before: snapshotOf(result.before), after: snapshotOf(result.after), backup: backupFile, changed: result.target?.writes?.length ?? plan.writes.length };
    setSetting('luxCirculationLast', last);
    audit(LUX_ID, 'circulation-write', { ...last, writes: plan.writes.map(({ index, value, before }) => ({ index, value, before })) });
    // Uus ajakava on nüüd baas: edaspidi võrreldakse viimase 14 päeva mustrit selle katvusega.
    const baseline = await usageBaselineFor(result.after);
    if (baseline) setSetting(USAGE_BASELINE_KEY, baseline);
    setSetting(USAGE_NOTICE_KEY, null);
    setSetting(USAGE_ACK_KEY, null);
    circulationCache.at = 0;
    res.json({ ok: true, changed: result.changed, backup: backupFile, last, view: await circulationView(true) });
  } finally { circulationBusy = false; }
});

// Mustri triivi kontroll: kui ajakava rakendamisest on möödas vähemalt 14 päeva,
// võrdle viimase 14 päeva katvust baasiga ja tee vajadusel rakendusesisene teade.
let patternBusy = false;
async function usagePatternTick() {
  if (patternBusy) return;
  const device = getSetting('pumpDevice'), cfg = luxConfig();
  if (!device || !cfg?.host) return;
  let baseline = getSetting(USAGE_BASELINE_KEY);
  if (!baseline) {
    const last = getSetting('luxCirculationLast');
    if (!last?.time || !last?.after) return;
    patternBusy = true;
    try {
      const usage = await usageFor(device, 30);
      const after = last.after;
      if (![0, 1, 2].includes(after.program)) return;
      const schedule = after.schedule || scheduleForProgram(after, after.program);
      const coverage = scheduleCoverage(usage, after.program, schedule);
      if (coverage == null) return;
      baseline = { time: last.time, device, program: after.program, coverage: Math.round(coverage * 1000) / 1000, schedule, source: 'applied' };
      setSetting(USAGE_BASELINE_KEY, baseline);
    } catch { return; } finally { patternBusy = false; }
  }
  if (baseline.device !== device) return;
  if (Date.now() - Date.parse(baseline.time) < PATTERN_DAYS * DAY_MS) return;
  const ack = getSetting(USAGE_ACK_KEY);
  if (ack?.time && Date.parse(ack.time) > Date.parse(baseline.time) && Date.now() - Date.parse(ack.time) < PATTERN_DAYS * DAY_MS) return;
  if (getSetting(USAGE_NOTICE_KEY)) return;
  patternBusy = true;
  try {
    const view = await circulationView(true);
    if (!view.zip) return;
    const recent = await usageFor(device, PATTERN_DAYS);
    const result = detectPatternChange({ baselineCoverage: baseline.coverage, recent, currentProgram: view.program, currentSchedule: scheduleForProgram(view, view.program) });
    if (!result.changed) return;
    const notice = {
      id: `${baseline.time}|${Math.round(result.recentCoverage * 100)}|${Math.round(result.suggestedCoverage * 100)}`,
      time: new Date().toISOString(), baselineTime: baseline.time, baselineCoverage: baseline.coverage,
      recentCoverage: Math.round(result.recentCoverage * 1000) / 1000, suggestedCoverage: Math.round(result.suggestedCoverage * 1000) / 1000,
      events: result.events, days: PATTERN_DAYS, suggested: recent.suggested
    };
    setSetting(USAGE_NOTICE_KEY, notice);
    audit(LUX_ID, 'usage-pattern-notice', notice);
    logger.info(`Soojus: tarbevee muster muutus (${Math.round(result.recentCoverage * 100)}% vs baas ${Math.round(baseline.coverage * 100)}%)`);
  } catch (e) { logger.error(`Soojus: mustri kontroll ebaõnnestus: ${e.message}`); } finally { patternBusy = false; }
}

// 3003 seadete päevane snapshot: nimekiri + olulisemad väärtused. Täisversioon: /api/luxtronik/parameters/latest
app.get('/api/luxtronik/parameters', (req, res) => {
  const latest = readLuxParameterSnapshot(luxParamsDir, 'latest');
  res.json({
    latest: latest ? { time: latest.time, host: latest.host, count: latest.count, key: keyLuxParameters(latest), changes: latest.changes || [] } : null,
    files: listLuxParameterSnapshots(luxParamsDir)
  });
});
app.get('/api/luxtronik/parameters/changes/:date', (req, res) => {
  const date = req.params.date;
  if (date !== 'latest' && !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new AppError('Vale kuupäev.', 400);
  res.json({ date, changes: readLuxParameterChanges(luxParamsDir, date) });
});
app.get('/api/luxtronik/parameters/:date', (req, res) => {
  const date = req.params.date;
  if (date !== 'latest' && !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new AppError('Vale kuupäev.', 400);
  const snapshot = readLuxParameterSnapshot(luxParamsDir, date);
  if (!snapshot) throw new AppError('Snapshoti ei leitud.', 404);
  res.json(snapshot);
});
app.post('/api/luxtronik/parameters/snapshot', async (req, res) => {
  const cfg = luxConfig();
  if (!cfg?.host) throw new AppError('Soojuspumba kohtvõrguliidest pole seadistatud.', 404);
  const snapshot = await buildLuxParameterSnapshot({ host: cfg.host });
  const saved = saveLuxParameterSnapshot(snapshot, luxParamsDir);
  audit(LUX_ID, 'luxtronik-parameters', { file: saved.file, changes: saved.changes.length });
  res.json({ ok: true, time: snapshot.time, file: saved.file, changes: saved.changes, key: keyLuxParameters(snapshot) });
});
app.post('/api/luxtronik', async (req, res) => {
  const host = String(req.body?.host || '').trim();
  if (!isPrivateIPv4(host)) throw new AppError('Sisesta kohtvõrgu IPv4 aadress, näiteks 192.168.1.20.', 400);
  try { await readLuxtronik({ host }); } catch (e) { throw new AppError(`Soojuspumbaga ei saanud ühendust: ${e.message} Kontrolli aadressi ja et pump kuulab porti 8889.`, 502); }
  setSetting('luxtronik', { host }); audit(LUX_ID, 'luxtronik-connect', { host });
  Object.assign(luxState, { data: null, values: [], time: null, error: null, readAt: null, recordTime: null, verified: getSetting('luxVerified') === host ? true : null });
  await pollLux();
  res.json(luxView());
});
// Esilehe veateate "Peida": märgib kõik praegu teadaolevad vead nähtuks. Logi ise jääb alles ja uus viga tõstab teate uuesti nähtavale.
app.post('/api/luxtronik/errors/ack', (req, res) => {
  const latest = db.prepare('SELECT MAX(time) AS t FROM pump_errors').get().t;
  if (latest) setSetting('pumpErrorsAck', latest);
  res.json(luxView());
});
app.delete('/api/luxtronik', (req, res) => {
  setSetting('luxtronik', null); audit(LUX_ID, 'luxtronik-disconnect', {});
  Object.assign(luxState, { data: null, values: [], time: null, error: null, readAt: null, recordTime: null, verified: null });
  res.json(luxView());
});
app.get('/api/airobot', (req, res) => res.json(airobotView()));
app.post('/api/airobot', async (req, res) => {
  const host = String(req.body?.host || '').trim();
  if (!isPrivateIPv4(host)) throw new AppError('Sisesta kohtvõrgu IPv4 aadress, näiteks 192.168.1.20.', 400);
  try { await readAirobot({ host }); } catch (e) { throw new AppError(`Seadmega ei saanud ühendust: ${e.message} Kontrolli, et seadmes on Modbus TCP sisse lülitatud.`, 502); }
  setSetting('airobot', { host }); audit(AIROBOT_ID, 'airobot-connect', { host });
  Object.assign(airobotState, { data: null, values: [], time: null, error: null });
  await pollAirobot();
  res.json(airobotView());
});
async function writeAirobot(req, res, parse, apply, action) {
  const cfg = airobotConfig();
  if (!cfg?.host) throw new AppError('Ventilatsiooniseadet pole seadistatud.', 404);
  let plan;
  try { plan = parse(req.body); } catch (e) { throw new AppError(e instanceof ControlError ? e.message : 'Vale sisend.', 400); }
  for (let i = 0; airobotBusy && i < 60; i++) await new Promise(r => setTimeout(r, 100));
  if (airobotBusy) throw new AppError('Seade on hõivatud, proovi hetke pärast uuesti.', 503);
  airobotBusy = true;
  try { await apply({ host: cfg.host }, plan); }
  catch (e) { throw new AppError(`Seadmesse ei õnnestunud kirjutada: ${e.message}`, 502); }
  finally { airobotBusy = false; }
  audit(AIROBOT_ID, action, req.body);
  await pollAirobot({ wait: true });
  res.json(airobotView());
}
app.post('/api/airobot/settings', (req, res) => writeAirobot(req, res, parseSettings, applySettings, 'airobot-settings'));
app.post('/api/airobot/control', (req, res) => writeAirobot(req, res, parseControl, applyControl, 'airobot-control'));
app.delete('/api/airobot', (req, res) => {
  setSetting('airobot', null); audit(AIROBOT_ID, 'airobot-disconnect', {});
  Object.assign(airobotState, { data: null, values: [], time: null, error: null });
  res.json(airobotView());
});
// ---- Legionella (bakterikaitse) graafik ------------------------------------
// Seadme oma programm on ainult nädalane; siin juhime "kõrgendatud tarbevett" ise ja lülitame
// selle pärast kestust välja, et kuu-/kahenädalane rütm oleks võimalik ja miski ei jääks sisse.
const LEGIONELLA_KEY = 'legionella';
const legionellaConfig = () => getSetting(LEGIONELLA_KEY);
const saveLegionella = cfg => setSetting(LEGIONELLA_KEY, cfg);

async function legionellaDevice() {
  const all = await systems();
  const ids = all.flatMap(s => (s.devices || []).map(d => d.id));
  const saved = getSetting('pumpDevice');
  return saved && ids.includes(saved) ? saved : ids[0] || null;
}

async function legionellaStart(cfg, device, now = Date.now(), manual = false) {
  // 6146 = kõrgendatud siht (tsooni kaudu), 6147 = kestus sekundites, 25001 = kõrgendatud tarbevesi sisse.
  const out = await retry(() => applyPointPatch(device, { 6146: cfg.target, 6147: cfg.durationMin * 60, 25001: 1 }));
  if (!out.allModified) throw new AppError('Seade ei kinnitanud kõrgendatud tarbevee käivitamist.');
  const next = beginRun(cfg, now);
  next.startFailures = 0; next.lastError = null;
  if (manual) next.nextRun = shiftAfterManual(next, now);
  saveLegionella(next);
  audit(device, 'Legionella programm', { action: 'start', manual, target: cfg.target, durationMin: cfg.durationMin });
  return next;
}

async function legionellaTick() {
  const cfg = legionellaConfig();
  if (!cfg || (!cfg.enabled && !cfg.running)) return;
  const now = Date.now();
  if (cfg.running) {
    try {
      const device = await legionellaDevice();
      let temp = null;
      if (device) {
        const list = await points(device);
        temp = Number(list.find(p => p.parameterId === '6')?.value);
        if (Number.isFinite(temp) && (cfg.running.maxTemp == null || temp > cfg.running.maxTemp)) { cfg.running.maxTemp = temp; saveLegionella(cfg); }
        // Jälgi, millal temperatuur viimati tõusis – kui see jääb 30 miniks seisma, lõpetame.
        if (Number.isFinite(temp) && (cfg.running.lastTemp == null || temp > cfg.running.lastTemp + 0.2)) {
          cfg.running.lastTemp = temp; cfg.running.lastTempAt = new Date(now).toISOString(); saveLegionella(cfg);
        }
      }
      if (legionellaStop(cfg, temp, now) || legionellaPlateau(cfg, temp, now)) {
        // Lõpetame ka tsooni režiimi, et seade jääks tavalisse olekusse.
        if (device) await retry(() => applyPointPatch(device, { 25001: 0, 40009: 0 }));
        audit(device || 'local', 'Legionella programm', { action: 'stop', maxTemp: cfg.running.maxTemp });
        saveLegionella({ ...endRun(cfg, now), lastError: null });
        return;
      }
      // Seadme 30-minutiline boost-aken lõpeb enne 63 °C-d – kinnitame sihi uuesti.
      if (device && legionellaPoke(cfg, temp, now)) {
        await retry(() => applyPointPatch(device, { 6146: cfg.running.target, 6147: cfg.durationMin * 60, 25001: 1 }));
        cfg.running.pokeAt = new Date(now).toISOString(); cfg.lastError = null;
        saveLegionella(cfg);
        audit(device, 'Legionella programm', { action: 're-arm', temp });
      }
    } catch (e) {
      saveLegionella({ ...cfg, lastError: e.message });
    }
    return;
  }
  const action = legionellaAction(cfg, now);
  if (action === 'skip') { saveLegionella({ ...cfg, nextRun: advanceNext(cfg, now) }); return; }
  if (action !== 'start') return;
  try {
    const device = await legionellaDevice();
    if (!device) throw new AppError('Seadet ei leitud.');
    await legionellaStart(cfg, device, now);
  } catch (e) {
    const fails = (cfg.startFailures || 0) + 1;
    const lastError = e.message || 'Tundmatu viga.';
    // Anna paar minutit järjest proovida (aeglane myUplink), alles siis jäta see kord vahele.
    if (fails >= 5) saveLegionella({ ...cfg, startFailures: 0, lastError, nextRun: advanceNext(cfg, now) });
    else saveLegionella({ ...cfg, startFailures: fails, lastError });
    audit('local', 'Legionella programm', { action: 'error', attempt: fails, error: lastError });
  }
}

app.get('/api/legionella', async (req, res) => {
  const cfg = legionellaConfig() || defaultLegionella();
  let device = null;
  try { device = await legionellaDevice(); } catch { /* ühenduseta */ }
  res.json({ ...cfg, device, weekdays: WEEKDAY_NAMES });
});
app.post('/api/legionella', (req, res) => {
  const cfg = normalizeLegionella(req.body, legionellaConfig());
  // Kui jooks on parasjagu käimas, järgib see uut sihti (nt 63 → 60 lõpetab jooksu kohe,
  // kui paak on juba 60 °C juures).
  if (cfg.running && Number(cfg.target) !== Number(cfg.running.target)) cfg.running = { ...cfg.running, target: cfg.target };
  cfg.lastError = null; cfg.startFailures = 0;
  saveLegionella(cfg);
  audit('local', 'Legionella programm', { enabled: cfg.enabled, weeks: cfg.weeks, weekday: cfg.weekday, time: cfg.time, target: cfg.target, durationMin: cfg.durationMin });
  res.json(cfg);
});
app.post('/api/legionella/run', async (req, res) => {
  const cfg = legionellaConfig() || defaultLegionella();
  if (cfg.running) throw new AppError('Legionella programm juba töötab.');
  const device = await legionellaDevice();
  if (!device) throw new AppError('Seadet ei leitud.');
  res.json(await legionellaStart(cfg, device, Date.now(), true));
});

// ---- Nutikad SMS-teavitused -------------------------------------------------
function notificationState() {
  const lux = luxView(), newest = lux.errors?.[0], direct = lux.data, vent = airobotState.data;
  const acked = newest && lux.errorsAck && Date.parse(newest.time) <= Date.parse(lux.errorsAck);
  const pumpError = newest && !acked && Date.now() - Date.parse(newest.time) < 24 * 3600000 ? newest : null;
  const leg = legionellaConfig();
  const lastSample = db.prepare('SELECT MAX(time) AS time FROM samples').get()?.time;
  return {
    pumpError,
    ventFilter: Boolean(vent?.switches?.filterAlert),
    co2: vent?.co2 ?? null,
    legionella: leg?.lastError ? { error: leg.lastError, time: leg.lastRun || null } : null,
    staleSince: lastSample && Date.now() - Date.parse(lastSample) > 30 * 60000 ? lastSample : null,
    dhw: direct?.temperatures?.hotWater ?? null,
    dhwTarget: direct?.temperatures?.hotWaterSet ?? null,
    indoor: vent?.temperatures?.extract ?? null,
    outdoor: direct?.temperatures?.outdoor ?? vent?.temperatures?.outside ?? null,
    humidity: vent?.humidity?.extract ?? null,
    ventRunning: vent?.fans ? ((Number(vent.fans.supplyRpm) || 0) > 0 || (Number(vent.fans.extractRpm) || 0) > 0) : null,
    ventCo2: vent?.co2 ?? null,
    ventMode: vent?.settings ? effectiveMode(vent) : null,
    ventLevel: vent?.fans?.supplyLevel ?? vent?.settings?.manualFanLevel ?? null,
    compressor: Boolean(direct?.outputs?.compressor)
  };
}
let notifyBusy = false;
const notifySince = {};
async function notificationTick() {
  if (notifyBusy) return;
  const config = getSetting(NOTIFY_KEY);
  const sms = Boolean(config?.smsEnabled && notificationChannelReady(parseNotifications(config)));
  const push = Boolean(config?.pushEnabled && pushStore.count() > 0);
  if (!sms && !push) return;
  const log = getSetting(NOTIFY_LOG_KEY) || { lastSent: {}, sent: [] };
  const due = dueAlerts({ settings: config, state: notificationState(), log, now: Date.now(), since: notifySince });
  if (!due.length) return;
  notifyBusy = true;
  try {
    for (const alert of due) {
      const time = new Date().toISOString();
      const errors = [];
      let sent = false;
      if (sms) {
        try { await sendSms(config, alert.text); sent = true; }
        catch (e) { errors.push(`SMS: ${e.message}`); }
      }
      if (push) {
        try {
          const result = await pushStore.send({ title: 'Soojus', body: alert.text, url: '/', tag: alert.key });
          if (result.sent > 0) sent = true;
          if (result.failed > 0) errors.push(`Push: ${result.failed} ebaõnnestus`);
        } catch (e) { errors.push(`Push: ${e.message}`); }
      }
      // Ka ebaõnnestunud katse jätab cooldown'i, et vigane konfiguratsioon ei saadaks iga 5 minuti tagant uut katset.
      log.lastSent[alert.key] = time;
      log.sent.unshift({ time, key: alert.key, text: alert.text, ok: sent, error: errors.join('; ') || undefined });
      log.sent = log.sent.slice(0, 100);
      setSetting(NOTIFY_LOG_KEY, log);
    }
  } finally { notifyBusy = false; }
}
app.get('/api/notifications/settings', (req, res) => res.json(publicNotifications(getSetting(NOTIFY_KEY) || {})));
app.get('/api/notifications/kdeconnect', async (req, res) => res.json(await kdeconnectDevices()));
app.post('/api/notifications/settings', (req, res) => {
  try {
    const next = parseNotifications(req.body, getSetting(NOTIFY_KEY));
    setSetting(NOTIFY_KEY, next);
    audit('local', 'Teavitused', { smsEnabled: next.smsEnabled, pushEnabled: next.pushEnabled, provider: next.provider });
    res.json(publicNotifications(next));
  } catch (e) { throw new AppError(e.message, 400); }
});
app.post('/api/notifications/test', async (req, res) => {
  const config = parseNotifications(req.body, getSetting(NOTIFY_KEY));
  if (config.provider !== 'telegram' && !config.phone) throw new AppError('Sisesta telefoninumber.', 400);
  const time = new Date().toISOString(), log = getSetting(NOTIFY_LOG_KEY) || { lastSent: {}, sent: [] };
  try {
    await sendSms(config, 'Soojus: testteavitus. Teavitused töötavad.');
    log.sent.unshift({ time, key: 'test', text: 'Testteavitus', ok: true });
    setSetting(NOTIFY_LOG_KEY, { ...log, sent: log.sent.slice(0, 100) });
    res.json({ ok: true });
  } catch (e) {
    log.sent.unshift({ time, key: 'test', text: 'Testteavitus', ok: false, error: e.message });
    setSetting(NOTIFY_LOG_KEY, { ...log, sent: log.sent.slice(0, 100) });
    throw new AppError(e.message, 502);
  }
});
app.get('/api/notifications/log', (req, res) => res.json(getSetting(NOTIFY_LOG_KEY) || { lastSent: {}, sent: [] }));

// ---- Web Push ---------------------------------------------------------------
app.get('/api/push/key', (req, res) => res.json({ publicKey: pushStore.publicKey(), count: pushStore.count() }));
app.get('/api/push/status', (req, res) => res.json({ publicKey: pushStore.publicKey(), count: pushStore.count(), devices: pushStore.list() }));
app.post('/api/push/subscribe', (req, res) => {
  try {
    const count = pushStore.subscribe(req.body?.subscription, req.body?.label);
    audit('local', 'Push-tellimus', { devices: count });
    res.json({ ok: true, count });
  } catch (e) { throw new AppError(e.message, 400); }
});
app.post('/api/push/unsubscribe', (req, res) => {
  const count = pushStore.unsubscribe(req.body?.endpoint);
  audit('local', 'Push-tellimus eemaldatud', { devices: count });
  res.json({ ok: true, count });
});
app.post('/api/push/test', async (req, res) => {
  const result = await pushStore.send({ title: 'Soojus', body: 'Test-push. Teavitused töötavad.', url: '/', tag: 'test' });
  if (!result.total) throw new AppError('Ükski seade pole push-teavitusi tellinud.', 400);
  if (!result.sent) throw new AppError('Push-teavitust ei õnnestunud saata. Tellimus võib olla aegunud – luba push uuesti.', 502);
  res.json(result);
});

// ---- Varukoopiad ja taastamine ---------------------------------------------
const backupSettings = () => parseBackupSettings(getSetting(BACKUP_KEY) || {});
app.get('/api/backups', (req, res) => {
  const files = listBackups(backupDir);
  const latestAuto = files.find(file => file.kind === 'auto');
  // Pärast taastamist võib salvestatud olek olla varukoopia hetkest vana või puududa;
  // näita siis viimast automaatset faili, mitte tühja rida.
  const status = getSetting('backupStatus') || (latestAuto ? { time: latestAuto.createdAt, ok: true, name: latestAuto.name, bytes: latestAuto.bytes } : null);
  res.json({ settings: backupSettings(), files, status });
});
app.post('/api/backups', (req, res) => {
  try {
    const result = createBackup(db, backupDir, 'manual');
    audit('local', 'Varukoopia', { name: result.name, bytes: result.bytes });
    res.json(result);
  } catch (e) { throw new AppError(`Varukoopia loomine ebaõnnestus: ${e.message}`, 500); }
});
app.post('/api/backups/settings', (req, res) => {
  const next = parseBackupSettings(req.body);
  setSetting(BACKUP_KEY, next);
  audit('local', 'Varukoopia seaded', next);
  res.json(next);
});
app.post('/api/backups/upload', express.raw({ type: 'application/octet-stream', limit: '512mb' }), (req, res) => {
  try {
    const result = saveUpload(backupDir, req.body);
    audit('local', 'Varukoopia üleslaadimine', { name: result.name, bytes: result.bytes });
    res.json(result);
  } catch (e) { throw new AppError(e.message, 400); }
});
app.post('/api/backups/restore', (req, res) => {
  try {
    const name = String(req.body?.name || '');
    validateBackup(backupFile(backupDir, name));
    // Enne taastamist tee jooksvast baasist turvakoopia, mida saab alati tagasi võtta.
    const safety = createBackup(db, backupDir, 'pre-restore');
    stageRestore({ dir: backupDir, name, safety: safety.name });
    audit('local', 'Varukoopia taastamine', { name, safety: safety.name });
    const automatic = Boolean(process.env.INVOCATION_ID) || process.env.SOOJUS_AUTO_RESTART === '1';
    res.json({ ok: true, restartRequired: true, automatic, safety: safety.name });
    // systemd (Restart=on-failure) taaskäivitab teenuse; marker rakendub käivitusel.
    if (automatic) setTimeout(() => process.exit(1), 1000).unref?.();
  } catch (e) { throw new AppError(`Taastamist ei saanud ette valmistada: ${e.message}`, 400); }
});
app.get('/api/backups/:name', (req, res) => {
  try { res.download(backupFile(backupDir, req.params.name), req.params.name); }
  catch (e) { throw new AppError(e.message, 404); }
});
app.delete('/api/backups/:name', (req, res) => {
  try {
    deleteBackup(backupDir, req.params.name);
    audit('local', 'Varukoopia kustutamine', { name: req.params.name });
    res.json({ ok: true });
  } catch (e) { throw new AppError(e.message, 404); }
});

// ---- Vigade analüüs ---------------------------------------------------------
// Iga vea kohta keskmistame töötingimused vahetult enne viga ja võrdleme tavalise tööga
// (kompressor töötab). Vastus sobib nii tabeliks kui ka koodipõhiseks võrdluseks.
app.get('/api/analysis/errors', (req, res) => {
  const days = Math.min(3650, Math.max(1, Number(req.query.days) || 90));
  const from = new Date(Date.now() - days * 86400000).toISOString();
  const errors = db.prepare('SELECT time, code FROM pump_errors WHERE time>=? ORDER BY time DESC LIMIT 500').all(from);
  const codes = db.prepare('SELECT code, COUNT(*) n, MAX(time) last FROM pump_errors WHERE time>=? GROUP BY code ORDER BY n DESC').all(from).map(c => ({ ...c, name: errorName(c.code) }));
  const daily = db.prepare("SELECT substr(time,1,10) day, COUNT(*) n FROM pump_errors WHERE time>=? GROUP BY day ORDER BY day").all(from);
  const ids = ANALYSIS_PARAMS.map(p => p[0]);
  const baselineRows = db.prepare(`SELECT s.point, AVG(s.value) v, COUNT(*) n FROM samples s JOIN samples c ON c.time=s.time AND c.point='70' AND c.value=1 WHERE s.time>=? AND s.point IN (${ids.map(() => '?').join(',')}) GROUP BY s.point`).all(from, ...ids);
  const baseline = Object.fromEntries(baselineRows.map(r => [r.point, r.v]));
  const avg = db.prepare('SELECT AVG(value) v FROM samples WHERE point=? AND time>=? AND time<?');
  const modeAt = db.prepare('SELECT value FROM samples WHERE point=? AND time<? ORDER BY time DESC LIMIT 1');
  const list = errors.map(e => {
    const w = errorWindow(e.time), ctx = {};
    if (w) for (const [id] of ANALYSIS_PARAMS) ctx[id] = avg.get(id, w.from, w.to)?.v ?? null;
    const mode = modeAt.get('17', e.time)?.value;
    return { time: e.time, code: e.code, name: errorName(e.code), mode: MODE_NAMES[mode] || null, ctx };
  });
  const compare = codes.map(c => ({
    code: c.code, name: errorName(c.code), count: c.n, last: c.last,
    params: Object.fromEntries(ANALYSIS_PARAMS.map(([id]) => {
      const vals = list.filter(e => e.code === c.code).map(e => e.ctx[id]).filter(v => Number.isFinite(v));
      return [id, vals.length ? { error: mean(vals), base: baseline[id] ?? null, n: vals.length } : null];
    }))
  }));
  res.json({ from, days, params: ANALYSIS_PARAMS.map(([id, label, unit]) => ({ id, label, unit })), codes, daily, errors: list, baseline, compare });
});

app.get('/api/audit', (req, res) => res.json(db.prepare('SELECT * FROM audit ORDER BY id DESC LIMIT 100').all()));
app.get('/api/ping', async (req, res) => { await upstream('/v2/protected-ping'); res.json({ ok: true, time: new Date().toISOString() }); });
app.get('/api/firmware/:type/:version/download', async (req, res) => {
  await accessToken();
  const response = await fetch(`${apiBase}/v2/firmware/${enc(req.params.type)}/version/${enc(req.params.version)}/download`, { headers: { Authorization: `Bearer ${await accessToken()}` }, signal: AbortSignal.timeout(120000) });
  if (!response.ok) throw new AppError('Püsivara allalaadimine ebaõnnestus.', response.status);
  res.set({ 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment; filename="soojus-firmware.bin"' });
  for await (const chunk of response.body) res.write(chunk);
  res.end();
});
// ---- Tervis ja mõõdikud ----------------------------------------------------
function healthView() {
  const samples = db.prepare('SELECT COUNT(*) AS count, MAX(time) AS last FROM samples').get();
  const safeSize = file => { try { return statSync(file).size; } catch { return 0; } };
  const snapshot = getSetting('systemsSnapshot');
  const devices = Array.isArray(snapshot) ? snapshot.flatMap(system => system.devices || []) : [];
  const connected = devices.filter(device => device.connectionState === 'Connected').length;
  const backup = parseBackupSettings(getSetting(BACKUP_KEY) || {});
  const backupStatus = getSetting('backupStatus') || (() => {
    const latest = listBackups(backupDir).find(file => file.kind === 'auto');
    return latest ? { time: latest.createdAt, ok: true, name: latest.name, bytes: latest.bytes } : null;
  })();
  const lastSample = samples?.last || null;
  const stale = lastSample ? Date.now() - Date.parse(lastSample) > 30 * 60000 : false;
  return {
    status: collectorError || stale ? 'degraded' : 'ok',
    time: new Date().toISOString(),
    uptimeSeconds: Math.round(process.uptime()),
    version: '1.0.0',
    db: { bytes: safeSize(dbFile), walBytes: safeSize(`${dbFile}-wal`), samples: Number(samples?.count || 0), lastSample },
    collector: { error: collectorError || null, lastCollected: lastCollected || null },
    devices: { total: devices.length, connected },
    backup: { enabled: backup.enabled, retentionDays: backup.retentionDays, last: backupStatus },
    push: { subscriptions: pushStore.count() },
    logs: { bytes: logger.size() }
  };
}

function metricsText() {
  const health = healthView();
  const memory = process.memoryUsage();
  const lastMs = health.db.lastSample ? Date.parse(health.db.lastSample) : NaN;
  const backupMs = health.backup.last?.ok && health.backup.last.time ? Date.parse(health.backup.last.time) : NaN;
  const start = Date.now() / 1000 - process.uptime();
  const lines = [
    '# HELP soojus_up Whether the Soojus server can read its database.',
    '# TYPE soojus_up gauge',
    'soojus_up 1',
    '# HELP soojus_degraded Whether the collector or last sample is stale.',
    '# TYPE soojus_degraded gauge',
    `soojus_degraded ${health.status === 'degraded' ? 1 : 0}`,
    '# HELP soojus_uptime_seconds Process uptime in seconds.',
    '# TYPE soojus_uptime_seconds gauge',
    `soojus_uptime_seconds ${process.uptime().toFixed(3)}`,
    '# HELP soojus_process_start_time_seconds Unix timestamp when the process started.',
    '# TYPE soojus_process_start_time_seconds gauge',
    `soojus_process_start_time_seconds ${start.toFixed(3)}`,
    '# HELP soojus_memory_rss_bytes Resident memory in bytes.',
    '# TYPE soojus_memory_rss_bytes gauge',
    `soojus_memory_rss_bytes ${memory.rss}`,
    '# HELP soojus_heap_used_bytes V8 heap used in bytes.',
    '# TYPE soojus_heap_used_bytes gauge',
    `soojus_heap_used_bytes ${memory.heapUsed}`,
    '# HELP soojus_db_bytes Main SQLite database size.',
    '# TYPE soojus_db_bytes gauge',
    `soojus_db_bytes ${health.db.bytes}`,
    '# HELP soojus_db_wal_bytes SQLite WAL size.',
    '# TYPE soojus_db_wal_bytes gauge',
    `soojus_db_wal_bytes ${health.db.walBytes}`,
    '# HELP soojus_samples_total Stored measurement rows.',
    '# TYPE soojus_samples_total gauge',
    `soojus_samples_total ${health.db.samples}`,
    '# HELP soojus_last_sample_timestamp_seconds Unix timestamp of the newest stored sample.',
    '# TYPE soojus_last_sample_timestamp_seconds gauge',
    `soojus_last_sample_timestamp_seconds ${Number.isFinite(lastMs) ? Math.floor(lastMs / 1000) : 0}`,
    '# HELP soojus_collector_error Whether the last collection failed.',
    '# TYPE soojus_collector_error gauge',
    `soojus_collector_error ${health.collector.error ? 1 : 0}`,
    '# HELP soojus_devices_total Known devices.',
    '# TYPE soojus_devices_total gauge',
    `soojus_devices_total ${health.devices.total}`,
    '# HELP soojus_devices_connected Connected devices.',
    '# TYPE soojus_devices_connected gauge',
    `soojus_devices_connected ${health.devices.connected}`,
    '# HELP soojus_push_subscriptions Stored Web Push subscriptions.',
    '# TYPE soojus_push_subscriptions gauge',
    `soojus_push_subscriptions ${health.push.subscriptions}`,
    '# HELP soojus_backup_automatic_enabled Whether nightly backups are enabled.',
    '# TYPE soojus_backup_automatic_enabled gauge',
    `soojus_backup_automatic_enabled ${health.backup.enabled ? 1 : 0}`,
    '# HELP soojus_backup_last_success_timestamp_seconds Unix timestamp of the last automatic backup.',
    '# TYPE soojus_backup_last_success_timestamp_seconds gauge',
    `soojus_backup_last_success_timestamp_seconds ${Number.isFinite(backupMs) ? Math.floor(backupMs / 1000) : 0}`,
    '# HELP soojus_log_bytes Current application log size.',
    '# TYPE soojus_log_bytes gauge',
    `soojus_log_bytes ${health.logs.bytes}`
  ];
  return `${lines.join('\n')}\n`;
}

app.get('/api/health', (req, res) => {
  try { res.json(healthView()); }
  catch (e) { res.status(503).json({ status: 'error', error: e.message }); }
});
app.get('/api/metrics', (req, res) => {
  try { res.set('Content-Type', 'text/plain; version=0.0.4; charset=utf-8').send(metricsText()); }
  catch (e) { res.status(503).set('Content-Type', 'text/plain; charset=utf-8').send(`soojus_up 0\n# ${String(e.message).replace(/\n/g, ' ')}\n`); }
});

app.use('/api', (req, res) => res.status(404).json({ error: 'Päringut ei leitud.' }));
let collectorError = null, lastCollected = null, collecting = false;
async function collect() {
  if (collecting || getSetting('disconnected') || !credentials().clientId) return;
  collecting = true;
  try {
    for (const s of await systems()) for (const d of s.devices || []) await points(d.id);
    lastCollected = new Date().toISOString(); collectorError = null;
  } catch (e) { collectorError = e.message; } finally { collecting = false; }
}
if (process.argv.includes('--production')) { app.use(express.static(path.join(root, 'dist'))); app.get('/{*splat}', (req, res) => res.sendFile(path.join(root, 'dist/index.html'))); }
else { const { createServer } = await import('vite'); const vite = await createServer({ root, server: { middlewareMode: true }, appType: 'spa' }); app.use(vite.middlewares); }
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  const status = err.status || (err instanceof BackupError ? 400 : 502);
  if (status >= 500) logger.error(`${req.method} ${req.path}: ${err.stack || err.message}`);
  res.status(status).json({ error: err instanceof AppError || err instanceof BackupError ? err.message : 'Päring ebaõnnestus. Kontrolli võrguühendust ja proovi uuesti.' });
});
// Börsihinna ajalugu laetakse taustal, et lehe päring ei peaks Eleringit ootama.
setTimeout(() => { syncPricesInBackground(new Date(Date.now() - 2 * DAY_MS), new Date()).catch(() => {}); }, 8000).unref?.();
setInterval(() => { syncPricesInBackground(new Date(Date.now() - 2 * DAY_MS), new Date()).catch(() => {}); }, 6 * 3600 * 1000).unref?.();
setTimeout(() => notificationTick().catch(() => {}), 45000).unref?.();
setInterval(() => notificationTick().catch(() => {}), 5 * 60 * 1000).unref?.();
// Automaatne öine varukoopia: kontroll iga 15 minuti tagant, et ajastus ei jääks vahele
// ka siis, kui server käivitub alles pärast valitud kellaaega.
const nightlyBackup = () => {
  try {
    const settings = parseBackupSettings(getSetting(BACKUP_KEY) || {});
    const created = runNightlyBackup({ db, dir: backupDir, settings });
    if (created) {
      setSetting('backupStatus', { time: new Date().toISOString(), ok: true, name: created.name, bytes: created.bytes });
      logger.info(`Soojus: automaatne varukoopia ${created.name}`);
    }
  } catch (e) {
    setSetting('backupStatus', { time: new Date().toISOString(), ok: false, error: e.message });
    logger.error(`Soojus: automaatne varukoopia ebaõnnestus: ${e.message}`);
  }
};
setTimeout(nightlyBackup, 60000).unref?.();
setInterval(nightlyBackup, 15 * 60000).unref?.();
// Luxtronik 3003 seadete päevane snapshot. Kontroll iga 15 minuti tagant, et esimene
// õnnestunud lugemine tuleks ka siis, kui server käivitub keset päeva või pump oli maas.
let luxParamsErrorAt = 0;
const luxParametersTick = async () => {
  const cfg = luxConfig();
  if (!cfg?.host) return;
  try {
    const result = await snapshotLuxParametersIfDue({ host: cfg.host, dir: luxParamsDir });
    if (result.created) logger.info(`Soojus: Luxtronik 3003 snapshot ${result.file} (${result.changes.length} muudatust)`);
  } catch (e) {
    if (Date.now() - luxParamsErrorAt > 3600000) {
      luxParamsErrorAt = Date.now();
      logger.error(`Soojus: Luxtronik 3003 snapshot ebaõnnestus: ${e.message}`);
    }
  }
};
setTimeout(luxParametersTick, 120000).unref?.();
setInterval(luxParametersTick, 15 * 60000).unref?.();
// Mustri triivi kontroll harva; esimene käivitus veidi pärast andmete laadimist.
setTimeout(() => usagePatternTick().catch(() => {}), 5 * 60000).unref?.();
setInterval(() => usagePatternTick().catch(() => {}), 6 * 3600 * 1000).unref?.();
app.listen(port, process.env.HOST || '127.0.0.1', () => { logger.info(`Soojus: ${origin}`); collect(); pollAirobot(); pollLux(); compact(); legionellaTick(); });
setInterval(collect, 60000).unref();
setInterval(pollLux, 10000).unref();
setInterval(pollAirobot, 60000).unref();
setInterval(compact, 3600000).unref();
setInterval(legionellaTick, 60000).unref();
