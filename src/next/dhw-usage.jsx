import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, Clock3, Info, Save } from 'lucide-react';
import { api, number } from '../lib.js';
import { getLocale, t } from '../i18n/index.js';
import { Pane } from '../collapse.jsx';
import { Button } from '../ui.jsx';
import AdminPasswordDialog from './admin-password.jsx';

const DAYS = [1, 2, 3, 4, 5, 6, 0];
const dayName = day => new Intl.DateTimeFormat(getLocale(), { weekday: 'short' }).format(new Date(2024, 0, 7 + day));
const timeHours = value => {
  const [hours, minutes] = String(value || '').split(':').map(Number);
  return Number.isFinite(hours) ? hours + (Number.isFinite(minutes) ? minutes : 0) / 60 : null;
};
const coversHour = (windows, hour) => (windows || []).some(window => {
  const start = timeHours(window.start), end = timeHours(window.end);
  if (start == null || end == null || start === end) return false;
  return start < end ? hour >= start && hour < end : hour >= start || hour < end;
});
const windowsForCurrent = (circ, day) => {
  if (!circ?.schedules) return [];
  if (circ.program === 0) return circ.schedules.week || [];
  if (circ.program === 1) return day >= 1 && day <= 5 ? circ.schedules['5+2']?.weekdays || [] : circ.schedules['5+2']?.weekend || [];
  if (circ.program === 2) return circ.schedules.days?.find(item => item.day === day)?.windows || [];
  return [];
};
const windowsForSuggested = (suggested, day) => day >= 1 && day <= 5 ? suggested?.schedule?.weekdays || [] : suggested?.schedule?.weekend || [];
const windowsText = windows => windows?.length ? windows.map(window => `${window.start}–${window.end}`).join(', ') : '—';

export default function DhwUsage({ ctx }) {
  const [days, setDays] = useState(30);
  const [data, setData] = useState(null), [error, setError] = useState(null);
  const [circ, setCirc] = useState(null), [circError, setCircError] = useState(null);
  const [confirm, setConfirm] = useState(false), [busy, setBusy] = useState(false), [dialogError, setDialogError] = useState(null), [message, setMessage] = useState(null);
  const [ackBusy, setAckBusy] = useState(false);
  const suggestRef = useRef(null);

  useEffect(() => {
    if (!ctx.selection) return undefined;
    let live = true;
    const controller = new AbortController();
    setData(null); setError(null);
    api(`/dhw/usage?device=${encodeURIComponent(ctx.selection)}&days=${days}`, { signal: controller.signal })
      .then(result => { if (live) setData(result); })
      .catch(e => { if (live && !controller.signal.aborted) setError(e.message); });
    return () => { live = false; controller.abort(); };
  }, [ctx.selection, days, ctx.tick]);

  useEffect(() => {
    let live = true;
    api('/luxtronik/circulation').then(result => { if (live) { setCirc(result); setCircError(null); } })
      .catch(e => { if (live) { setCirc(null); setCircError(e.message); } });
    return () => { live = false; };
  }, [ctx.tick]);

  const period = <div className="segmented" role="group" aria-label={t('usage.period')}>
    {[[7, t('usage.period7')], [30, t('usage.period30')]].map(([value, label]) => <button key={value} type="button" className={days === value ? 'selected' : ''} aria-pressed={days === value} onClick={() => setDays(value)}>{label}</button>)}
  </div>;

  const finish = async password => {
    if (!circ || !data) return;
    setBusy(true); setDialogError(null);
    try {
      const result = await api('/luxtronik/circulation', {
        method: 'POST',
        body: JSON.stringify({ program: 1, onMinutes: circ.onMinutes, offMinutes: circ.offMinutes, schedule: data.suggested.schedule, password })
      });
      setCirc(result.view); setConfirm(false); setMessage(t('usage.applied'));
      setData(current => current ? { ...current, notice: null } : current);
      ctx.lux?.reload?.();
      ctx.notify?.(t('usage.applied'));
      window.dispatchEvent(new Event('soojus:circulation-updated'));
    } catch (e) { setDialogError(e.message); }
    finally { setBusy(false); }
  };

  const dismissNotice = async () => {
    setAckBusy(true);
    try {
      await api('/dhw/notice/ack', { method: 'POST', body: '{}' });
      setData(current => current ? { ...current, notice: null } : current);
      ctx.lux?.reload?.();
      ctx.notify?.(t('usage.noticeDismissed'));
    } catch (e) { ctx.notify?.(e.message, true); }
    finally { setAckBusy(false); }
  };
  const reviewNotice = () => suggestRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });

  const suggested = data?.suggested;
  const canApply = Boolean(suggested && circ?.admin && circ?.onMinutes != null && circ?.offMinutes != null && (suggested.schedule.weekdays.length || suggested.schedule.weekend.length));
  const suggestedWindows = suggested ? `E–R: ${windowsText(suggested.schedule.weekdays)} · L–P: ${windowsText(suggested.schedule.weekend)}` : '';

  const matrix = data?.matrix;
  const max = matrix ? Math.max(1, ...DAYS.flatMap(day => matrix.perDay[day])) : 1;
  const coverage = (getWindows) => {
    if (!matrix) return null;
    let total = 0, covered = 0;
    for (const day of DAYS) for (let hour = 0; hour < 24; hour++) {
      const events = matrix.events[day][hour];
      total += events;
      if (events && coversHour(getWindows(day), hour)) covered += events;
    }
    return total ? covered / total : null;
  };
  const currentCoverage = circ && data ? coverage(day => windowsForCurrent(circ, day)) : null;
  const suggestedCoverage = data ? coverage(day => windowsForSuggested(suggested, day)) : null;
  const percent = value => value == null ? null : Math.round(value * 100);
  const profileMax = data ? Math.max(1, ...data.profile.weekday, ...data.profile.weekend) : 1;

  return <Pane id="water.usage" title={t('usage.title')} subtitle={data ? t('usage.subtitle', { days }) : t('usage.loading')} extra={period} level={2} className="nx-panel usage-panel" defaultOpen>
    {error ? <p className="nx-warn"><AlertCircle size={15}/>{t('usage.error', { error })}</p> : !data ? <div className="nx-skeleton" aria-label={t('usage.loading')}><i/></div> : <>
      {data.notice && <div className="usage-drift" role="status">
        <Info size={16}/>
        <div>
          <b>{t('usage.noticeTitle')}</b>
          <p>{t('usage.noticeBody', { days: data.notice.days || 14, recent: percent(data.notice.recentCoverage), baseline: percent(data.notice.baselineCoverage), suggested: percent(data.notice.suggestedCoverage) })}</p>
        </div>
        <button type="button" className="nx-link" onClick={reviewNotice}>{t('usage.noticeReview')}</button>
        <button type="button" className="nx-link" onClick={dismissNotice} disabled={ackBusy}>{t('usage.noticeDismiss')}</button>
      </div>}
      {data.coverage < 0.8 && <p className="nx-warn"><AlertCircle size={15}/>{t('usage.lowCoverage', { percent: Math.round(data.coverage * 100) })}</p>}
      {data.events === 0 ? <p className="nx-muted">{t('usage.noEvents')}</p> : <>
        <div className="usage-summary">
          <span><b>{data.events}</b> {t('usage.events')}</span>
          <span><b>{data.days}</b> {t('usage.days')}</span>
          <span>{t('usage.coverage', { percent: Math.round(data.coverage * 100) })}</span>
          {currentCoverage != null && <span>{t('usage.coverageCurrent', { percent: percent(currentCoverage) })}</span>}
          {suggestedCoverage != null && <span className="usage-good">{t('usage.coverageSuggested', { percent: percent(suggestedCoverage) })}</span>}
        </div>

        <div className="usage-legend">
          <span><i className="current"/>{t('usage.legendCurrent')}</span>
          <span><i className="suggested"/>{t('usage.legendSuggested')}</span>
          <span className="usage-scale"><i/><i/><i/>{t('usage.eventsPerDay', { value: number(max, 1) })}</span>
        </div>

        <div className="usage-scroll">
          <div className="usage-heat" role="img" aria-label={t('usage.heatmap')}>
            <div className="usage-hour-head"><span/> {Array.from({ length: 24 }, (_, hour) => <span key={hour}>{hour % 3 === 0 ? String(hour).padStart(2, '0') : ''}</span>)}</div>
            {DAYS.map(day => <div className="usage-row" key={day}>
              <span className="usage-day">{dayName(day)}</span>
              {Array.from({ length: 24 }, (_, hour) => {
                const perDay = matrix.perDay[day][hour], events = matrix.events[day][hour], eventDays = matrix.days[day][hour];
                const level = perDay / max;
                return <i key={hour} className={`usage-cell${coversHour(windowsForCurrent(circ, day), hour) ? ' current' : ''}${coversHour(windowsForSuggested(suggested, day), hour) ? ' suggested' : ''}`}
                  title={t('usage.tooltip', { day: dayName(day), hour: String(hour).padStart(2, '0'), perDay: number(perDay, 2), events, days: eventDays })}
                  style={perDay ? { background: `color-mix(in srgb, var(--nx-water) ${Math.max(10, Math.round(level * 85))}%, var(--surface))` } : undefined}/>;
              })}
            </div>)}
          </div>
        </div>

        <h3 className="usage-subhead"><Clock3 size={13}/>{t('usage.profile')}</h3>
        <div className="usage-scroll">
          <div className="usage-profile">
            <div className="usage-hour-head"><span/> {Array.from({ length: 24 }, (_, hour) => <span key={hour}>{hour % 3 === 0 ? String(hour).padStart(2, '0') : ''}</span>)}</div>
            <div className="usage-profile-row">
              <span className="usage-day">{t('usage.weekdays')}</span>
              {data.profile.weekday.map((value, hour) => <span key={hour} className="usage-bar-cell" title={t('usage.profileTooltip', { day: t('usage.weekdays'), hour: String(hour).padStart(2, '0'), perDay: number(value, 2) })}><i style={{ height: `${Math.max(value ? 6 : 0, value / profileMax * 100)}%` }}/></span>)}
            </div>
            <div className="usage-profile-row">
              <span className="usage-day">{t('usage.weekend')}</span>
              {data.profile.weekend.map((value, hour) => <span key={hour} className="usage-bar-cell" title={t('usage.profileTooltip', { day: t('usage.weekend'), hour: String(hour).padStart(2, '0'), perDay: number(value, 2) })}><i style={{ height: `${Math.max(value ? 6 : 0, value / profileMax * 100)}%` }}/></span>)}
            </div>
          </div>
        </div>
      </>}

      {suggested && data.events > 0 && <div className="usage-suggest" ref={suggestRef}>
        <h3 className="usage-subhead"><Clock3 size={13}/>{t('usage.suggested')}</h3>
        <div className="usage-windows"><span><b>{t('usage.scheduleWeekdays')}</b>{windowsText(suggested.schedule.weekdays)}</span><span><b>{t('usage.scheduleWeekend')}</b>{windowsText(suggested.schedule.weekend)}</span></div>
        {(!suggested.schedule.weekdays.length || !suggested.schedule.weekend.length) && <p className="nx-warn usage-empty"><AlertCircle size={15}/>{t('usage.emptyGroup')}</p>}
        <p className="usage-note"><Info size={13}/>{t('usage.note')}</p>
        <div className="usage-actions">
          <span>{circ?.admin ? t('usage.applyHint') : t('usage.adminMissing')}</span>
          <Button kind="primary" icon={Save} disabled={!canApply || busy} onClick={() => { setDialogError(null); setConfirm(true); }}>{t('usage.apply')}</Button>
        </div>
        {circError && !circ && <p className="nx-warn"><AlertCircle size={15}/>{t('usage.circMissing')}</p>}
        {message && <p className="muted" role="status">{message}</p>}
      </div>}
    </>}
    <AdminPasswordDialog open={confirm} onClose={() => { setConfirm(false); setDialogError(null); }} onConfirm={finish} busy={busy} error={dialogError} title={t('usage.confirmTitle')} body={t('usage.confirmBody', { windows: suggestedWindows })} adminHint={!circ?.admin ? t('usage.adminMissing') : null}/>
  </Pane>;
}
