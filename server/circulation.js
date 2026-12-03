// Tarbevee tsirkulatsioonipumba (Luxtronik ZIP) seaded.
// 3003 parameetrite indeksid on kogukonna dokumentatsioonist (python-luxtronik):
//   85  ID_Einst_BWZIP_akt     – 0 = ZIP (tsirkulatsioonipump), 1 = BLP (tarbevee laadimispump)
//   506 ID_Einst_SuZIP_akt     – ajakava tüüp: 0 = week, 1 = 5+2, 2 = days
//   697 ID_Einst_Zirk_Ein_akt  – tööaeg tsüklis, minutid
//   698 ID_Einst_Zirk_Aus_akt  – paus tsüklis, minutid (0 = pidev töö)
//   507..516  week: 5 akent × (algus, lõpp)
//   517..536  5+2: 5 tööpäeva akent + 5 nädalavahetuse akent
//   537..606  days: 5 akent × 7 päeva × (algus, lõpp), päevad pühapäevast
export const CIRC = Object.freeze({ zip: 85, program: 506, on: 697, off: 698, week: 507, five2: 517, days: 537 });
export const PROGRAM_NAMES = ['week', '5+2', 'days'];
const DAY_NAMES = ['Pühapäev', 'Esmaspäev', 'Teisipäev', 'Kolmapäev', 'Neljapäev', 'Reede', 'Laupäev'];

const minute = value => Number.isInteger(value) && value >= 0 && value <= 120 ? value : null;
const time = seconds => {
  if (!Number.isInteger(seconds) || seconds < 0 || seconds > 86399) return null;
  return `${String(Math.floor(seconds / 3600)).padStart(2, '0')}:${String(Math.floor(seconds / 60) % 60).padStart(2, '0')}`;
};

export function allowedCycleMinutes(kind) {
  const values = [];
  for (let value = kind === 'off' ? 0 : 1; value <= 10; value++) values.push(value);
  for (let value = 15; value <= 120; value += 5) values.push(value);
  return values;
}

export function validateCycles({ onMinutes, offMinutes }) {
  const on = Number(onMinutes), off = Number(offMinutes);
  if (!Number.isInteger(on) || !allowedCycleMinutes('on').includes(on)) throw new Error('Tööaeg peab olema 1–10 või 15–120 minutit (5 min sammuga).');
  if (!Number.isInteger(off) || !allowedCycleMinutes('off').includes(off)) throw new Error('Paus peab olema 0–10 või 15–120 minutit (5 min sammuga).');
  return { on, off };
}

export function formatWindows(params, start, rows = 5) {
  const windows = [];
  for (let row = 0; row < rows; row++) {
    const startSec = params[start + row * 2], endSec = params[start + row * 2 + 1];
    if (!Number.isInteger(startSec) || !Number.isInteger(endSec) || (!startSec && !endSec)) continue;
    windows.push({ startSec, endSec, start: time(startSec), end: time(endSec) });
  }
  return windows;
}

function formatDays(params) {
  const days = [];
  for (let day = 0; day < 7; day++) {
    const windows = [];
    for (let row = 0; row < 5; row++) {
      const startSec = params[CIRC.days + row * 14 + day * 2];
      const endSec = params[CIRC.days + row * 14 + day * 2 + 1];
      if (!Number.isInteger(startSec) || !Number.isInteger(endSec) || (!startSec && !endSec)) continue;
      windows.push({ startSec, endSec, start: time(startSec), end: time(endSec) });
    }
    days.push({ day, name: DAY_NAMES[day], windows });
  }
  return days;
}

export function parseCirculation(params) {
  const program = params[CIRC.program];
  const mode = PROGRAM_NAMES[program] || null;
  const schedule = mode === 'week' ? { week: formatWindows(params, CIRC.week) }
    : mode === '5+2' ? { weekdays: formatWindows(params, CIRC.five2), weekend: formatWindows(params, CIRC.five2 + 10) }
      : mode === 'days' ? { days: formatDays(params) }
        : null;
  return {
    zip: params[CIRC.zip] !== 1,
    zipRaw: params[CIRC.zip],
    program: program ?? null,
    mode,
    onMinutes: minute(params[CIRC.on]),
    offMinutes: minute(params[CIRC.off]),
    schedule
  };
}

// Kirjutab tsükli ajad ja kontrollib lugemisega üle. I/O on süstitav, et test saaks
// kasutada lokaalset valepumpa ilma päris seadmeta.
export async function writeCirculation({ host, onMinutes, offMinutes, read, write }) {
  const before = parseCirculation(await read({ host }));
  if (!before.zip) throw new Error('Luxtroniku OUT2 on BLP (tarbevee laadimispump), mitte tsirkulatsioonipump.');
  const next = validateCycles({ onMinutes, offMinutes });
  if (before.onMinutes === next.on && before.offMinutes === next.off) return { changed: false, before, after: before };
  const written = [];
  try {
    await write({ host, index: CIRC.on, value: next.on }); written.push(CIRC.on);
    await write({ host, index: CIRC.off, value: next.off }); written.push(CIRC.off);
    const after = parseCirculation(await read({ host }));
    if (after.onMinutes !== next.on || after.offMinutes !== next.off) throw new Error(`Pump ei kinnitanud uusi väärtusi (loetud ${after.onMinutes}/${after.offMinutes}).`);
    return { changed: true, before, after, next };
  } catch (error) {
    // Kui teine kirjutus või kontroll ebaõnnestus, proovi vanad väärtused tagasi kirjutada.
    try {
      if (written.includes(CIRC.on)) await write({ host, index: CIRC.on, value: before.onMinutes });
      if (written.includes(CIRC.off)) await write({ host, index: CIRC.off, value: before.offMinutes });
    } catch { /* tagasikerimine on parim pingutus; viga näidatakse kasutajale */ }
    throw error;
  }
}
