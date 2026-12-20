// Tarbevee seadistuste paigutus: igapäevaselt kasutatavad põhiseaded ja
// lisavõimalused eraldi. myUplink esitab sama tarbevee tsooni ja kõrgendatud
// tarbevee funktsiooni mitmel kujul (40007/40009 ja tsoonid 40006/40008) –
// need on kordused ja need jätame Tarbevee seadistuste paneelist välja.
export const DHW_PRIMARY_IDS = ['5004', '5105'];
export const DHW_ADVANCED_IDS = ['25000', '25001', '6146', '6147'];
export const DHW_HIDDEN_IDS = ['40007', '40009'];

export const DHW_DESCRIPTION_KEYS = {
  '5004': 'dhwSettings.modeHint',
  '5105': 'dhwSettings.setpointHint',
  '25000': 'dhwSettings.quickChargeHint',
  '25001': 'dhwSettings.boostHint',
  '6146': 'dhwSettings.boostTargetHint',
  '6147': 'dhwSettings.boostDurationHint'
};

const idOf = point => String(point?.parameterId ?? '');

export const isDhwPrimary = point => DHW_PRIMARY_IDS.includes(idOf(point));
export const isHiddenDhwSetting = point => DHW_HIDDEN_IDS.includes(idOf(point));

// Tagastab põhiseaded ja lisavõimalused etteantud järjekorras. Tundmatud
// kirjutatavad punktid jäävad lisavõimaluste lõppu, et uus API väli ei kaoks.
export function splitDhwSettings(points = []) {
  const writable = points.filter(point => point?.writable && !isHiddenDhwSetting(point));
  const byId = new Map(writable.map(point => [idOf(point), point]));
  const primary = DHW_PRIMARY_IDS.map(id => byId.get(id)).filter(Boolean);
  const knownAdvanced = DHW_ADVANCED_IDS.map(id => byId.get(id)).filter(Boolean);
  const unknown = writable.filter(point => !DHW_PRIMARY_IDS.includes(idOf(point)) && !DHW_ADVANCED_IDS.includes(idOf(point)));
  return { primary, advanced: [...knownAdvanced, ...unknown] };
}

export const dhwDescriptionKey = point => DHW_DESCRIPTION_KEYS[idOf(point)] || null;
