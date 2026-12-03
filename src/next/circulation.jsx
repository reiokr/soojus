import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, Clock3, Droplets, KeyRound, RotateCcw, Save, ShieldCheck } from 'lucide-react';
import { api, date } from '../lib.js';
import { t } from '../i18n/index.js';
import { Pane } from '../collapse.jsx';
import { Button } from '../ui.jsx';

const minutes = kind => {
  const values = [];
  for (let value = kind === 'off' ? 0 : 1; value <= 10; value++) values.push(value);
  for (let value = 15; value <= 120; value += 5) values.push(value);
  return values;
};
const ON_MINUTES = minutes('on'), OFF_MINUTES = minutes('off');
const weekday = () => new Date().getDay();

function WindowList({ windows }) {
  if (!windows?.length) return <p className="circ-empty">{t('circ.noWindows')}</p>;
  return <ul className="circ-windows">{windows.map((window, index) => <li key={`${window.start}-${window.end}-${index}`}><Clock3 size={12}/>{window.start}–{window.end}</li>)}</ul>;
}

function PasswordDialog({ open, onClose, onConfirm, busy, error, target, adminHint }) {
  const ref = useRef(null);
  const [password, setPassword] = useState('');
  useEffect(() => {
    if (!open) return undefined;
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => { if (dialog?.open) dialog.close(); };
  }, [open]);
  useEffect(() => { if (!open) setPassword(''); }, [open]);
  if (!open) return null;
  const submit = event => { event.preventDefault(); if (password) onConfirm(password); };
  return <dialog ref={ref} className="edit-dialog circ-dialog" onCancel={event => { event.preventDefault(); onClose(); }} onClick={event => { if (event.target === ref.current) onClose(); }}>
    <form onSubmit={submit}>
      <div className="circ-dialog-head"><span className="circ-dialog-icon"><KeyRound size={20}/></span><div><h2>{t('circ.confirmTitle')}</h2><p>{t('circ.confirmBody', { on: target.on, off: target.off })}</p></div></div>
      <p className="circ-backup-note"><ShieldCheck size={14}/>{t('circ.backupNote')}</p>
      <label className="field"><span>{t('circ.password')}</span><input type="password" autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} autoFocus aria-describedby="circ-password-hint"/></label>
      <small className="field-help" id="circ-password-hint">{t('circ.passwordHint')}</small>
      {adminHint && <p className="circ-admin-hint">{adminHint}</p>}
      {error && <p className="inline-error" role="alert"><AlertCircle size={15}/>{error}</p>}
      <div className="modal-actions"><Button type="button" onClick={onClose} disabled={busy}>{t('circ.cancel')}</Button><Button kind="primary" type="submit" busy={busy} disabled={!password}>{t('circ.confirm')}</Button></div>
    </form>
  </dialog>;
}

export default function CirculationPanel({ ctx }) {
  const [data, setData] = useState(null), [error, setError] = useState(null), [on, setOn] = useState(''), [off, setOff] = useState('');
  const [confirm, setConfirm] = useState(false), [busy, setBusy] = useState(false), [dialogError, setDialogError] = useState(null), [message, setMessage] = useState(null);
  const dirty = useRef(false);

  const load = () => {
    let live = true;
    api('/luxtronik/circulation').then(result => {
      if (!live) return;
      setData(result);
      if (!dirty.current) { setOn(String(result.onMinutes ?? '')); setOff(String(result.offMinutes ?? '')); }
      setError(null);
    }).catch(e => { if (live) setError(e.message); });
    return () => { live = false; };
  };
  useEffect(load, [ctx.tick]);

  const set = (which, value) => { dirty.current = true; setMessage(null); which === 'on' ? setOn(value) : setOff(value); };
  const onOptions = ON_MINUTES.includes(Number(on)) ? ON_MINUTES : [...ON_MINUTES, Number(on)].filter(Number.isFinite).sort((a, b) => a - b);
  const offOptions = OFF_MINUTES.includes(Number(off)) ? OFF_MINUTES : [...OFF_MINUTES, Number(off)].filter(Number.isFinite).sort((a, b) => a - b);
  const valid = ON_MINUTES.includes(Number(on)) && OFF_MINUTES.includes(Number(off));
  const changed = data && valid && (Number(on) !== data.onMinutes || Number(off) !== data.offMinutes);
  const target = { on: Number(on), off: Number(off) };
  const finish = async password => {
    setBusy(true); setDialogError(null);
    try {
      const result = await api('/luxtronik/circulation', { method: 'POST', body: JSON.stringify({ ...target, password }) });
      setData(result.view);
      setOn(String(result.view.onMinutes)); setOff(String(result.view.offMinutes));
      dirty.current = false; setConfirm(false); setMessage(t(result.changed ? 'circ.saved' : 'circ.unchanged'));
      ctx.notify?.(t(result.changed ? 'circ.saved' : 'circ.unchanged'));
    } catch (e) { setDialogError(e.message); }
    finally { setBusy(false); }
  };
  const restore = () => {
    if (!data?.last?.before) return;
    dirty.current = true; setMessage(null);
    setOn(String(data.last.before.onMinutes)); setOff(String(data.last.before.offMinutes));
  };

  const subtitle = data ? t('circ.subtitle', { on: data.onMinutes ?? '—', off: data.offMinutes ?? '—' }) : t('circ.loading');
  return <Pane id="water.circulation" title={t('circ.title')} subtitle={subtitle} level={2} className="nx-panel circ-panel" defaultOpen>
    {error ? <p className="nx-warn"><AlertCircle size={15}/>{t('circ.error', { error })}</p> : !data ? <div className="nx-skeleton" aria-label={t('circ.loading')}><i/></div> : <>
      {!data.zip && <p className="nx-warn"><AlertCircle size={15}/>{t('circ.notZip')}</p>}
      <div className="circ-status">
        <div><span className="circ-icon"><Droplets size={18}/></span><div><small>{t('circ.current')}</small><b>{data.onMinutes ?? '—'} min {t('circ.run')} · {data.offMinutes ?? '—'} min {t('circ.pause')}</b></div></div>
        <div><small>{t('circ.programLabel')}</small><b>{data.mode ? t(`circ.programs.${data.mode}`) : '—'}</b></div>
      </div>

      {data.schedule && <div className="circ-schedule">
        {data.schedule.week && <section><h3>{t('circ.everyDay')}</h3><WindowList windows={data.schedule.week}/></section>}
        {data.schedule.weekdays && <section><h3>{t('circ.weekdays')}</h3><WindowList windows={data.schedule.weekdays}/></section>}
        {data.schedule.weekend && <section><h3>{t('circ.weekend')}</h3><WindowList windows={data.schedule.weekend}/></section>}
        {data.schedule.days && <section><h3>{t('circ.today')}</h3><WindowList windows={data.schedule.days[weekday()]?.windows}/><p className="circ-note">{t('circ.daysNote')}</p></section>}
      </div>}

      {data.zip && <div className="circ-form">
        <label className="field"><span>{t('circ.on')}</span><select value={on} onChange={event => set('on', event.target.value)}>{onOptions.map(value => <option key={value} value={value}>{t('common.minutesShort', { count: value })}</option>)}</select></label>
        <label className="field"><span>{t('circ.off')}</span><select value={off} onChange={event => set('off', event.target.value)}>{offOptions.map(value => <option key={value} value={value}>{value === 0 ? t('circ.continuous') : t('common.minutesShort', { count: value })}</option>)}</select></label>
      </div>}

      {data.last && <p className="circ-last">{t('circ.lastChange', { time: date(data.last.time), file: data.last.backup?.split('/').pop() || '—' })}{data.last.before && <button type="button" className="text-button" onClick={restore}><RotateCcw size={12}/>{t('circ.restore')}</button>}</p>}
      {!valid && <p className="nx-warn"><AlertCircle size={15}/>{t('circ.invalid')}</p>}
      {message && <p className="muted" role="status">{message}</p>}
      {!data.admin && <p className="circ-admin-hint"><KeyRound size={13}/>{t('circ.adminMissing')}</p>}
      {data.zip && <div className="circ-actions"><span>{t('circ.localOnly')}</span><Button kind="primary" icon={Save} disabled={!data.admin || !changed || busy} onClick={() => { setDialogError(null); setConfirm(true); }}>{t('circ.save')}</Button></div>}
    </>}
    <PasswordDialog open={confirm} onClose={() => { setConfirm(false); setDialogError(null); }} onConfirm={finish} busy={busy} error={dialogError} target={target} adminHint={!data?.admin ? t('circ.adminMissing') : null}/>
  </Pane>;
}
