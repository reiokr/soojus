import React, { useEffect, useState } from 'react';
import { Activity, ChevronDown, Clock3, Download, ExternalLink, History, Link2, LogOut, ShieldCheck } from 'lucide-react';
import { api, date } from './lib.js';
import { t, LOCALES, setLocale, localeCoverage, missingTranslations } from './i18n/index.js';
import { useLocale } from './i18n/react.js';
import { Badge, Button, Empty } from './ui.jsx';
import { Pane } from './collapse.jsx';
import { CardOrderDialog, CardOrderTrigger, useCardOrder } from './card-order.jsx';
import NotificationSettings from './notifications-settings.jsx';
import MusicLibrary from './music-settings.jsx';
import BackupSettings from './backup-settings.jsx';
import { LocationPanel } from './location.jsx';
import { setFormat } from './formats.js';
import { useFormats } from './formats-react.js';
import { LuxtronikPanel } from './luxtronik.jsx';

function SettingsPage({ status, notify, onConnect, tick, navigate, ui = 'classic', setUi, themeChoice, setThemeChoice, ovHours, pickOvHours, refreshSec, setRefreshSec, musicHidden, setMusicHidden, visuals, setVisuals, rememberPage, setRememberPage, rememberScroll, setRememberScroll, weather, lux }) {
  const locale = useLocale();
  const formats = useFormats();
  const downloadMissing = code => {
    const data = missingTranslations(code);
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = `soojus-i18n-${code}-missing.json`;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const [clientId, setClientId] = useState(''), [secret, setSecret] = useState(''), [busy, setBusy] = useState(false), [audit, setAudit] = useState([]), [auditError, setAuditError] = useState(null), [testing, setTesting] = useState(false), [archiving, setArchiving] = useState(false), [archiveMsg, setArchiveMsg] = useState(null), [archiveBefore, setArchiveBefore] = useState(() => new Date(Date.now() - 365 * 86400000).toISOString().slice(0, 10));
  const archiveMax = new Date(Date.now() - 365 * 86400000).toISOString().slice(0, 10);
  useEffect(() => { api('/audit').then(setAudit).catch(e => setAuditError(e.message)); }, [tick]);
  async function connect(e) { e.preventDefault(); setBusy(true); try { await api('/connect', { method: 'POST', body: JSON.stringify(clientId && secret ? { clientId, clientSecret: secret } : {}) }); setSecret(''); notify(t('settings.notify.connected')); await onConnect(); navigate('overview'); } catch (e) { notify(e.message, true); } finally { setBusy(false); } }
  async function disconnect() { try { await api('/disconnect', { method: 'POST', body: '{}' }); await onConnect(); notify(t('settings.notify.disconnected')); } catch (e) { notify(e.message, true); } }
  async function archive() { if (!archiveBefore) return; if (!window.confirm(t('settings.notify.archiveConfirm', { date: archiveBefore }))) return; setArchiving(true); setArchiveMsg(null); try { const r = await api('/archive', { method: 'POST', body: JSON.stringify({ before: archiveBefore }) }); setArchiveMsg(t('settings.notify.archiveResult', { file: r.file, mb: (r.bytes / 1048576).toFixed(1), rows: r.rows, removed: r.removed })); notify(t('settings.notify.archived')); } catch (e) { setArchiveMsg(e.message); notify(e.message, true); } finally { setArchiving(false); } }

  const uiPane = <Pane id="settings.ui" title={t('settings.ui.title')} subtitle={t('settings.ui.subtitle')} className="nx-liide" defaultOpen>
    <div className="segmented" role="group" aria-label={t('settings.ui.aria')}>{[['classic', t('settings.ui.classic')], ['next', t('settings.ui.next')]].map(([v, l]) => <button key={v} type="button" className={ui === v ? 'selected' : ''} aria-pressed={ui === v} onClick={() => setUi?.(v)}>{l}</button>)}</div>
    {setThemeChoice && <div className="prefs-row"><span>{t('prefs.theme')}</span><div className="segmented" role="group" aria-label={t('prefs.theme')}>{[['auto', t('prefs.themeAuto')], ['light', t('prefs.themeLight')], ['dark', t('prefs.themeDark')]].map(([v, l]) => <button key={v} type="button" className={themeChoice === v ? 'selected' : ''} aria-pressed={themeChoice === v} onClick={() => setThemeChoice(v)}>{l}</button>)}</div></div>}
    {setVisuals && <div className="prefs-row"><span>{t('prefs.visuals')}<small>{t('prefs.visualsHint')}</small></span><div className="segmented" role="group" aria-label={t('prefs.visuals')}>{[['full', t('prefs.visualFull')], ['calm', t('prefs.visualCalm')], ['off', t('prefs.visualOff')]].map(([v, l]) => <button key={v} type="button" className={visuals === v ? 'selected' : ''} aria-pressed={visuals === v} onClick={() => setVisuals(v)}>{l}</button>)}</div></div>}
    <div className="prefs-row"><span>{t('prefs.clock')}</span><div className="segmented" role="group" aria-label={t('prefs.clock')}>{[['24', t('prefs.clock24')], ['12', t('prefs.clock12')]].map(([v, l]) => <button key={v} type="button" className={formats.clock === v ? 'selected' : ''} aria-pressed={formats.clock === v} onClick={() => setFormat('clock', v)}>{l}</button>)}</div></div>
    <div className="prefs-row"><span>{t('prefs.temp')}</span><div className="segmented" role="group" aria-label={t('prefs.temp')}>{[['c', t('prefs.tempC')], ['f', t('prefs.tempF')]].map(([v, l]) => <button key={v} type="button" className={formats.temp === v ? 'selected' : ''} aria-pressed={formats.temp === v} onClick={() => setFormat('temp', v)}>{l}</button>)}</div></div>
    <div className="prefs-row"><span>{t('prefs.date')}</span><div className="segmented" role="group" aria-label={t('prefs.date')}>{[['locale', t('prefs.dateLocale')], ['iso', t('prefs.dateIso')]].map(([v, l]) => <button key={v} type="button" className={formats.date === v ? 'selected' : ''} aria-pressed={formats.date === v} onClick={() => setFormat('date', v)}>{l}</button>)}</div></div>
    {pickOvHours && <div className="prefs-row"><span>{t('prefs.chartPeriod')}</span><div className="segmented" role="group" aria-label={t('prefs.chartPeriod')}>{[[24, t('prefs.periodDay')], [168, t('prefs.periodWeek')], [720, t('prefs.periodMonth')]].map(([v, l]) => <button key={v} type="button" className={ovHours === v ? 'selected' : ''} aria-pressed={ovHours === v} onClick={() => pickOvHours(v)}>{l}</button>)}</div></div>}
    {setRefreshSec && <div className="prefs-row"><span>{t('prefs.refresh')}<small>{t('prefs.refreshHint')}</small></span><div className="segmented" role="group" aria-label={t('prefs.refresh')}>{[[30, t('prefs.refresh30')], [60, t('prefs.refresh60')], [300, t('prefs.refresh300')], [0, t('prefs.refreshOff')]].map(([v, l]) => <button key={v} type="button" className={refreshSec === v ? 'selected' : ''} aria-pressed={refreshSec === v} onClick={() => setRefreshSec(v)}>{l}</button>)}</div></div>}
    {setRememberPage && <label className="prefs-row"><span>{t('prefs.rememberPage')}<small>{t('prefs.rememberPageHint')}</small></span><input type="checkbox" role="switch" checked={rememberPage} aria-label={t('prefs.rememberPage')} onChange={e => setRememberPage(e.target.checked)}/></label>}
    {setRememberScroll && <label className="prefs-row"><span>{t('prefs.rememberScroll')}<small>{t('prefs.rememberScrollHint')}</small></span><input type="checkbox" role="switch" checked={rememberScroll} aria-label={t('prefs.rememberScroll')} onChange={e => setRememberScroll(e.target.checked)}/></label>}
    {setMusicHidden && <label className="prefs-row"><span>{t('prefs.musicShow')}<small>{t('prefs.musicHint')}</small></span><input type="checkbox" role="switch" checked={!musicHidden} aria-label={t('prefs.musicShow')} onChange={e => setMusicHidden(!e.target.checked)}/></label>}
  </Pane>;

  const languagePane = <Pane id="settings.language" title={t('settings.language.title')} subtitle={t('settings.language.hint')} defaultOpen>
    <div className="lang-cards">{LOCALES.map(([code, label]) => {
      const cov = localeCoverage(code), active = locale === code;
      return <div key={code} className={`lang-card ${active ? 'active' : ''}`}>
        <div className="lang-card-head"><b>{label}</b><span>{code.toUpperCase()}</span>{active && <em>{t('settings.language.current')}</em>}</div>
        <div className="lang-bar"><i style={{ width: `${cov.total ? (cov.translated / cov.total) * 100 : 0}%` }}/></div>
        <small>{cov.translated}/{cov.total} {t('settings.language.strings')}{cov.missing.length ? ` · ${cov.missing.length} ${t('settings.language.missing')}` : ''}</small>
        <div className="lang-card-actions">{active ? <span className="lang-current">{t('settings.language.inUse')}</span> : <button type="button" className="button" onClick={() => setLocale(code)}>{t('settings.language.use')}</button>}{cov.missing.length > 0 && <button type="button" className="text-button" onClick={() => downloadMissing(code)}>{t('settings.language.exportMissing')}</button>}</div>
      </div>;
    })}</div>
  </Pane>;

  const connectionPair = <div className="two-columns">
    <Pane id="settings.connection" title={t('settings.conn.title')} subtitle={t('settings.conn.subtitle')} className="connection-panel" defaultOpen extra={<Badge tone={status?.connected ? 'green' : 'gray'}>{status?.connected ? t('settings.conn.connected') : t('settings.conn.disconnected')}</Badge>}>
      {new URLSearchParams(location.search).has('authError') && <p className="inline-error">{t('settings.conn.authError')}</p>}
      <form onSubmit={connect}>
        <label className="field">Client Identifier<input autoComplete="off" value={clientId} onChange={e => setClientId(e.target.value)} placeholder={status?.configured ? t('settings.conn.idSaved') : t('settings.conn.idPlaceholder')}/></label>
        <label className="field">Client Secret<input type="password" autoComplete="new-password" value={secret} onChange={e => setSecret(e.target.value)} placeholder={status?.configured ? t('settings.conn.secretSaved') : t('settings.conn.secretPlaceholder')}/></label>
        <div className="button-row"><Button kind="primary" icon={Link2} busy={busy} type="submit">{status?.connected ? t('settings.conn.update') : t('settings.conn.connect')}</Button>{status?.connected && <Button icon={LogOut} type="button" onClick={disconnect}>{t('settings.conn.disconnect')}</Button>}</div>
      </form>
      <div className="oauth-option"><span>{t('settings.conn.alt')}</span><a className="text-button" href="/auth/start">{t('settings.conn.signIn')} <ExternalLink size={14}/></a></div>
    </Pane>

    <Pane id="settings.guide" title={t('settings.conn.guideTitle')} defaultOpen>
      <ol className="setup-steps">
        <li><span>1</span><div><b>{t('settings.conn.step1Title')}</b><p><a href="https://dev.myuplink.com/apps" target="_blank" rel="noreferrer">{t('settings.conn.portal')} <ExternalLink size={12}/></a></p></div></li>
        <li><span>2</span><div><b>{t('settings.conn.step2Title')}</b><code>{status?.callbackUrl || 'http://localhost:3210/auth/callback'}</code></div></li>
        <li><span>3</span><div><b>{t('settings.conn.step3Title')}</b><p>{t('settings.conn.step3Body')}</p></div></li>
      </ol>
      <div className="button-row"><Button icon={Activity} busy={testing} onClick={async () => { setTesting(true); try { await api('/ping'); notify(t('settings.notify.ping')); } catch (e) { notify(e.message, true); } finally { setTesting(false); } }}>{t('settings.conn.test')}</Button></div>
    </Pane>
  </div>;

  const storagePane = <Pane id="settings.storage" title={t('settings.storage.title')} className="storage-panel" defaultOpen>
    <div className="storage-grid">
      <div><Clock3 size={20}/><span>{t('settings.storage.interval')}<b>{t('settings.storage.intervalValue')}</b></span></div>
      <div><History size={20}/><span>{t('settings.storage.retention')}<b>{t('settings.storage.retentionValue')}</b></span></div>
      <div><ShieldCheck size={20}/><span>{t('settings.storage.location')}<b>{t('settings.storage.locationValue')}</b></span></div>
    </div>
    <div className="button-row">
      <label className="field"><span>{t('settings.storage.archiveBefore')}</span><input type="date" value={archiveBefore} max={archiveMax} onChange={e => setArchiveBefore(e.target.value)} aria-label={t('settings.storage.archiveAria')}/></label>
      <Button icon={Download} busy={archiving} type="button" onClick={archive}>{t('settings.storage.archiveButton')}</Button>
    </div>
    {archiveMsg && <p className="muted">{archiveMsg}</p>}
    {status?.collectorError && <p className="inline-error">{t('settings.storage.collectorNote', { error: status.collectorError })}</p>}
    <p className="muted">{t('settings.storage.note')}</p>
  </Pane>;

  const auditPane = <Pane id="settings.audit" title={t('settings.audit.title')} subtitle={t('settings.audit.subtitle')} defaultOpen>
    {auditError ? <p className="inline-error">{auditError}</p> : !audit.length ? <Empty icon={History} title={t('settings.audit.emptyTitle')}>{t('settings.audit.emptyBody')}</Empty> : <div className="audit-list">{audit.map(a => <details key={a.id}><summary><span>{a.action}</span><small>{date(a.time)}</small><ChevronDown size={15}/></summary><pre>{JSON.stringify(JSON.parse(a.detail), null, 2)}</pre></details>)}</div>}
  </Pane>;

  const nodes = {
    'settings.ui': uiPane,
    'settings.language': languagePane,
    'settings.music': <MusicLibrary notify={notify}/>,
    'settings.notifications': <NotificationSettings notify={notify}/>,
    'settings.backup': <BackupSettings notify={notify}/>,
    ...(weather ? { 'settings.location': <LocationPanel weather={weather} notify={notify} collapsible/> } : {}),
    ...(lux ? { 'settings.luxtronik': <LuxtronikPanel lux={lux} notify={notify}/> } : {}),
    'settings.connectionPair': connectionPair,
    'settings.storage': storagePane,
    'settings.audit': auditPane
  };
  const items = [
    { id: 'settings.ui', title: t('settings.ui.title') },
    { id: 'settings.language', title: t('settings.language.title') },
    { id: 'settings.music', title: t('music.title') },
    { id: 'settings.notifications', title: t('notify.title') },
    { id: 'settings.backup', title: t('backup.title') },
    ...(weather ? [{ id: 'settings.location', title: t('loc.title') }] : []),
    ...(lux ? [{ id: 'settings.luxtronik', title: t('lux.title') }] : []),
    { id: 'settings.connectionPair', title: `${t('settings.conn.title')} + ${t('settings.conn.guideTitle')}`, detail: t('layout.pairDetail') },
    { id: 'settings.storage', title: t('settings.storage.title') },
    { id: 'settings.audit', title: t('settings.audit.title') }
  ];
  const layout = useCardOrder('settings', items.map(item => item.id));

  return <>
    {items.length > 1 && <CardOrderTrigger onClick={layout.openDialog}/>}
    {layout.order.map(id => <React.Fragment key={id}>{nodes[id]}</React.Fragment>)}
    <CardOrderDialog open={layout.open} onClose={layout.closeDialog} onSave={layout.save} items={items} order={layout.order} defaultOrder={items.map(item => item.id)} notify={notify}/>
  </>;
}


export default SettingsPage;
