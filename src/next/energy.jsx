import React, { useEffect, useId, useMemo, useState } from 'react';
import { AlertCircle, AlertTriangle, ChevronDown, Download, Info } from 'lucide-react';
import { ComposedChart, Bar, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import { api, number, tempUnit, tempValue } from '../lib.js';
import { t, getLocale } from '../i18n/index.js';
import { DEFAULT_TARIFF, parseTariff, dayCost, totalCost, monthlyCost, effectiveRates, splitElectric, nightHours } from './tariff.js';
import { spotMap, variableCost, exchangeCost, periodSplit, networkRates, packageCosts } from './prices.js';
import { forecastMonth } from './forecast.js';
import { Pane } from '../collapse.jsx';
import { CardOrderDialog, CardOrderTrigger, useCardOrder } from '../card-order.jsx';

const TARIFF_KEY = 'soojus.energy.tariff';
const LEGACY_PRICE_KEY = 'soojus.energy.price';
const METER_KEY = 'soojus.energy.meter';
const COMPARE_KEY = 'soojus.energy.compare';
const NIGHT_SHARE_KEY = 'soojus.energy.nightShare';

const readTariff = () => {
  try {
    const raw = localStorage.getItem(TARIFF_KEY);
    if (raw) return parseTariff(JSON.parse(raw));
    const legacy = localStorage.getItem(LEGACY_PRICE_KEY);
    if (legacy != null) return parseTariff({ ...DEFAULT_TARIFF, price: Number(legacy) });
  } catch { /* privaatne režiim või vigane salvestus */ }
  return { ...DEFAULT_TARIFF };
};

const padMonth = value => String(value).padStart(2, '0');
const monthKey = date => `${date.getFullYear()}-${padMonth(date.getMonth() + 1)}`;
const previousMonth = () => { const now = new Date(); return monthKey(new Date(now.getFullYear(), now.getMonth() - 1, 1)); };
const monthLabel = value => {
  const [year, month] = String(value).split('-').map(Number);
  return new Intl.DateTimeFormat(getLocale(), { month: 'long', year: 'numeric' }).format(new Date(year, month - 1, 1));
};

const readMeter = () => {
  try {
    const raw = JSON.parse(localStorage.getItem(METER_KEY) || '{}');
    if (raw.months && typeof raw.months === 'object') {
      const month = raw.month && raw.month !== monthKey(new Date()) ? raw.month : previousMonth();
      return { month, months: raw.months };
    }
    // Vana salvestus oli üks lame objekt; vii see eelmise kuu alla.
    const legacy = { total: raw.total ?? '', day: raw.day ?? '', night: raw.night ?? '', bill: raw.bill ?? '' };
    if (Object.values(legacy).some(value => value !== '')) {
      const month = previousMonth();
      return { month, months: { [month]: legacy } };
    }
    return { month: previousMonth(), months: {} };
  } catch { return { month: previousMonth(), months: {} }; }
};

const readNightShare = () => {
  try {
    const raw = localStorage.getItem(NIGHT_SHARE_KEY);
    if (raw == null || raw === '') return null;
    const value = Number(raw);
    return Number.isFinite(value) && value >= 0 && value <= 100 ? value : null;
  } catch { return null; }
};

const readCompare = () => {
  try {
    const raw = JSON.parse(localStorage.getItem(COMPARE_KEY) || '{}');
    // Vanad salvestused ilma auto-liputa: kui päev/öö hinnad on veel vaikeväärtused, järgi praegust paketti.
    const untouched = Number(raw.day ?? 0.22) === 0.22 && Number(raw.night ?? 0.12) === 0.12;
    return { fixed: raw.fixed ?? 0.19, day: raw.day ?? 0.22, night: raw.night ?? 0.12, margin: raw.margin ?? 0.01, auto: typeof raw.auto === 'boolean' ? raw.auto : untouched };
  } catch { return { fixed: 0.19, day: 0.22, night: 0.12, margin: 0.01, auto: true }; }
};

const hourOptions = Array.from({ length: 24 }, (_, hour) => hour);
const hourLabel = hour => `${String(hour).padStart(2, '0')}:00`;

function Tip({ text }) {
  const id = useId();
  return <span className="en-tipwrap">
    <button type="button" className="en-info" aria-label={t('energy.costGapAria')} aria-describedby={id}><AlertTriangle size={12}/></button>
    <span id={id} className="en-tip" role="tooltip">{text}</span>
  </span>;
}

function Card({ label, value, unit, hint, warn }) {
  return <div className="en-card"><small className="en-card-label">{label}{warn && <Tip text={warn}/>}</small><b>{value}{unit && <i>{unit}</i>}</b>{hint && <em>{hint}</em>}</div>;
}

export default function EnergyPage({ ctx }) {
  const [days, setDays] = useState(30);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [tariff, setTariff] = useState(readTariff);
  const [meter, setMeter] = useState(readMeter);
  const [compare, setCompare] = useState(readCompare);
  const [nightShare, setNightShare] = useState(readNightShare);
  const [tariffOpen, setTariffOpen] = useState(false);
  const [prices, setPrices] = useState(null);
  const [pricesBusy, setPricesBusy] = useState(true);
  const [pricesError, setPricesError] = useState(null);
  const [forecastHistory, setForecastHistory] = useState(null);
  const [forecastError, setForecastError] = useState(null);

  useEffect(() => {
    if (!ctx.selection) return;
    let live = true;
    setError(null);
    api(`/energy?device=${encodeURIComponent(ctx.selection)}&days=${days}`)
      .then(result => { if (live) setData(result); })
      .catch(e => { if (live) setError(e.message); });
    return () => { live = false; };
  }, [ctx.selection, days]);

  useEffect(() => {
    if (!ctx.selection) return undefined;
    let live = true;
    const controller = new AbortController();
    setForecastHistory(null);
    setForecastError(null);
    api(`/energy?device=${encodeURIComponent(ctx.selection)}&days=365`, { signal: controller.signal })
      .then(result => { if (live) setForecastHistory(result); })
      .catch(error => { if (live && !controller.signal.aborted) setForecastError(error.message); });
    return () => { live = false; controller.abort(); };
  }, [ctx.selection]);

  useEffect(() => {
    let live = true, timer = null, attempts = 0;
    setPricesBusy(true); setPricesError(null);
    const load = () => api(`/prices?days=${days}`).then(result => {
      if (!live) return;
      setPrices(result);
      if (result.syncing && attempts < 5) { attempts += 1; timer = setTimeout(load, 1500); }
      else setPricesBusy(false);
    }).catch(e => { if (live) { setPricesError(e.message); setPricesBusy(false); } });
    load();
    return () => { live = false; if (timer) clearTimeout(timer); };
  }, [days]);

  const updateMeter = patch => {
    const month = meter.month;
    const next = { ...meter, months: { ...meter.months, [month]: { ...(meter.months[month] ?? {}), ...patch } } };
    setMeter(next);
    try { localStorage.setItem(METER_KEY, JSON.stringify(next)); } catch { /* privaatne režiim */ }
  };
  const selectMeterMonth = month => {
    const next = { ...meter, month };
    setMeter(next);
    try { localStorage.setItem(METER_KEY, JSON.stringify(next)); } catch { /* privaatne režiim */ }
  };

  const updateTariff = patch => {
    const next = parseTariff({ ...tariff, ...patch });
    setTariff(next);
    try { localStorage.setItem(TARIFF_KEY, JSON.stringify(next)); } catch { /* privaatne režiim */ }
  };

  const updateCompare = patch => {
    let next = { ...compare, ...patch };
    if ('fixed' in patch || 'day' in patch || 'night' in patch) {
      if (compare.auto) {
        // Kui hinnad olid automaatselt praegusest paketist, jäädvusta need enne käsitsi muutmist,
        // et teine väli ei hüppaks tagasi vana vaikeväärtuse peale.
        const currentRates = effectiveRates(tariff);
        const autoEnergy = tariff.type === 'detail' ? tariff.energyPrice * (1 + tariff.vat / 100) : null;
        next = { ...compare, ...{
          fixed: tariff.type === 'detail' ? autoEnergy : tariff.type === 'single' ? tariff.price : compare.fixed,
          day: tariff.type === 'detail' ? autoEnergy : splitMode ? currentRates.day : compare.day,
          night: tariff.type === 'detail' ? autoEnergy : splitMode ? currentRates.night : compare.night
        }, ...patch, auto: false };
      } else next.auto = false;
    }
    setCompare(next);
    try { localStorage.setItem(COMPARE_KEY, JSON.stringify(next)); } catch { /* privaatne režiim */ }
  };
  const useCurrentPackagePrices = () => {
    const next = { ...compare, auto: true };
    setCompare(next);
    try { localStorage.setItem(COMPARE_KEY, JSON.stringify(next)); } catch { /* privaatne režiim */ }
  };
  const updateNightShare = value => {
    const next = value === '' || value == null ? null : Number(value);
    const valid = next != null && Number.isFinite(next) && next >= 0 && next <= 100 ? next : null;
    setNightShare(valid);
    try { valid == null ? localStorage.removeItem(NIGHT_SHARE_KEY) : localStorage.setItem(NIGHT_SHARE_KEY, String(valid)); } catch { /* privaatne režiim */ }
  };

  const dark = ctx.theme === 'dark';
  const colors = {
    heat: dark ? '#ff9b6a' : '#d9784a',
    electric: dark ? '#7fc4ff' : '#4c8fbf',
    cop: dark ? '#6fe0c8' : '#2f9e83',
    grid: dark ? '#2c3439' : '#e3e9ed',
    tick: dark ? '#a9b8c2' : '#5f7280'
  };
  const totals = data?.totals ?? {};
  const electricKnown = data?.electricKnown !== false;
  const dual = tariff.type === 'dual';
  const detail = tariff.type === 'detail';
  const splitMode = dual || detail;
  const rates = effectiveRates(tariff);
  const fixedCost = monthlyCost(tariff, days);
  const cost = electricKnown && data ? totalCost(data.days, tariff, days) : null;
  const meterValues = meter.months[meter.month] ?? {};
  const meterTotal = Number(meterValues.total) || (Number(meterValues.day) || 0) + (Number(meterValues.night) || 0);
  const meterDay = Number(meterValues.day) || 0, meterNight = Number(meterValues.night) || 0;
  const hasMeter = meterTotal > 0;
  const meterBill = Number(meterValues.bill) || null;
  const meterDays = useMemo(() => (forecastHistory?.days ?? []).filter(day => typeof day.day === 'string' && day.day.startsWith(`${meter.month}-`)), [forecastHistory, meter.month]);
  const meterMonthTotals = useMemo(() => {
    const sum = meterDays.reduce((acc, day) => {
      acc.electricKwh += Number(day.electricKwh) || 0;
      acc.heatKwh += Number(day.heatKwh) || 0;
      acc.hours += Number(day.hours) || 0;
      acc.coveredSeconds += Number(day.coveredSeconds) || 0;
      acc.expectedSeconds += Number(day.expectedSeconds) || 0;
      return acc;
    }, { electricKwh: 0, heatKwh: 0, hours: 0, coveredSeconds: 0, expectedSeconds: 0 });
    return { ...sum, coverage: sum.expectedSeconds > 0 ? Math.min(1, sum.coveredSeconds / sum.expectedSeconds) : 0 };
  }, [meterDays]);
  const meterPumpCostMeasured = useMemo(() => meterDays.reduce((sum, day) => sum + (dayCost(day, tariff) ?? 0), 0), [meterDays, tariff]);
  const meterCoverage = meterMonthTotals.coverage;
  const meterPumpKwh = meterMonthTotals.electricKwh;
  const meterPumpEstimate = meterDays.length === 0 ? null : meterCoverage > 0.05 ? meterPumpKwh / meterCoverage : meterPumpKwh;
  const meterPumpCostEstimate = meterDays.length === 0 ? null : meterCoverage > 0.05 ? meterPumpCostMeasured / meterCoverage : meterPumpCostMeasured;
  const meterEstimated = meterCoverage < 0.9;
  const meterVent = useMemo(() => {
    const sum = { kwh: 0, cost: 0, coveredSeconds: 0 };
    for (const day of forecastHistory?.ventilation?.days ?? []) {
      if (!day.day.startsWith(`${meter.month}-`)) continue;
      sum.kwh += day.electricKwh;
      sum.cost += dayCost(day, tariff) ?? 0;
      sum.coveredSeconds += day.coveredSeconds;
    }
    return sum;
  }, [forecastHistory, meter.month, tariff]);
  const meterVentCoverage = meterMonthTotals.expectedSeconds > 0 ? Math.min(1, meterVent.coveredSeconds / meterMonthTotals.expectedSeconds) : 0;
  const meterVentEstimate = meterVentCoverage >= 0.5 ? meterVent.kwh / meterVentCoverage : null;
  const meterVentCostEstimate = meterVentEstimate != null ? meterVent.cost / meterVentCoverage : null;
  const meterWholeFixed = detail ? (tariff.monthlyNetwork + tariff.monthlySeller) * (1 + tariff.vat / 100) : 0;
  const meterWholeVariable = !hasMeter ? null : tariff.type === 'single' ? meterTotal * tariff.price : (meterDay + meterNight > 0 ? (detail ? meterDay * rates.day + meterNight * rates.night : meterDay * tariff.dayPrice + meterNight * tariff.nightPrice) : null);
  const meterWholeCost = meterWholeVariable == null ? null : meterWholeVariable + meterWholeFixed;
  const meterOtherKwh = hasMeter && meterPumpEstimate != null ? Math.max(0, meterTotal - meterPumpEstimate - (meterVentEstimate ?? 0)) : null;
  const cents = value => Math.round(value * 100);
  const meterOtherCost = meterWholeCost != null && meterPumpCostEstimate != null
    ? Math.max(0, cents(meterWholeCost) - cents(meterWholeFixed) - cents(meterPumpCostEstimate) - cents(meterVentCostEstimate ?? 0)) / 100
    : null;
  const meterOtherEstimated = meterEstimated || meterVentEstimate != null;
  const meterPumpShare = hasMeter && meterPumpEstimate != null ? meterPumpEstimate / meterTotal : null;
  const meterBillDiff = meterBill != null && meterWholeCost != null ? (cents(meterWholeCost) - cents(meterBill)) / 100 : null;
  const meterLoading = !forecastHistory && !forecastError;
  const meterHasData = meterDays.length > 0;
  const meterMonthOptions = (() => {
    const list = [];
    const now = new Date();
    for (let i = 1; i <= 12; i++) {
      const date = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const value = monthKey(date);
      list.push({ value, label: monthLabel(value) });
    }
    if (meter.month && meter.month !== monthKey(now) && !list.some(item => item.value === meter.month)) list.unshift({ value: meter.month, label: monthLabel(meter.month) });
    return list;
  })();
  const pumpCost = electricKnown && data ? (data.days ?? []).reduce((sum, day) => sum + (dayCost(day, tariff) ?? 0), 0) : null;
  const coverage = data?.totals?.coverage ?? null;
  const ventKwh = data?.ventilation?.kwh ?? null;
  const ventCoverage = data?.ventilation?.coverage ?? null;
  const nightHoursCount = nightHours(tariff.nightStart, tariff.nightEnd).length;
  const ventRate = (rates.day * (24 - nightHoursCount) + rates.night * nightHoursCount) / 24;
  const ventCost = ventKwh != null ? ventKwh * ventRate : null;
  const comparison = useMemo(() => periodSplit(data?.days, tariff, {
    coverage: totals.coverage,
    nightShare: nightShare == null ? null : nightShare / 100
  }), [data, tariff, totals.coverage, nightShare]);
  const detailCompare = tariff.type === 'detail';
  const autoEnergy = detailCompare ? tariff.energyPrice * (1 + tariff.vat / 100) : null;
  const compareDay = compare.auto && splitMode ? (detailCompare ? autoEnergy : rates.day) : Number(compare.day);
  const compareNight = compare.auto && splitMode ? (detailCompare ? autoEnergy : rates.night) : Number(compare.night);
  const compareFixed = compare.auto ? (detailCompare ? autoEnergy : tariff.type === 'single' ? tariff.price : Number(compare.fixed)) : Number(compare.fixed);
  const currentVariable = data ? variableCost(data.days, tariff) + comparison.missingKwh * comparison.averageRate : null;
  const packageTotals = data ? packageCosts(comparison, tariff, { fixed: compareFixed, day: compareDay, night: compareNight }) : null;
  const net = networkRates(tariff);
  const fixedTotal = packageTotals?.fixed ?? null;
  const dualResult = packageTotals ? { cost: packageTotals.dual, kwh: comparison.estimatedKwh } : null;
  const spot = useMemo(() => spotMap(prices?.prices), [prices]);
  const exchange = data && prices?.prices?.length ? exchangeCost(data.days, spot, tariff, Number(compare.margin)) : null;
  const exchangeTotal = exchange?.average != null ? (exchange.average + (detailCompare ? net.balancing : 0)) * comparison.estimatedKwh : null;
  const priceInput = value => String(Number(Number(value).toFixed(5)));
  const avgPrice = value => value != null && comparison.estimatedKwh > 0 ? value / comparison.estimatedKwh : null;
  const diffCell = value => value == null || currentVariable == null ? '—' : <span className={value < currentVariable ? 'cheaper' : value > currentVariable ? 'dearer' : ''}>{value > currentVariable ? '+' : ''}{number(value - currentVariable, 2)} €</span>;
  const split = useMemo(() => (data?.days ?? []).reduce((sum, day) => {
    const value = splitElectric(day, tariff);
    return { day: sum.day + value.dayKwh, night: sum.night + value.nightKwh };
  }, { day: 0, night: 0 }), [data, tariff]);
  const chartDays = useMemo(() => (data?.days ?? []).map(day => ({
    ...day,
    label: day.day.slice(5),
    electricChart: electricKnown ? day.electricKwh : null
  })), [data, electricKnown]);
  const rows = useMemo(() => [...(data?.days ?? [])].reverse(), [data]);
  const forecast = useMemo(() => forecastMonth({
    historyDays: forecastHistory?.days,
    forecastDays: ctx.weather?.view?.weather?.days,
    tariff,
    nightShareOverride: nightShare == null ? null : nightShare / 100,
    now: new Date()
  }), [forecastHistory, ctx.weather?.view?.weather?.days, tariff, nightShare]);
  const forecastMonthLabel = new Intl.DateTimeFormat(getLocale(), { month: 'long', year: 'numeric' }).format(new Date());

  const hasData = Boolean(data && (totals.heatKwh > 0 || (totals.electricKwh ?? 0) > 0));

  const exportCsv = () => {
    if (!data) return;
    const head = [t('energy.tableDay'), t('energy.tableHeat'), ...(splitMode ? [t('energy.tableDayKwh'), t('energy.tableNightKwh')] : [t('energy.tableElectric')]), t('energy.tableCop'), t('energy.tableCost'), t('energy.tableHours'), t('energy.tableOutdoor', { unit: tempUnit() })];
    const lines = rows.map(day => {
      const value = splitMode ? splitElectric(day, tariff) : null;
      return [
        day.day,
        number(day.heatKwh, 2),
        ...(splitMode ? [number(value.dayKwh, 2), number(value.nightKwh, 2)] : [electricKnown ? number(day.electricKwh, 2) : '']),
        electricKnown && day.cop != null ? number(day.cop, 2) : '',
        electricKnown ? number(dayCost(day, tariff), 2) : '',
        electricKnown && day.hours != null ? number(day.hours, 1) : '',
        day.outdoor == null ? '' : number(tempValue(day.outdoor), 1)
      ].join(';');
    });
    const blob = new Blob(['\uFEFF' + head.join(';') + '\n' + lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `soojus-energia-${days}p.csv`;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const period = <div className="segmented en-period" role="group" aria-label={t('energy.period')}>
    {[[7, t('energy.d7')], [30, t('energy.d30')], [90, t('energy.d90')], [365, t('energy.d365')]].map(([value, label]) =>
      <button key={value} type="button" className={days === value ? 'selected' : ''} aria-pressed={days === value} onClick={() => setDays(value)}>{label}</button>)}
  </div>;

  const tariffName = tariff.type === 'single' ? t('energy.single') : tariff.type === 'dual' ? t('energy.dual') : t('energy.detail');
  const tariffSummary = tariff.type === 'single'
    ? `${number(tariff.price, 4)} €/kWh`
    : tariff.type === 'detail'
      ? t('energy.effective', { day: number(rates.day, 4), night: number(rates.night, 4) })
      : t('energy.ratesShort', { day: number(tariff.dayPrice, 4), night: number(tariff.nightPrice, 4) });
  const tariffFields = <div className="en-tariff">
    <div className="segmented en-tariff-type" role="group" aria-label={t('energy.tariff')}>
      <button type="button" className={tariff.type === 'single' ? 'selected' : ''} aria-pressed={tariff.type === 'single'} onClick={() => updateTariff({ type: 'single' })}>{t('energy.single')}</button>
      <button type="button" className={dual ? 'selected' : ''} aria-pressed={dual} onClick={() => updateTariff({ type: 'dual' })}>{t('energy.dual')}</button>
      <button type="button" className={detail ? 'selected' : ''} aria-pressed={detail} onClick={() => updateTariff({ type: 'detail' })}>{t('energy.detail')}</button>
    </div>
    <small className="en-tariff-hint">{t('energy.tariffHint')}</small>
    {detail && <small className="en-tariff-hint">{t('energy.detailHint')}</small>}
    {tariff.type === 'single' && <label className="en-price"><span>{t('energy.price')}</span><input type="number" min="0" step="0.01" value={tariff.price} onChange={e => updateTariff({ price: e.target.value })} aria-label={t('energy.price')}/><b>{t('energy.priceUnit')}</b></label>}
    {dual && <>
      <label className="en-price"><span>{t('energy.dayPrice')}</span><input type="number" min="0" step="0.01" value={tariff.dayPrice} onChange={e => updateTariff({ dayPrice: e.target.value })} aria-label={t('energy.dayPrice')}/><b>{t('energy.priceUnit')}</b></label>
      <label className="en-price"><span>{t('energy.nightPrice')}</span><input type="number" min="0" step="0.01" value={tariff.nightPrice} onChange={e => updateTariff({ nightPrice: e.target.value })} aria-label={t('energy.nightPrice')}/><b>{t('energy.priceUnit')}</b></label>
      <label className="en-price"><span>{t('energy.nightStart')}</span><select value={tariff.nightStart} onChange={e => updateTariff({ nightStart: Number(e.target.value) })} aria-label={t('energy.nightStart')}>{hourOptions.map(hour => <option key={hour} value={hour}>{hourLabel(hour)}</option>)}</select></label>
      <label className="en-price"><span>{t('energy.nightEnd')}</span><select value={tariff.nightEnd} onChange={e => updateTariff({ nightEnd: Number(e.target.value) })} aria-label={t('energy.nightEnd')}>{hourOptions.map(hour => <option key={hour} value={hour}>{hourLabel(hour)}</option>)}</select></label>
    </>}
    {detail && <>
      <div className="en-detail-grid">
        {[
          ['energyPrice', 'energy.energyPrice', tariff.energyPrice, '0.00001'],
          ['balancing', 'energy.balancing', tariff.balancing, '0.00001'],
          ['networkDay', 'energy.networkDay', tariff.networkDay, '0.00001'],
          ['networkNight', 'energy.networkNight', tariff.networkNight, '0.00001'],
          ['security', 'energy.security', tariff.security, '0.00001'],
          ['excise', 'energy.excise', tariff.excise, '0.00001'],
          ['renewable', 'energy.renewable', tariff.renewable, '0.00001'],
          ['vat', 'energy.vat', tariff.vat, '1'],
          ['monthlyNetwork', 'energy.monthlyNetwork', tariff.monthlyNetwork, '0.01'],
          ['monthlySeller', 'energy.monthlySeller', tariff.monthlySeller, '0.01']
        ].map(([field, key, value, step]) => <label className="en-price" key={field}><span>{t(key)}</span><input type="number" min="0" max={field === 'vat' ? 100 : undefined} step={step} value={value} onChange={e => updateTariff({ [field]: e.target.value })} aria-label={t(key)}/></label>)}
        <label className="en-price"><span>{t('energy.nightStart')}</span><select value={tariff.nightStart} onChange={e => updateTariff({ nightStart: Number(e.target.value) })} aria-label={t('energy.nightStart')}>{hourOptions.map(hour => <option key={hour} value={hour}>{hourLabel(hour)}</option>)}</select></label>
        <label className="en-price"><span>{t('energy.nightEnd')}</span><select value={tariff.nightEnd} onChange={e => updateTariff({ nightEnd: Number(e.target.value) })} aria-label={t('energy.nightEnd')}>{hourOptions.map(hour => <option key={hour} value={hour}>{hourLabel(hour)}</option>)}</select></label>
      </div>
      <label className="en-check"><input type="checkbox" checked={tariff.includeMonthly} onChange={e => updateTariff({ includeMonthly: e.target.checked })}/>{t('energy.includeMonthly')}</label>
      <small className="en-monthly-hint">{t('energy.monthlyHint')}</small>
    </>}
    {splitMode && <div className="en-night-share">
      <label className="en-price"><span>{t('energy.forecastNightShare')}</span><input type="number" min="0" max="100" step="1" value={nightShare ?? ''} placeholder={Math.round(((forecast?.historyNightShare ?? comparison.historyNightShare) ?? 0) * 100)} onChange={e => updateNightShare(e.target.value)} aria-label={t('energy.forecastNightShare')}/></label>
      <span className="muted">{nightShare == null ? t('energy.forecastNightAuto', { percent: Math.round(((forecast?.historyNightShare ?? comparison.historyNightShare) ?? 0) * 100) }) : t('energy.forecastNightManual')}</span>
      {nightShare != null && <button type="button" className="text-button" onClick={() => updateNightShare('')}>{t('energy.forecastNightReset')}</button>}
      <small className="muted">{t('energy.forecastNightHint')}</small>
    </div>}
  </div>;

  const cardIds = ['energy.forecast', ...(data ? ['energy.meter'] : []), ...(hasData ? ['energy.compare', 'energy.chart', 'energy.table'] : [])];
  const layout = useCardOrder('energy', cardIds);

  if (error) return <section className="nx-panel"><div className="nx-panel-head"><h2>{t('energy.summary')}</h2>{period}</div><p className="nx-warn"><AlertCircle size={15}/>{t('energy.error')} {error}</p></section>;
  if (!data) return <div className="nx-skeleton" aria-label={t('energy.loading')}><i/><i/><i/></div>;

  const forecastCard = <Pane id="energy.forecast" title={t('energy.forecastTitle')} extra={<span className="nx-muted">{forecastMonthLabel}</span>} level={2} className="nx-panel en-forecast" defaultOpen>
  {forecastError && !forecastHistory && <p className="nx-warn"><AlertCircle size={15}/>{t('energy.forecastError', { error: forecastError })}</p>}
  {!forecastHistory && !forecastError && <div className="nx-skeleton" aria-label={t('energy.forecastLoading')}><i/></div>}
  {forecast?.available ? <>
    <div className="en-cards en-forecast-cards">
      <Card label={t(forecast.imputedKwh > 0 ? 'energy.forecastSpentEstimate' : 'energy.forecastSpent')} value={number(forecast.actualCost, 2)} unit="€" hint={`${number(forecast.actualKwh, 1)} ${t('energy.kwh')}`}/>
      <Card label={t('energy.forecastRemaining')} value={number(forecast.forecastCost, 2)} unit="€" hint={`${number(forecast.forecastKwh, 1)} ${t('energy.kwh')}`}/>
      <Card label={t('energy.forecastTotal')} value={number(forecast.totalCost, 2)} unit="€" hint={t('energy.forecastRange', { low: number(forecast.lowCost, 2), high: number(forecast.highCost, 2) })}/>
    </div>
    {forecast.imputedKwh > 0 && <p className="en-note">{t('energy.forecastImputed', { kwh: number(forecast.imputedKwh, 1), percent: Math.round(forecast.actualCoverage * 100) })}</p>}
    {tariff.type !== 'single' && <p className="en-note">{t('energy.forecastNight', { percent: Math.round((forecast.nightShare ?? 0) * 100) })}</p>}
    <div className="en-forecast-progress" role="progressbar" aria-label={t('energy.forecastTitle')} aria-valuemin="0" aria-valuemax={forecast.daysInMonth} aria-valuenow={forecast.daysElapsed}>
      <i style={{ width: `${forecast.daysInMonth ? Math.min(100, forecast.daysElapsed / forecast.daysInMonth * 100) : 0}%` }}/>
    </div>
    <p className="en-forecast-days">{t('energy.forecastDays', { elapsed: forecast.daysElapsed, total: forecast.daysInMonth, remaining: forecast.daysRemaining })}</p>
    {!forecast.confident && <p className="nx-warn"><AlertCircle size={15}/>{t('energy.forecastUncertain')}</p>}
    <p className="en-note">{forecast.model
      ? (forecast.forecastDaysUsed > 0 ? t('energy.forecastBasis', { n: forecast.model.n, weather: forecast.forecastDaysUsed, climate: forecast.climateDaysUsed }) : t('energy.forecastBasisNoWeather', { n: forecast.model.n, climate: forecast.climateDaysUsed }))
      : t('energy.forecastAverage')}</p>
    {forecast.fixedCost > 0 && <p className="en-note">{t('energy.forecastFixed', { value: number(forecast.fixedCost, 2) })}</p>}
    <p className="en-note">{t('energy.forecastCaveat')}</p>
  </> : forecast && !forecast.available ? <p className="nx-muted">{t(forecast.reason === 'noElectric' ? 'energy.forecastNoElectric' : 'energy.forecastNoHistory')}</p> : null}
</Pane>;
  const meterCard = <Pane id="energy.meter" title={t('meter.title')} extra={<span className="nx-muted">{t('meter.hint')}</span>} level={2} className="nx-panel" defaultOpen>
  <div className="en-meter-inputs">
    <label className="en-price"><span>{t('meter.month')}</span><select value={meter.month} onChange={e => selectMeterMonth(e.target.value)} aria-label={t('meter.month')}>{meterMonthOptions.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
    <label className="en-price"><span>{t('meter.total')}</span><input type="number" min="0" step="0.1" value={meterValues.total ?? ''} onChange={e => updateMeter({ total: e.target.value })} aria-label={t('meter.total')}/></label>
    <label className="en-price"><span>{t('meter.day')}</span><input type="number" min="0" step="0.1" value={meterValues.day ?? ''} onChange={e => updateMeter({ day: e.target.value })} aria-label={t('meter.day')}/></label>
    <label className="en-price"><span>{t('meter.night')}</span><input type="number" min="0" step="0.1" value={meterValues.night ?? ''} onChange={e => updateMeter({ night: e.target.value })} aria-label={t('meter.night')}/></label>
    <label className="en-price"><span>{t('meter.bill')}</span><input type="number" min="0" step="0.01" value={meterValues.bill ?? ''} onChange={e => updateMeter({ bill: e.target.value })} aria-label={t('meter.bill')}/></label>
  </div>
  {meterLoading ? <p className="nx-muted">{t('meter.loading')}</p> : !meterHasData ? <p className="nx-warn"><AlertCircle size={15}/>{t('meter.noData', { month: monthLabel(meter.month) })}</p> : !hasMeter ? <p className="nx-muted">{t('meter.empty')}</p> : <>
    {meterWholeVariable == null && tariff.type !== 'single' && <p className="nx-warn"><AlertCircle size={15}/>{t('meter.needSplit')}</p>}
    {meterCoverage < 0.5 && <p className="nx-warn"><AlertCircle size={15}/>{t('meter.lowCoverage', { percent: Math.round(meterCoverage * 100) })}</p>}
    <dl className="en-meter-list">
      <div><dt>{t('meter.whole')}</dt><dd>{number(meterTotal, 1)} kWh{meterWholeCost != null ? ` · ${number(meterWholeCost, 2)} €` : ''}</dd></div>
      <div><dt>{t('meter.pump')}</dt><dd>{meterPumpEstimate != null ? `${number(meterPumpEstimate, 1)} kWh` : '—'}{meterPumpCostEstimate != null ? ` · ${number(meterPumpCostEstimate, 2)} €` : ''}</dd></div>
      <div><dt>{t('energy.ventilation')}</dt><dd>{meterVentEstimate != null ? `${number(100 * meterVentEstimate / meterTotal, 1)}% · ${number(meterVentEstimate, 1)} kWh · ${number(meterVentCostEstimate, 2)} €` : '—'}</dd></div>
      <div><dt>{meterOtherEstimated ? t('meter.otherEstimated') : t('meter.other')}</dt><dd>{meterOtherKwh != null ? `${number(meterOtherKwh, 1)} kWh` : '—'}{meterOtherCost != null ? ` · ${number(meterOtherCost, 2)} €` : ''}</dd></div>
      {meterWholeCost != null && meterWholeFixed > 0 && <div><dt>{t('meter.fixed')}</dt><dd>{number(meterWholeFixed, 2)} €</dd></div>}
      {meterPumpShare != null && <div><dt>{meterEstimated ? t('meter.shareEstimated') : t('meter.share')}</dt><dd>{number(meterPumpShare * 100, 0)}%</dd></div>}
    </dl>
    {meterEstimated && meterPumpEstimate != null && <p className="en-meter-bill">{t('meter.estimateMonth', { measured: number(meterPumpKwh, 1), percent: number(meterCoverage * 100, 1) })}</p>}
    <p className="en-meter-bill">{meterVentEstimate != null
      ? t('meter.ventEstimate', { percent: Math.round(meterVentCoverage * 100) })
      : t('meter.ventUnavailable', { percent: Math.round(meterVentCoverage * 100) })}</p>
    {meterOtherKwh != null && <p className="en-meter-bill">{t(meterVentEstimate != null ? 'meter.otherHintVent' : 'meter.otherHint')}</p>}
    {meterWholeCost != null && meterWholeFixed > 0 && <p className="en-meter-bill">{t('meter.fixedHint', { network: number(tariff.monthlyNetwork, 2), seller: number(tariff.monthlySeller, 2), vat: number(tariff.vat, 2) })}</p>}
    {meterBillDiff != null && <p className="en-meter-bill">{t('meter.billLine', { bill: number(meterBill, 2), computed: number(meterWholeCost, 2), diff: `${meterBillDiff > 0 ? '+' : ''}${number(meterBillDiff, 2)}` })}</p>}
  </>}
</Pane>;
  const compareCard = <Pane id="energy.compare" title={t('compare.title')} extra={<span className="nx-muted">{t('compare.subtitle')}</span>} level={2} className="nx-panel" defaultOpen>
  {detailCompare && <p className="en-compare-basis muted">{t('compare.energyOnly')}</p>}
  <div className="en-compare-inputs">
    <label className="en-price"><span>{t(detailCompare ? 'compare.fixedEnergy' : 'compare.fixedPrice')}</span><input type="number" min="0" step="0.01" value={compare.auto ? (detailCompare ? priceInput(autoEnergy) : tariff.type === 'single' ? tariff.price : compare.fixed) : compare.fixed} onChange={e => updateCompare({ fixed: e.target.value })} aria-label={t(detailCompare ? 'compare.fixedEnergy' : 'compare.fixedPrice')}/></label>
    <label className="en-price"><span>{t(detailCompare ? 'compare.dayEnergy' : 'compare.dayPrice')}</span><input type="number" min="0" step="0.01" value={compare.auto && splitMode ? priceInput(detailCompare ? autoEnergy : rates.day) : compare.day} onChange={e => updateCompare({ day: e.target.value })} aria-label={t(detailCompare ? 'compare.dayEnergy' : 'compare.dayPrice')}/></label>
    <label className="en-price"><span>{t(detailCompare ? 'compare.nightEnergy' : 'compare.nightPrice')}</span><input type="number" min="0" step="0.01" value={compare.auto && splitMode ? priceInput(detailCompare ? autoEnergy : rates.night) : compare.night} onChange={e => updateCompare({ night: e.target.value })} aria-label={t(detailCompare ? 'compare.nightEnergy' : 'compare.nightPrice')}/></label>
    <label className="en-price"><span>{t('compare.margin')}</span><input type="number" min="0" step="0.001" value={compare.margin} onChange={e => updateCompare({ margin: e.target.value })} aria-label={t('compare.margin')} title={t('compare.marginHint')}/></label>
  </div>
  <p className="en-compare-margin-hint muted">{t('compare.marginHint')}</p>
  <p className="en-compare-auto muted">
    {compare.auto
      ? t(detailCompare ? 'compare.autoEnergy' : tariff.type === 'single' ? 'compare.autoFixed' : 'compare.autoPrices', { value: number(tariff.price, 2), day: number(rates.day, 4), night: number(rates.night, 4) })
      : <button type="button" className="text-button" onClick={useCurrentPackagePrices}>{t('compare.useCurrent')}</button>}
  </p>
  {pricesError && <p className="nx-warn"><AlertCircle size={15}/>{t('compare.noPrices')}</p>}
  {comparison.missingKwh > 0.05 && <p className="en-note">{t('compare.estimate', { measured: number(comparison.measuredKwh, 1), missing: number(comparison.missingKwh, 1), estimated: number(comparison.estimatedKwh, 1), percent: Math.round(comparison.coverage * 100) })}{splitMode ? ` ${t('compare.estimateNight', { percent: Math.round(comparison.nightShare * 100) })}` : ''}</p>}
  <div className="en-table-wrap">
    <table className="en-table en-compare">
      <thead><tr><th>{t('compare.package')}</th><th>{t('compare.cost')}</th><th>{t('compare.average')}</th><th>{t('compare.difference')}</th></tr></thead>
      <tbody>
        <tr className="current"><td>{t('compare.current')}</td><td>{currentVariable != null ? `${number(currentVariable, 2)} €` : '—'}</td><td>{avgPrice(currentVariable) != null ? `${number(avgPrice(currentVariable), 3)} €/kWh` : '—'}</td><td>—</td></tr>
        <tr><td>{t('compare.fixed')}</td><td>{fixedTotal != null ? `${number(fixedTotal, 2)} €` : '—'}</td><td>{avgPrice(fixedTotal) != null ? `${number(avgPrice(fixedTotal), 3)} €/kWh` : '—'}</td><td>{diffCell(fixedTotal)}</td></tr>
        <tr><td>{t('compare.dual')}</td><td>{dualResult != null ? `${number(dualResult.cost, 2)} €` : '—'}</td><td>{avgPrice(dualResult?.cost) != null ? `${number(avgPrice(dualResult.cost), 3)} €/kWh` : '—'}</td><td>{diffCell(dualResult?.cost)}</td></tr>
        <tr><td>{t('compare.exchange')}{exchange && exchange.coverage < 0.95 ? <small>{t('compare.coverage', { percent: Math.round(exchange.coverage * 100) })}</small> : null}</td><td>{pricesBusy ? '…' : exchangeTotal != null ? `${number(exchangeTotal, 2)} €` : '—'}</td><td>{avgPrice(exchangeTotal) != null ? `${number(avgPrice(exchangeTotal), 3)} €/kWh` : '—'}</td><td>{exchangeTotal != null ? diffCell(exchangeTotal) : '—'}</td></tr>
      </tbody>
    </table>
  </div>
  <p className="en-note">{t(detailCompare ? 'compare.noteDetail' : 'compare.note')}</p>
</Pane>;
  const chartCard = <Pane id="energy.chart" title={t('energy.chartTitle')} extra={<span className="nx-muted">{data.source === 'lux' ? t('energy.sourceLux') : t('energy.sourceUplink')}</span>} level={2} className="nx-panel" defaultOpen>
  <div className="en-chart">
    <ResponsiveContainer width="100%" height="100%">
      <ComposedChart data={chartDays} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke={colors.grid} strokeDasharray="3 4"/>
        <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: colors.grid }} tickMargin={8} tick={{ fontSize: 12, fill: colors.tick }} interval="preserveStartEnd" minTickGap={18}/>
        <YAxis yAxisId="kwh" tickLine={false} axisLine={false} width={40} tick={{ fontSize: 12, fill: colors.tick }} tickFormatter={value => number(value, 0)}/>
        {electricKnown && <YAxis yAxisId="cop" orientation="right" tickLine={false} axisLine={false} width={38} tick={{ fontSize: 12, fill: colors.tick }} domain={[0, 'auto']} tickFormatter={value => number(value, 1)}/>}
        <Tooltip formatter={(value, name) => [value == null ? '—' : `${number(value, name === t('energy.cop') ? 2 : 1)}${name === t('energy.cop') ? '' : ` ${t('energy.kwh')}`}`, name]} labelFormatter={label => label}/>
        <Legend/>
        <Bar yAxisId="kwh" dataKey="heatKwh" name={t('energy.chartHeat')} fill={colors.heat} radius={[3, 3, 0, 0]} maxBarSize={22}/>
        {electricKnown && <Bar yAxisId="kwh" dataKey="electricChart" name={t('energy.chartElectric')} fill={colors.electric} radius={[3, 3, 0, 0]} maxBarSize={22}/>}
        {electricKnown && <Line yAxisId="cop" dataKey="cop" name={t('energy.cop')} stroke={colors.cop} strokeWidth={2} dot={false} connectNulls/>}
      </ComposedChart>
    </ResponsiveContainer>
  </div>
</Pane>;
  const tableCard = <Pane id="energy.table" title={t('energy.tableTitle')} extra={<span className="nx-muted">{t('energy.total')}: {number(totals.heatKwh, 1)} {t('energy.kwh')}{electricKnown ? ` · ${number(totals.electricKwh, 1)} ${t('energy.kwh')} · COP ${number(totals.cop, 2)}${cost != null ? ` · ${number(cost, 2)} €` : ''}` : ''}</span>} level={2} className="nx-panel" defaultOpen>
  <div className="en-table-wrap">
    <table className="en-table">
      <thead><tr><th>{t('energy.tableDay')}</th><th>{t('energy.tableHeat')}</th>{splitMode ? <><th>{t('energy.tableDayKwh')}</th><th>{t('energy.tableNightKwh')}</th></> : <th>{t('energy.tableElectric')}</th>}<th>{t('energy.tableCop')}</th><th>{t('energy.tableCost')}</th><th>{t('energy.tableHours')}</th><th>{t('energy.tableOutdoor', { unit: tempUnit() })}</th></tr></thead>
      <tbody>{rows.map(day => {
        const splitDay = splitMode ? splitElectric(day, tariff) : null;
        return <tr key={day.day}>
          <td>{day.day}</td>
          <td>{number(day.heatKwh, 1)}</td>
          {splitMode ? <><td>{number(splitDay.dayKwh, 1)}</td><td>{number(splitDay.nightKwh, 1)}</td></> : <td>{electricKnown ? number(day.electricKwh, 1) : '—'}</td>}
          <td>{electricKnown && day.cop != null ? number(day.cop, 2) : '—'}</td>
          <td>{electricKnown ? number(dayCost(day, tariff), 2) : '—'}</td>
          <td>{electricKnown && day.hours != null ? number(day.hours, 1) : '—'}</td>
          <td>{day.outdoor == null ? '—' : number(tempValue(day.outdoor), 1)}</td>
        </tr>;
      })}</tbody>
    </table>
  </div>
  <p className="en-note">{t('energy.note')}{detail ? ` ${t('energy.detailNote')}` : ''} {t('energy.ventNote')}</p>
</Pane>;
  const cards = {
    'energy.forecast': forecastCard,
    'energy.meter': meterCard,
    'energy.compare': hasData ? compareCard : null,
    'energy.chart': hasData ? chartCard : null,
    'energy.table': hasData ? tableCard : null
  };
  const cardItems = [
    { id: 'energy.forecast', title: t('energy.forecastTitle') },
    { id: 'energy.meter', title: t('meter.title') },
    ...(hasData ? [
      { id: 'energy.compare', title: t('compare.title') },
      { id: 'energy.chart', title: t('energy.chartTitle') },
      { id: 'energy.table', title: t('energy.tableTitle') }
    ] : [])
  ];

  return <>
    <CardOrderTrigger onClick={layout.openDialog}/>
    <section className="nx-panel">
      <div className="nx-panel-head"><h2>{t('energy.summary')}</h2>{period}</div>
      {!electricKnown && <p className="nx-warn"><AlertCircle size={15}/>{t('energy.noElectric')}</p>}
      {hasData ? <>
        <div className="en-cards">
          <Card label={t('energy.heat')} value={number(totals.heatKwh, 1)} unit={t('energy.kwh')}/>
          <Card label={t('energy.electric')} value={electricKnown ? number(totals.electricKwh, 1) : '—'} unit={electricKnown ? t('energy.kwh') : null} hint={splitMode && electricKnown ? t('energy.split', { day: number(split.day, 1), night: number(split.night, 1) }) : null}/>
          <Card label={t('energy.cop')} value={electricKnown && totals.cop != null ? number(totals.cop, 2) : '—'} hint={t('energy.copHint')}/>
          <Card label={t('energy.cost')} value={cost != null ? number(cost, 2) : '—'} unit={cost != null ? '€' : null} hint={detail && electricKnown && fixedCost > 0 ? t('energy.includesFixed', { value: number(fixedCost, 2) }) : null} warn={electricKnown && cost != null && coverage != null && coverage < 0.95 ? t('energy.costGap', { percent: Math.round(coverage * 100) }) : null}/>
          <Card label={t('energy.hours')} value={electricKnown ? number(totals.hours, 1) : '—'} unit={electricKnown ? t('energy.h') : null}/>
          {ventKwh != null && <Card label={t('energy.ventilation')} value={number(ventKwh, 1)} unit={t('energy.kwh')} hint={`${ventCost != null ? `${number(ventCost, 2)} €` : ''}${ventCoverage != null && ventCoverage < 0.9 ? ` · ${t('energy.ventCoverage', { percent: Math.round(ventCoverage * 100) })}` : ''}`}/>}
        </div>
        <p className="en-note en-cop-note"><Info size={14}/><span>{t('energy.copExplained')}</span></p>
        {coverage != null && <p className="en-coverage">{t('energy.coverage', { percent: Math.round(coverage * 100) })}{coverage < 0.9 ? ` · ${t('energy.coverageWarn')}` : ''}</p>}
        <div className="en-tariff-disclosure">
          <div className="en-tariff-current"><b>{t('energy.tariff')}</b><small>{tariffName} · {tariffSummary}</small></div>
          <button type="button" className="nx-edit" aria-expanded={tariffOpen} aria-controls="energy-tariff-fields" onClick={() => setTariffOpen(open => !open)}>
            <ChevronDown size={15} className={tariffOpen ? 'is-open' : ''}/>{tariffOpen ? t('energy.tariffDone') : t('energy.tariffEdit')}
          </button>
        </div>
        {tariffOpen && <div id="energy-tariff-fields">{tariffFields}</div>}
        <div className="en-tariff-foot">
          {(!detail || rates.fixedMonthly > 0) && <small>{detail ? t('energy.fixed', { value: number(rates.fixedMonthly, 2) }) : `${t('energy.priceHint')}${tariff.type !== 'single' ? ` ${t('energy.nightHint', { start: hourLabel(tariff.nightStart), end: hourLabel(tariff.nightEnd) })}` : ''}`}</small>}
          <button type="button" className="nx-edit" onClick={exportCsv}><Download size={14}/>{t('energy.export')}</button>
        </div>
      </> : <p className="nx-muted">{t('energy.empty')}</p>}
    </section>

    {layout.order.map(id => <React.Fragment key={id}>{cards[id]}</React.Fragment>)}
    <CardOrderDialog open={layout.open} onClose={layout.closeDialog} onSave={layout.save} items={cardItems} order={layout.order} defaultOrder={cardItems.map(item => item.id)} pinned={[{ title: t('energy.summary') }]} notify={ctx?.notify}/>
  </>;
}
