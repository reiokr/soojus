import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, Droplets, KeyRound, Plus, Save, ShieldCheck, Trash2, Undo2 } from 'lucide-react';
import { api, date } from '../lib.js';
import { getLocale, t } from '../i18n/index.js';
import { Pane } from '../collapse.jsx';
import { Button } from '../ui.jsx';

const minutes = kind => {
  const values = [];
  for (let value = kind === 'off' ? 0 : 1; value <= 10; value++) values.push(value);
  for (let value = 15; value <= 120; value += 5) values.push(value);
  return values;
};
const ON_MINUTES = minutes('on'), OFF_MINUTES = minutes('off');
const MAX_WINDOWS = 5;
const dayName = day => new Intl.DateTimeFormat(getLocale(), { weekday: 'long' }).format(new Date(2024, 0, 7 + day)).replace(/^./, char => char.toUpperCase());
const cleanList = list => (Array.isArray(list) ? list : []).map(window => ({ start: window.start || '', end: window.end || '' })).filter(window => window.start || window.end);
const groupLabel = group => group.key === 'week' ? t('circ.everyDay') : group.key === 'weekdays' ? t('circ.weekdays') : group.key === 'weekend' ? t('circ.weekend') : dayName(group.day);
const normalize = payload => payload?.days
  ? { days: [...payload.days].sort((a, b) => a.day - b.day).map(day => ({ day: day.day, windows: day.windows })) }
  : payload;

function groupsFromSchedules(program, schedules) {
  if (program === 0) return [{ key: 'week', windows: cleanList(schedules?.week) }];
  if (program === 1) return [
    { key: 'weekdays', windows: cleanList(schedules?.['5+2']?.weekdays) },
    { key: 'weekend', windows: cleanList(schedules?.['5+2']?.weekend) }
  ];
  const byDay = new Map((schedules?.days || []).map(day => [day.day, day.windows]));
  return [1, 2, 3, 4, 5, 6, 0].map(day => ({ key: `day-${day}`, day, windows: cleanList(byDay.get(day)) }));
}

function groupsFromSchedule(program, schedule) {
  if (program === 0) return [{ key: 'week', windows: cleanList(schedule?.week) }];
  if (program === 1) return [
    { key: 'weekdays', windows: cleanList(schedule?.weekdays) },
    { key: 'weekend', windows: cleanList(schedule?.weekend) }
  ];
  const byDay = new Map((schedule?.days || []).map(day => [day.day, day.windows]));
  return [1, 2, 3, 4, 5, 6, 0].map(day => ({ key: `day-${day}`, day, windows: cleanList(byDay.get(day)) }));
}

function payloadFromGroups(program, groups) {
  const windows = group => (group?.windows || []).map(window => ({ start: window.start || '', end: window.end || '' })).filter(window => window.start || window.end);
  if (program === 0) return { week: windows(groups[0]) };
  if (program === 1) return { weekdays: windows(groups[0]), weekend: windows(groups[1]) };
  return { days: groups.map(group => ({ day: group.day, windows: windows(group) })) };
}

function payloadFromSchedules(program, schedules) {
  return payloadFromGroups(program, groupsFromSchedules(program, schedules));
}

function validateGroups(groups) {
  for (const group of groups) {
    if (group.windows.length > MAX_WINDOWS) return t('circ.maxWindows');
    for (const window of group.windows) {
      const start = window.start || '', end = window.end || '';
      if (!start && !end) continue;
      if (!start || !end) return t('circ.windowInvalid');
      if (start === end) return t('circ.windowSame');
    }
  }
  return null;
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
      <div className="circ-dialog-head"><span className="circ-dialog-icon"><KeyRound size={20}/></span><div><h2>{t('circ.confirmTitle')}</h2><p>{t('circ.confirmBody', target)}</p></div></div>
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
  const [data, setData] = useState(null), [error, setError] = useState(null);
  const [program, setProgram] = useState(1), [on, setOn] = useState(''), [off, setOff] = useState('');
  const [groups, setGroups] = useState([]), [day, setDay] = useState(0);
  const [confirm, setConfirm] = useState(false), [busy, setBusy] = useState(false), [dialogError, setDialogError] = useState(null), [message, setMessage] = useState(null);
  const dirty = useRef(false);

  const resetFromView = view => {
    const nextProgram = Number.isInteger(view.program) ? view.program : 1;
    const schedules = view.schedules || {
      week: view.schedule?.week || [],
      '5+2': { weekdays: view.schedule?.weekdays || [], weekend: view.schedule?.weekend || [] },
      days: view.schedule?.days || []
    };
    setProgram(nextProgram);
    setOn(String(view.onMinutes ?? ''));
    setOff(String(view.offMinutes ?? ''));
    setGroups(groupsFromSchedules(nextProgram, schedules));
    dirty.current = false;
  };

  useEffect(() => {
    let live = true;
    api('/luxtronik/circulation').then(result => {
      if (!live) return;
      setData(result);
      if (!dirty.current) resetFromView(result);
      setError(null);
    }).catch(e => { if (live) setError(e.message); });
    return () => { live = false; };
  }, [ctx.tick]);

  const changeProgram = value => {
    if (!data) return;
    setProgram(value); setGroups(groupsFromSchedules(value, data.schedules)); setMessage(null); dirty.current = true;
    if (value === 2) setDay(0);
  };
  const changeWindow = (groupIndex, windowIndex, field, value) => {
    dirty.current = true; setMessage(null);
    setGroups(current => current.map((group, index) => index === groupIndex
      ? { ...group, windows: group.windows.map((window, windowIndex2) => windowIndex2 === windowIndex ? { ...window, [field]: value } : window) }
      : group));
  };
  const addWindow = groupIndex => {
    dirty.current = true; setMessage(null);
    setGroups(current => current.map((group, index) => index === groupIndex && group.windows.length < MAX_WINDOWS
      ? { ...group, windows: [...group.windows, { start: '', end: '' }] }
      : group));
  };
  const removeWindow = (groupIndex, windowIndex) => {
    dirty.current = true; setMessage(null);
    setGroups(current => current.map((group, index) => index === groupIndex
      ? { ...group, windows: group.windows.filter((_, windowIndex2) => windowIndex2 !== windowIndex) }
      : group));
  };
  const toggleDay = index => { setDay(index); };
  const restore = () => {
    const before = data?.last?.before;
    if (!before) return;
    const nextProgram = Number.isInteger(before.program) ? before.program : data.program;
    setProgram(nextProgram);
    setOn(String(before.onMinutes ?? ''));
    setOff(String(before.offMinutes ?? ''));
    setGroups(before.schedule ? groupsFromSchedule(nextProgram, before.schedule) : groupsFromSchedules(nextProgram, data.schedules));
    setDay(0); setMessage(null); dirty.current = true;
  };

  const draft = data ? payloadFromGroups(program, groups) : null;
  const saved = data ? payloadFromSchedules(program, data.schedules) : null;
  const scheduleChanged = data ? JSON.stringify(normalize(draft)) !== JSON.stringify(normalize(saved)) : false;
  const onOptions = ON_MINUTES.includes(Number(on)) ? ON_MINUTES : [...ON_MINUTES, Number(on)].filter(Number.isFinite).sort((a, b) => a - b);
  const offOptions = OFF_MINUTES.includes(Number(off)) ? OFF_MINUTES : [...OFF_MINUTES, Number(off)].filter(Number.isFinite).sort((a, b) => a - b);
  const cycleValid = ON_MINUTES.includes(Number(on)) && OFF_MINUTES.includes(Number(off));
  const scheduleError = validateGroups(groups);
  const changed = data && cycleValid && !scheduleError && (program !== data.program || Number(on) !== data.onMinutes || Number(off) !== data.offMinutes || scheduleChanged);
  const target = { on: Number(on), off: Number(off), program: data?.mode ? t(`circ.programs.${['week', '5+2', 'days'][program]}`) : '—' };

  const finish = async password => {
    setBusy(true); setDialogError(null);
    try {
      const result = await api('/luxtronik/circulation', { method: 'POST', body: JSON.stringify({ program, onMinutes: Number(on), offMinutes: Number(off), schedule: draft, password }) });
      setData(result.view); resetFromView(result.view); setConfirm(false);
      setMessage(t(result.changed ? 'circ.saved' : 'circ.unchanged'));
      ctx.notify?.(t(result.changed ? 'circ.saved' : 'circ.unchanged'));
    } catch (e) { setDialogError(e.message); }
    finally { setBusy(false); }
  };

  const subtitle = data ? t('circ.subtitle', { on: data.onMinutes ?? '—', off: data.offMinutes ?? '—' }) : t('circ.loading');
  const visible = program === 2 ? groups.filter((_, index) => index === day) : groups;
  return <Pane id="water.circulation" title={t('circ.title')} subtitle={subtitle} level={2} className="nx-panel circ-panel" defaultOpen>
    {error ? <p className="nx-warn"><AlertCircle size={15}/>{t('circ.error', { error })}</p> : !data ? <div className="nx-skeleton" aria-label={t('circ.loading')}><i/></div> : <>
      {!data.zip && <p className="nx-warn"><AlertCircle size={15}/>{t('circ.notZip')}</p>}
      <div className="circ-status">
        <div><span className="circ-icon"><Droplets size={18}/></span><div><small>{t('circ.current')}</small><b>{data.onMinutes ?? '—'} min {t('circ.run')} · {data.offMinutes ?? '—'} min {t('circ.pause')}</b></div></div>
        <div><small>{t('circ.currentProgram')}</small><b>{data.mode ? t(`circ.programs.${data.mode}`) : '—'}</b></div>
      </div>

      {data.zip && <>
        <div className="circ-program">
          <label><span>{t('circ.programLabel')}</span><select value={program} onChange={event => changeProgram(Number(event.target.value))}>
            {['week', '5+2', 'days'].map((key, index) => <option key={key} value={index}>{t(`circ.programs.${key}`)}</option>)}
          </select></label>
          <p className="circ-program-note">{t('circ.programNote')}</p>
        </div>

        {program === 2 && <label className="circ-day"><span>{t('circ.day')}</span><select value={day} onChange={event => toggleDay(Number(event.target.value))}>{groups.map((group, index) => <option key={group.key} value={index}>{groupLabel(group)}</option>)}</select></label>}

        <div className={`circ-groups${visible.length === 1 ? ' one' : ''}`}>
          {visible.map(group => {
            const groupIndex = groups.indexOf(group);
            return <section className="circ-group" key={group.key}>
              <h3>{groupLabel(group)}</h3>
              {group.windows.length > 0 ? group.windows.map((window, index) => <div className="circ-window-row" key={index}>
                <label><span>{t('circ.start')}</span><input type="time" value={window.start || ''} onChange={event => changeWindow(groupIndex, index, 'start', event.target.value)}/></label>
                <label><span>{t('circ.end')}</span><input type="time" value={window.end || ''} onChange={event => changeWindow(groupIndex, index, 'end', event.target.value)}/></label>
                <button type="button" className="circ-window-remove" aria-label={t('circ.removeWindow')} title={t('circ.removeWindow')} onClick={() => removeWindow(groupIndex, index)}><Trash2 size={14}/></button>
              </div>) : <p className="circ-empty">{t('circ.noWindowsEdit')}</p>}
              {group.windows.length < MAX_WINDOWS && <button type="button" className="text-button circ-add" onClick={() => addWindow(groupIndex)}><Plus size={13}/>{t('circ.addWindow')}</button>}
            </section>;
          })}
        </div>

        <div className="circ-form">
          <label className="field"><span>{t('circ.on')}</span><select value={on} onChange={event => { dirty.current = true; setMessage(null); setOn(event.target.value); }}>{onOptions.map(value => <option key={value} value={value}>{t('common.minutesShort', { count: value })}</option>)}</select></label>
          <label className="field"><span>{t('circ.off')}</span><select value={off} onChange={event => { dirty.current = true; setMessage(null); setOff(event.target.value); }}>{offOptions.map(value => <option key={value} value={value}>{value === 0 ? t('circ.continuous') : t('common.minutesShort', { count: value })}</option>)}</select></label>
        </div>
        {scheduleError && <p className="nx-warn"><AlertCircle size={15}/>{scheduleError}</p>}
        {!cycleValid && <p className="nx-warn"><AlertCircle size={15}/>{t('circ.invalid')}</p>}
      </>}

      {data.last && <p className="circ-last">{t('circ.lastChange', { time: date(data.last.time), file: data.last.backup?.split('/').pop() || '—' })}{data.last.before && <button type="button" className="text-button" onClick={restore}><Undo2 size={12}/>{t('circ.restore')}</button>}</p>}
      {message && <p className="muted" role="status">{message}</p>}
      {!data.admin && <p className="circ-admin-hint"><KeyRound size={13}/>{t('circ.adminMissing')}</p>}
      {data.zip && <div className="circ-actions"><span>{t('circ.localOnly')}</span><Button kind="primary" icon={Save} disabled={!data.admin || !changed || busy} onClick={() => { setDialogError(null); setConfirm(true); }}>{t('circ.save')}</Button></div>}
    </>}
    <PasswordDialog open={confirm} onClose={() => { setConfirm(false); setDialogError(null); }} onConfirm={finish} busy={busy} error={dialogError} target={target} adminHint={!data?.admin ? t('circ.adminMissing') : null}/>
  </Pane>;
}
