// Tarbevee kasutuse muster: tõmbesündmused tarbevee temperatuuri langusest.
// Põhimõõdik on SAGEDUS kellaaja järgi, mitte languse suurus – üks suur dušš on
// üks sündmus nagu väike kätepesugi. Languse suurus kasutatakse ainult sündmuse
// tuvastamiseks ja kõrvalinfoks.
const MIN_DROP_PER_MINUTE = 0.3; // K/min; allapoole loeme sensorimüraks
const MAX_SAMPLE_GAP_MIN = 3; // suurem auk katkestab sündmuse
const GROUP_GAP_MIN = 10; // sama tõmbe järjestikused langused kuni 10 min vahega
const MIN_EVENT_DROP = 0.6; // K; üksikud 0,1–0,5 K kõikumised ei lähe arvesse
const MAX_WINDOWS = 5;

const finite = value => value == null || value === '' ? null : Number.isFinite(Number(value)) ? Number(value) : null;
const pad = value => String(value).padStart(2, '0');
const localDate = date => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const timeToText = value => {
  if (value >= 24) return '00:00';
  const hours = Math.floor(value), minutes = Math.round((value - hours) * 60);
  return `${pad(hours)}:${pad(minutes)}`;
};

function sampleTime(row) {
  if (row?.time) return Date.parse(row.time);
  if (row?.minute) return Date.parse(`${row.minute}:00.000Z`);
  return NaN;
}

// Üks tõmbesündmus = järjestikused langused, mille vahe on kuni GROUP_GAP_MIN.
export function detectDraws(rows) {
  const points = (rows ?? []).map(row => ({ time: sampleTime(row), water: finite(row?.water) }))
    .filter(row => Number.isFinite(row.time) && row.water != null)
    .sort((a, b) => a.time - b.time);
  const events = [];
  let active = null;
  const close = () => {
    if (active && active.drop >= MIN_EVENT_DROP) events.push({ start: active.start, end: active.last, dropK: Math.round(active.drop * 10) / 10, minutes: Math.max(1, Math.round((active.last - active.start) / 60000) + 1) });
    active = null;
  };
  for (let index = 1; index < points.length; index++) {
    const previous = points[index - 1], current = points[index];
    const gap = (current.time - previous.time) / 60000;
    if (!(gap > 0) || gap > MAX_SAMPLE_GAP_MIN) { close(); continue; }
    const drop = previous.water - current.water;
    if (drop >= MIN_DROP_PER_MINUTE) {
      if (active && current.time - active.last <= GROUP_GAP_MIN * 60000) {
        active.drop += drop;
        active.last = current.time;
      } else {
        close();
        active = { start: current.time, last: current.time, drop };
      }
    } else if (active && current.time - active.last > GROUP_GAP_MIN * 60000) close();
  }
  close();
  return { points, events };
}

// Profile: mitu sündmust päevas iga tunni kohta, eraldi tööpäevad/nädalavahetus.
export function buildMatrix(rows, { days = 30 } = {}) {
  const { points, events } = detectDraws(rows);
  const eventsMatrix = Array.from({ length: 7 }, () => Array(24).fill(0));
  const eventDays = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => new Set()));
  const dateSets = Array.from({ length: 7 }, () => new Set());
  const allDates = new Set();
  for (const point of points) {
    const date = new Date(point.time), day = date.getDay(), key = localDate(date);
    dateSets[day].add(key);
    allDates.add(key);
  }
  for (const event of events) {
    const date = new Date(event.start), day = date.getDay(), hour = date.getHours(), key = localDate(date);
    eventsMatrix[day][hour] += 1;
    eventDays[day][hour].add(key);
  }
  const dayCounts = dateSets.map(set => set.size);
  const perDay = eventsMatrix.map((row, day) => row.map(value => dayCounts[day] ? Math.round((value / dayCounts[day]) * 100) / 100 : 0));
  const daysMatrix = eventDays.map(row => row.map(set => set.size));
  const sum = (daysList, hour) => daysList.reduce((total, day) => total + eventsMatrix[day][hour], 0);
  const dayTotal = list => list.reduce((total, day) => total + dayCounts[day], 0);
  const weekdays = [1, 2, 3, 4, 5], weekendDays = [0, 6];
  const profile = {
    weekday: Array.from({ length: 24 }, (_, hour) => dayTotal(weekdays) ? Math.round(sum(weekdays, hour) / dayTotal(weekdays) * 100) / 100 : 0),
    weekend: Array.from({ length: 24 }, (_, hour) => dayTotal(weekendDays) ? Math.round(sum(weekendDays, hour) / dayTotal(weekendDays) * 100) / 100 : 0),
    all: Array.from({ length: 24 }, (_, hour) => allDates.size ? Math.round(sum([0, 1, 2, 3, 4, 5, 6], hour) / allDates.size * 100) / 100 : 0)
  };
  const coverage = Math.min(1, points.length / Math.max(1, days * 1440));
  const top = [];
  for (let day = 0; day < 7; day++) for (let hour = 0; hour < 24; hour++) if (perDay[day][hour] > 0) top.push({ day, hour, perDay: perDay[day][hour], events: eventsMatrix[day][hour], days: daysMatrix[day][hour] });
  top.sort((a, b) => b.perDay - a.perDay || b.events - a.events);
  return { events, points: points.length, coverage, dayCounts, matrix: { events: eventsMatrix, perDay, days: daysMatrix }, profile, top: top.slice(0, 8), allDates: allDates.size };
}

// Soovita kuni 5 akent: iga tipptunni ümber 30 min enne ja 1,5 h pärast.
// Aknad on release-ajad, seega pump saab enne tõmmet soojaks minna.
export function suggestWindows(profile) {
  const total = profile.reduce((sum, value) => sum + value, 0);
  if (!total) return { windows: [], coverage: 0 };
  const maxScore = Math.max(...profile);
  const minScore = maxScore * 0.2; // üksikud harvad tõmbed ei tee oma akent
  const coveredScore = list => list.length ? profile.reduce((sum, score, hour) => sum + (list.some(window => window.start < hour + 1 && window.end > hour) ? score : 0), 0) : 0;
  const centers = profile.map((score, hour) => ({ hour, score })).filter(item => item.score >= minScore && item.score > 0).sort((a, b) => b.score - a.score);
  const windows = [];
  for (const center of centers) {
    if (windows.length >= MAX_WINDOWS) break;
    const start = Math.max(0, center.hour - 0.5), end = Math.min(24, center.hour + 1.5);
    const overlap = windows.find(window => start < window.end && end > window.start);
    if (overlap) { overlap.start = Math.min(overlap.start, start); overlap.end = Math.max(overlap.end, end); }
    else windows.push({ start, end });
    if (coveredScore(windows) / total >= 0.85) break;
  }
  windows.sort((a, b) => a.start - b.start);
  const merged = [];
  for (const window of windows) {
    const last = merged.at(-1);
    if (last && window.start <= last.end) last.end = Math.max(last.end, window.end);
    else merged.push({ ...window });
  }
  const coverage = merged.length ? coveredScore(merged) / total : 0;
  return { windows: merged.map(window => ({ start: timeToText(window.start), end: timeToText(window.end) })), coverage: Math.round(coverage * 100) / 100 };
}

export function analyzeDhwUsage(rows, { days = 30, now = Date.now() } = {}) {
  const matrix = buildMatrix(rows, { days });
  const weekday = suggestWindows(matrix.profile.weekday), weekend = suggestWindows(matrix.profile.weekend);
  const weekdayScore = matrix.profile.weekday.reduce((sum, value) => sum + value, 0);
  const weekendScore = matrix.profile.weekend.reduce((sum, value) => sum + value, 0);
  const totalProfile = weekdayScore + weekendScore;
  const suggested = {
    program: 1,
    schedule: { weekdays: weekday.windows, weekend: weekend.windows },
    coverage: totalProfile ? Math.round((weekday.coverage * weekdayScore + weekend.coverage * weekendScore) / totalProfile * 100) / 100 : 0
  };
  const to = new Date(now), from = new Date(to.getTime() - days * 86400000);
  return {
    from: from.toISOString(), to: to.toISOString(), days,
    coverage: matrix.coverage,
    events: matrix.events.length,
    daysWithData: matrix.allDates,
    dayCounts: matrix.dayCounts,
    matrix: matrix.matrix,
    profile: matrix.profile,
    top: matrix.top,
    suggested,
    points: matrix.points
  };
}

const parseWindowTime = value => {
  if (Number.isInteger(value) && value >= 0 && value <= 86399) return value;
  if (typeof value !== 'string' || !/^\d{1,2}:\d{2}$/.test(value)) return null;
  const [hours, minutes] = value.split(':').map(Number);
  return hours > 23 || minutes > 59 ? null : hours * 3600 + minutes * 60;
};
const windowHours = window => {
  const start = parseWindowTime(window?.start ?? window?.startSec), end = parseWindowTime(window?.end ?? window?.endSec);
  return start == null || end == null || start === end ? null : { start: start / 3600, end: end / 3600 };
};
export function scheduleCoverage(usage, program, schedule) {
  if (!usage?.matrix?.events || !schedule) return null;
  const windowsForDay = day => {
    if (program === 0) return schedule.week || [];
    if (program === 1) return day >= 1 && day <= 5 ? schedule.weekdays || [] : schedule.weekend || [];
    return schedule.days?.find(item => item.day === day)?.windows || [];
  };
  let total = 0, covered = 0;
  for (let day = 0; day < 7; day++) {
    const windows = windowsForDay(day).map(windowHours).filter(Boolean);
    for (let hour = 0; hour < 24; hour++) {
      const events = usage.matrix.events[day][hour];
      total += events;
      if (!events) continue;
      const inside = windows.some(window => window.start < window.end ? hour >= window.start && hour < window.end : hour >= window.start || hour < window.end);
      if (inside) covered += events;
    }
  }
  return total ? covered / total : null;
}

// Triiv: kas viimase 14 päeva muster mahub enam praegusesse ajakavasse ja kas
// värske soovitus parandaks seda selgelt. Künnised on meelega tagasihoidlikud.
export function detectPatternChange({ baselineCoverage, recent, currentProgram, currentSchedule, minEvents = 20, minCoverage = 0.8, minDrop = 0.10, minGain = 0.08 } = {}) {
  if (!recent || recent.events < minEvents || recent.coverage < minCoverage || baselineCoverage == null) return { changed: false, recentCoverage: null, suggestedCoverage: null, baselineCoverage };
  if (!currentSchedule) return { changed: false, recentCoverage: null, suggestedCoverage: null, baselineCoverage };
  const recentCoverage = scheduleCoverage(recent, currentProgram, currentSchedule);
  const suggestedCoverage = scheduleCoverage(recent, 1, recent.suggested?.schedule);
  const changed = recentCoverage != null && suggestedCoverage != null && baselineCoverage - recentCoverage >= minDrop && suggestedCoverage - recentCoverage >= minGain;
  return { changed, recentCoverage, suggestedCoverage, baselineCoverage, events: recent.events, coverage: recent.coverage };
}
