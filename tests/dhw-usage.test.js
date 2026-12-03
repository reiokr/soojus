import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeDhwUsage, buildMatrix, detectDraws, detectPatternChange, scheduleCoverage, suggestWindows } from '../server/dhw-usage.js';

// Testid jooksevad Europe/Tallinn ajavööndis (package.json "test").
const at = (day, hour, minute = 0) => new Date(2026, 10, 30 + day, hour, minute).toISOString();

function draw(day, hour, drops) {
  // 07:00 45.0, 07:01 44.6, ... – langused on drops massiivis.
  const rows = [{ time: at(day, hour), water: 45 }];
  let water = 45;
  drops.forEach((drop, index) => { water -= drop; rows.push({ time: at(day, hour, index + 1), water: Math.round(water * 10) / 10 }); });
  return rows;
}

function week() {
  // Esmaspäev 30.11.2026 – pühapäev 06.12.2026. Igal päeval baasandmed.
  const rows = [];
  for (let day = 0; day < 7; day++) {
    rows.push({ time: at(day, 0), water: 45 });
    rows.push({ time: at(day, 23, 59), water: 45 });
  }
  for (let day = 0; day < 5; day++) {
    rows.push(...draw(day, 7, [0.4, 0.6, 0.4]));
    rows.push(...draw(day, 20, [0.5, 0.5]));
  }
  return rows;
}

test('detectDraws groups consecutive drops and ignores sensor noise', () => {
  const rows = [
    { time: at(0, 7, 0), water: 45.0 },
    { time: at(0, 7, 1), water: 44.9 }, // 0.1 – ei loe
    { time: at(0, 7, 2), water: 44.5 }, // 0.4 – loeb
    { time: at(0, 7, 3), water: 44.0 }, // 0.5 – sama sündmus
    { time: at(0, 7, 30), water: 44.0 }, // vaheaeg > 10 min
    { time: at(0, 7, 31), water: 43.4 } // uus sündmus
  ];
  const result = detectDraws(rows);
  assert.equal(result.events.length, 2);
  assert.equal(result.events[0].dropK, 0.9);
  assert.equal(result.events[1].dropK, 0.6);
});

test('buildMatrix counts draw events by local weekday/hour, not by drop size', () => {
  const rows = week();
  // Üks suur dušš harval ajal – see on ikka üks sündmus.
  rows.push(...draw(2, 3, [20]));
  const matrix = buildMatrix(rows, { days: 7 });
  assert.equal(matrix.events.length, 11);
  // Esmaspäev (day 0) kell 7 ja 20: üks sündmus kummaski.
  assert.equal(matrix.matrix.events[1][7] > 0, true);
  assert.equal(matrix.matrix.events[1][20] > 0, true);
  // Suur üksik dušš kolmapäeval kell 3 ei domineeri; sagedus 07/20 on suurem.
  assert.equal(matrix.matrix.events[3][3], 1);
  assert.equal(matrix.profile.weekday[7], 1);
  assert.equal(matrix.profile.weekday[20], 1);
  assert.equal(matrix.profile.weekday[3], 0.2);
});

test('suggestWindows follows frequent hours and leaves rare showers out', () => {
  const profile = Array(24).fill(0);
  profile[7] = 1; profile[20] = 1; profile[3] = 0.2;
  const result = suggestWindows(profile);
  assert.deepEqual(result.windows.map(window => `${window.start}-${window.end}`), ['06:30-08:30', '19:30-21:30']);
  assert.equal(result.coverage, 0.91);
});

test('analyzeDhwUsage returns profiles, coverage and a 5+2 suggestion', () => {
  const data = analyzeDhwUsage(week(), { days: 7, now: Date.parse(at(6, 23, 59)) });
  assert.equal(data.events, 10);
  assert.equal(data.daysWithData, 7);
  assert.equal(data.profile.weekday[7], 1);
  assert.equal(data.profile.weekend[7], 0);
  assert.equal(data.suggested.program, 1);
  assert.ok(data.suggested.schedule.weekdays.some(window => window.start <= '07:00' && window.end >= '08:00'));
  assert.equal(data.suggested.schedule.weekend.length, 0);
  assert.ok(data.coverage > 0 && data.coverage <= 1);
});

test('scheduleCoverage measures the share of draw events inside a schedule', () => {
  const usage = analyzeDhwUsage(week(), { days: 7 });
  const good = { weekdays: [{ start: '06:30', end: '08:30' }, { start: '19:30', end: '21:30' }], weekend: [] };
  assert.equal(scheduleCoverage(usage, 1, good), 1);
  const bad = { weekdays: [{ start: '09:00', end: '10:00' }], weekend: [] };
  assert.equal(scheduleCoverage(usage, 1, bad), 0);
});

test('detectPatternChange notices a sustained drop and a useful new suggestion', () => {
  const usage = analyzeDhwUsage(week(), { days: 7 });
  const current = { weekdays: [{ start: '06:30', end: '08:30' }], weekend: [] };
  const changed = detectPatternChange({ baselineCoverage: 0.95, recent: usage, currentProgram: 1, currentSchedule: current, minEvents: 5, minCoverage: 0 });
  assert.equal(changed.changed, true);
  assert.equal(changed.recentCoverage, 0.5);
  assert.equal(changed.suggestedCoverage, 1);
  const stable = detectPatternChange({ baselineCoverage: 0.95, recent: usage, currentProgram: 1, currentSchedule: { weekdays: [{ start: '06:30', end: '08:30' }, { start: '19:30', end: '21:30' }], weekend: [] }, minEvents: 5, minCoverage: 0 });
  assert.equal(stable.changed, false);
});

test('detectPatternChange ignores small drift, sparse data and low coverage', () => {
  const usage = analyzeDhwUsage(week(), { days: 7 });
  const current = { weekdays: [{ start: '06:30', end: '08:30' }], weekend: [] };
  // Langus ainult 5 protsendipunkti – väiksem kui 10 pp künnis.
  assert.equal(detectPatternChange({ baselineCoverage: 0.55, recent: usage, currentProgram: 1, currentSchedule: current, minEvents: 5, minCoverage: 0 }).changed, false);
  // Andmete katvus liiga madal, kuigi langus on suur.
  assert.equal(detectPatternChange({ baselineCoverage: 0.95, recent: { ...usage, coverage: 0.5 }, currentProgram: 1, currentSchedule: current, minEvents: 5, minCoverage: 0.8 }).changed, false);
  // Liiga vähe tõmbeid, et mustri muutust usaldada.
  assert.equal(detectPatternChange({ baselineCoverage: 0.95, recent: usage, currentProgram: 1, currentSchedule: current, minEvents: 50, minCoverage: 0 }).changed, false);
});
