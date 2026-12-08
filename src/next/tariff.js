// Elektritariifi puhtad abifunktsioonid.
// - single: üks lõpphind (koos maksudega)
// - dual:   päeva/öö lõpphinnad (koos maksudega)
// - detail: arve komponendid (energia, võrk, tasud, käibemaks) → arvutab päeva/öö hinna
// Öine aeg võib ületada keskööd (nt 22 → 7). Tunnijaotus tuleb energia-API päevarealt.

export const DEFAULT_TARIFF = Object.freeze({
  type: 'single',
  price: 0.19,
  dayPrice: 0.22,
  nightPrice: 0.12,
  nightStart: 22,
  nightEnd: 7,
  // Detailne vaade, Elektrum Eesti september 2026, Pilka mõõtepunkt (410,338 kWh).
  // VÄIKE KLÕPS: 2023 13,310 s/kWh (20% KM) = 11,09 neto; 2024 12,230 (22% KM)
  // = 10,025 neto; 2026 12,431 (24% KM) = sama 10,025 neto. Kuutasu neto on
  // kogu aeg 1,54 €/kuu (1,85 / 1,88 / 1,91 €/kuu koos KM-ga).
  // Bilansihaldus 0,00373 €/kWh on eraldi.
  energyPrice: 0.10025,
  balancing: 0.00373,
  networkDay: 0.0607,
  networkNight: 0.0351,
  security: 0.00758,
  excise: 0.0021,
  renewable: 0.0084,
  vat: 24,
  monthlyNetwork: 8.34,
  monthlySeller: 1.54,
  includeMonthly: false
});

const hour = (value, fallback) => {
  const number = Number(value);
  return Number.isInteger(number) && number >= 0 && number <= 23 ? number : fallback;
};
const price = (value, fallback) => {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : fallback;
};
const percent = (value, fallback) => {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 && number <= 100 ? number : fallback;
};

export function parseTariff(raw) {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_TARIFF };
  const type = raw.type === 'dual' ? 'dual' : raw.type === 'detail' ? 'detail' : 'single';
  let energyPrice = price(raw.energyPrice, DEFAULT_TARIFF.energyPrice);
  let balancing = raw.balancing == null ? DEFAULT_TARIFF.balancing : price(raw.balancing, DEFAULT_TARIFF.balancing);
  // Vana salvestus hoidis energia ja bilansihalduse ühes numbris (0,10398).
  if (raw.balancing == null && Math.abs(energyPrice - 0.10398) < 1e-6) {
    energyPrice = DEFAULT_TARIFF.energyPrice;
    balancing = DEFAULT_TARIFF.balancing;
  }
  return {
    type,
    price: price(raw.price, DEFAULT_TARIFF.price),
    dayPrice: price(raw.dayPrice, DEFAULT_TARIFF.dayPrice),
    nightPrice: price(raw.nightPrice, DEFAULT_TARIFF.nightPrice),
    nightStart: hour(raw.nightStart, DEFAULT_TARIFF.nightStart),
    nightEnd: hour(raw.nightEnd, DEFAULT_TARIFF.nightEnd),
    energyPrice,
    balancing,
    networkDay: price(raw.networkDay, DEFAULT_TARIFF.networkDay),
    networkNight: price(raw.networkNight, DEFAULT_TARIFF.networkNight),
    security: price(raw.security, DEFAULT_TARIFF.security),
    excise: price(raw.excise, DEFAULT_TARIFF.excise),
    renewable: price(raw.renewable, DEFAULT_TARIFF.renewable),
    vat: percent(raw.vat, DEFAULT_TARIFF.vat),
    monthlyNetwork: price(raw.monthlyNetwork, DEFAULT_TARIFF.monthlyNetwork),
    monthlySeller: price(raw.monthlySeller, DEFAULT_TARIFF.monthlySeller),
    includeMonthly: raw.includeMonthly === true
  };
}

export function nightHours(start, end) {
  const from = hour(start, DEFAULT_TARIFF.nightStart), to = hour(end, DEFAULT_TARIFF.nightEnd);
  if (from === to) return [];
  const hours = [];
  for (let current = from; current !== to; current = (current + 1) % 24) hours.push(current);
  return hours;
}

const ALL_HOURS = Object.freeze(Array.from({ length: 24 }, (_, hour) => hour));
const PUBLIC_HOLIDAYS = new Set(['01-01', '02-24', '05-01', '06-23', '06-24', '08-20', '12-24', '12-25', '12-26']);

function goodFriday(year) {
  // Gregoriuse kalendri ülestõusmispühade arvutus; suur reede on kaks päeva varem.
  const goldenYear = year % 19, century = Math.floor(year / 100), withinCentury = year % 100;
  const skippedLeapDays = century - Math.floor(century / 4);
  const lunarCorrection = Math.floor((century - Math.floor((century + 8) / 25) + 1) / 3);
  const fullMoon = (19 * goldenYear + skippedLeapDays - lunarCorrection + 15) % 30;
  const sunday = (32 + 2 * (century % 4) + 2 * Math.floor(withinCentury / 4) - fullMoon - withinCentury % 4) % 7;
  const adjustment = Math.floor((goldenYear + 11 * fullMoon + 22 * sunday) / 451);
  return Date.UTC(year, 2, 20 + fullMoon + sunday - 7 * adjustment);
}

export function tariffNightHours(day, tariff) {
  if (tariff.type === 'detail' && day) {
    // API päevavõti on juba Eesti kohalik kuupäev. UTC hoiab nädalapäeva brauseri ajavööndist sõltumatuna.
    const date = new Date(`${day}T00:00:00Z`);
    const weekday = date.getUTCDay(), month = date.getUTCMonth();
    if (weekday === 0 || weekday === 6 || PUBLIC_HOLIDAYS.has(day.slice(5)) ||
        ((month === 2 || month === 3) && date.getTime() === goodFriday(date.getUTCFullYear()))) return ALL_HOURS;
  }
  return nightHours(tariff.nightStart, tariff.nightEnd);
}

// Ühine päeva/öö lõpphind (€/kWh, koos käibemaksuga) ja kuutasu (€/kuu, koos KM-ga).
export function effectiveRates(tariff) {
  const config = parseTariff(tariff);
  if (config.type === 'single') return { day: config.price, night: config.price, fixedMonthly: 0 };
  if (config.type === 'dual') return { day: config.dayPrice, night: config.nightPrice, fixedMonthly: 0 };
  const factor = 1 + config.vat / 100;
  const base = config.energyPrice + config.balancing + config.security + config.excise + config.renewable;
  return {
    day: (base + config.networkDay) * factor,
    night: (base + config.networkNight) * factor,
    fixedMonthly: config.includeMonthly ? (config.monthlyNetwork + config.monthlySeller) * factor : 0
  };
}

// Jagab päeva elektri päevaseks ja öiseks. Kui tunnijaotust pole (vanad koondatud read),
// kasutatakse öötundide osakaalu kogu päevast.
export function splitElectric(day, tariff) {
  const total = Number(day?.electricKwh) || 0;
  const hours = tariffNightHours(day?.day, tariff);
  if (hours.length === 24) return { dayKwh: 0, nightKwh: total };
  const night = new Set(hours);
  const byHour = Array.isArray(day?.electricByHour) ? day.electricByHour : null;
  if (!byHour) {
    const nightKwh = total * hours.length / 24;
    return { dayKwh: total - nightKwh, nightKwh };
  }
  let nightKwh = 0;
  for (let h = 0; h < 24; h++) if (night.has(h)) nightKwh += Number(byHour[h]) || 0;
  return { dayKwh: Math.max(0, total - nightKwh), nightKwh };
}

export function dayCost(day, tariff) {
  if (day?.electricKwh == null) return null;
  const config = parseTariff(tariff), rates = effectiveRates(config);
  if (config.type === 'single') return day.electricKwh * rates.day;
  const { dayKwh, nightKwh } = splitElectric(day, config);
  return dayKwh * rates.day + nightKwh * rates.night;
}

// Kuutasu jagatakse valitud perioodi peale (kuu = 30,44 päeva).
export function monthlyCost(tariff, periodDays = 30) {
  const config = parseTariff(tariff);
  if (config.type !== 'detail' || !config.includeMonthly) return 0;
  return (config.monthlyNetwork + config.monthlySeller) * (1 + config.vat / 100) * Math.max(0, Number(periodDays) || 0) / 30.44;
}

export function totalCost(days, tariff, periodDays = 30) {
  const variable = (days ?? []).reduce((sum, day) => sum + (dayCost(day, tariff) ?? 0), 0);
  return variable + monthlyCost(tariff, periodDays);
}
