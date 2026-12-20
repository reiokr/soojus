import React from 'react';
import { AlertCircle, CircleHelp, Droplets, Flame, Power, SlidersHorizontal, Thermometer } from 'lucide-react';
import { enumText, number, tempStep, tempUnit, tempValue } from './lib.js';
import { t } from './i18n/index.js';
import { Badge, Button, Empty, PanelTitle, Reading } from './ui.jsx';
import { dhwDescriptionKey, isDhwPrimary, splitDhwSettings } from './dhw-settings.js';

function ControlPage({ waterPage, points, online, setEditing, categories, mode, errors }) {
  const group = waterPage ? 'Tarbevesi' : 'Küte';
  const filtered = points.filter(p => p.group === group);
  const writable = filtered.filter(p => p.writable);
  const dhw = waterPage ? splitDhwSettings(writable) : null;
  const card = p => {
    const descKey = waterPage ? dhwDescriptionKey(p) : null;
    const detail = p.parameterId === '6147'
      ? t('cp.hours30', { hours: number(Number(p.value) / 3600) })
      : p.enumValues?.length
        ? (waterPage ? '' : t('cp.allowedChoices', { count: p.enumValues.length }))
        : t('cp.range', { min: number(p.du === tempUnit() ? tempValue(p.min) : p.min), max: number(p.du === tempUnit() ? tempValue(p.max) : p.max), unit: p.du, step: number(p.du === tempUnit() ? tempStep(p.step) : p.step, 3) });
    return <section className={`panel control-card${waterPage && isDhwPrimary(p) ? ' is-primary' : ''}`} key={p.parameterId}>
      <div className="control-card-top"><span className={`square-icon ${waterPage ? 'blue' : 'orange'}`}>{p.enumValues?.length ? <Power size={19} /> : <Thermometer size={19} />}</span><span className="param-id">#{p.parameterId}</span></div>
      <h3>{p.label}</h3>
      <div className="control-current">{p.enumValues?.length ? p.display : <>{number(p.dv)} <small>{p.du || (p.parameterId === '6147' ? 'sek' : '')}</small></>}</div>
      <p>{descKey ? <>{t(descKey)}{detail && <span className="control-detail">{detail}</span>}</> : detail}</p>
      <Button icon={SlidersHorizontal} onClick={() => setEditing({ type: 'point', point: p })} disabled={!online}>{t('cp.editSetting')}</Button>
    </section>;
  };
  const empty = <section className="panel"><Empty icon={SlidersHorizontal} title={t('cp.emptyTitle')}>{t('cp.emptyBody')}</Empty></section>;
  const waterTemp = filtered.find(p => p.parameterId === '6')?.value;
  const readings = filtered.filter(p => !p.writable).filter(p => !(waterPage && p.parameterId === '40010' && (waterTemp == null || p.value == null || Math.abs(Number(p.value) - Number(waterTemp)) < 0.3)));
  return <>
    <div className="control-intro"><div className={`control-intro-icon ${waterPage ? 'blue' : 'orange'}`}>{waterPage ? <Droplets size={30} /> : <Flame size={30} />}</div><div><h2>{waterPage ? t('cp.waterTitle') : t('cp.heatTitle')}</h2><p>{waterPage ? t('cp.waterLead') : t('cp.heatLead')}</p></div><Badge tone={online ? 'green' : 'amber'}>{online ? t('cp.ready') : t('cp.offline')}</Badge></div>
    {waterPage ? <>
      <h2 className="section-heading">{t('dhwSettings.primary')} <span>{t('cp.params', { count: dhw.primary.length })}</span></h2>
      <p className="section-lead">{t('dhwSettings.primaryHint')}</p>
      <div className="control-grid is-primary">{dhw.primary.map(card)}</div>
      {dhw.advanced.length > 0 && <>
        <h2 className="section-heading">{t('dhwSettings.advanced')} <span>{t('cp.params', { count: dhw.advanced.length })}</span></h2>
        <p className="section-lead">{t('dhwSettings.advancedHint')}</p>
        <div className="control-grid">{dhw.advanced.map(card)}</div>
      </>}
      {!dhw.primary.length && !dhw.advanced.length && empty}
    </> : <>
      <h2 className="section-heading">{t('cp.settings')} <span>{t('cp.params', { count: writable.length })}</span></h2>
      <div className="control-grid">{writable.map(card)}</div>
      {!writable.length && empty}
    </>}
    {waterPage && errors.zones && <div className="info-banner warning"><AlertCircle size={17} />Tsoonid: {errors.zones}</div>}
    {!waterPage && categories['sh-smartMode'] && <section className="panel smart-mode"><PanelTitle title={t('cp.homeMode')} subtitle={t('cp.current', { mode: enumText(mode) })} /><Button onClick={() => setEditing({ type: 'mode', mode })} disabled={!online}>{t('cp.editHome')}</Button></section>}
    <section className="panel readings-panel"><PanelTitle title={waterPage ? t('cp.readingsWater') : t('cp.readingsHeat')} subtitle={t('cp.reported')} /><div className="reading-grid">{readings.map(p => <Reading key={p.parameterId} point={p} />)}</div></section>
    <div className="info-banner"><CircleHelp size={18} /><span>{t('cp.scheduleNote')}</span></div>
  </>;
}

export default ControlPage;
