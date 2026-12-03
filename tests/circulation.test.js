import test from 'node:test';
import assert from 'node:assert/strict';
import { CIRC, parseCirculation, planCirculation, validateCycles, validateSchedule, writeCirculation, writeCirculationSettings } from '../server/circulation.js';

const params = () => { const p = new Array(1200).fill(0); p[CIRC.zip] = 0; p[CIRC.program] = 1; p[CIRC.on] = 5; p[CIRC.off] = 10; return p; };

test('parseCirculation reads the 5+2 circulation schedule', () => {
  const p = params();
  // Tööpäevad: 07:00–08:30 ja 10:00–11:30; nädalavahetus: 09:00–09:30.
  p[CIRC.five2] = 25200; p[CIRC.five2 + 1] = 30600;
  p[CIRC.five2 + 2] = 36000; p[CIRC.five2 + 3] = 41400;
  p[CIRC.five2 + 10] = 32400; p[CIRC.five2 + 11] = 34200;
  const view = parseCirculation(p);
  assert.equal(view.zip, true);
  assert.equal(view.mode, '5+2');
  assert.equal(view.onMinutes, 5);
  assert.equal(view.offMinutes, 10);
  assert.deepEqual(view.schedule.weekdays, [
    { startSec: 25200, endSec: 30600, start: '07:00', end: '08:30' },
    { startSec: 36000, endSec: 41400, start: '10:00', end: '11:30' }
  ]);
  assert.deepEqual(view.schedule.weekend, [{ startSec: 32400, endSec: 34200, start: '09:00', end: '09:30' }]);
});

test('parseCirculation handles week mode and BLP', () => {
  const p = params();
  p[CIRC.program] = 0; p[CIRC.week] = 21600; p[CIRC.week + 1] = 79200;
  assert.equal(parseCirculation(p).schedule.week[0].start, '06:00');
  p[CIRC.zip] = 1;
  assert.equal(parseCirculation(p).zip, false);
});

test('validateCycles accepts the controller ranges and rejects invalid steps', () => {
  assert.deepEqual(validateCycles({ onMinutes: 1, offMinutes: 0 }), { on: 1, off: 0 });
  assert.deepEqual(validateCycles({ onMinutes: 10, offMinutes: 10 }), { on: 10, off: 10 });
  assert.deepEqual(validateCycles({ onMinutes: 120, offMinutes: 120 }), { on: 120, off: 120 });
  assert.throws(() => validateCycles({ onMinutes: 11, offMinutes: 10 }), /Tööaeg/);
  assert.throws(() => validateCycles({ onMinutes: 5, offMinutes: 12 }), /Paus/);
  assert.throws(() => validateCycles({ onMinutes: 0, offMinutes: 10 }), /Tööaeg/);
});

test('writeCirculation writes both cycle values and verifies them', async () => {
  const state = params();
  const writes = [];
  const read = async () => state;
  const write = async ({ index, value }) => { writes.push({ index, value }); state[index] = value; return value; };
  const result = await writeCirculation({ host: 'test', onMinutes: 6, offMinutes: 0, read, write });
  assert.equal(result.changed, true);
  assert.deepEqual(writes, [{ index: CIRC.on, value: 6 }, { index: CIRC.off, value: 0 }]);
  assert.equal(result.after.onMinutes, 6);
  assert.equal(result.after.offMinutes, 0);
  assert.equal(result.before.onMinutes, 5);
});

test('writeCirculation does nothing when the values are unchanged', async () => {
  const state = params();
  let writes = 0;
  const result = await writeCirculation({ host: 'test', onMinutes: 5, offMinutes: 10, read: async () => state, write: async () => { writes++; } });
  assert.equal(result.changed, false);
  assert.equal(writes, 0);
});

test('writeCirculation refuses BLP mode', async () => {
  const state = params();
  state[CIRC.zip] = 1;
  await assert.rejects(writeCirculation({ host: 'test', onMinutes: 6, offMinutes: 10, read: async () => state, write: async () => {} }), /BLP/);
});

test('validateSchedule normalises windows and rejects incomplete ones', () => {
  assert.deepEqual(validateSchedule(1, { weekdays: [{ start: '07:00', end: '08:30' }, { start: '', end: '' }], weekend: [] }), { weekdays: [{ startSec: 25200, endSec: 30600, start: '07:00', end: '08:30' }], weekend: [] });
  assert.throws(() => validateSchedule(1, { weekdays: [{ start: '07:00', end: '' }] }), /terviklik/);
  assert.throws(() => validateSchedule(1, { weekdays: [{ start: '07:00', end: '07:00' }] }), /sama aeg/);
  assert.throws(() => validateSchedule(0, { week: Array.from({ length: 6 }, () => ({ start: '07:00', end: '08:00' })) }), /kuni 5/);
  assert.throws(() => validateSchedule(0, { week: [{ start: '24:00', end: '01:00' }] }), /HH:MM/);
  assert.deepEqual(validateSchedule(0, { week: [{ start: '00:00', end: '06:00' }] }).week, [{ startSec: 0, endSec: 21600, start: '00:00', end: '06:00' }]);
  assert.deepEqual(validateSchedule(0, { week: [{ start: '00:00', end: '00:00' }] }).week, []);
});

test('planCirculation writes only changed values and includes the program', () => {
  const state = params();
  state[CIRC.five2] = 25200; state[CIRC.five2 + 1] = 30600;
  const same = planCirculation(state, { program: 1, onMinutes: 5, offMinutes: 10, schedule: { weekdays: [{ start: '07:00', end: '08:30' }], weekend: [] } });
  assert.equal(same.writes.length, 0);
  const next = planCirculation(state, { program: 1, onMinutes: 6, offMinutes: 10, schedule: { weekdays: [{ start: '07:00', end: '08:30' }], weekend: [{ start: '09:00', end: '09:30' }] } });
  assert.deepEqual(next.writes.map(item => item.index), [CIRC.on, CIRC.five2 + 10, CIRC.five2 + 11]);
  const program = planCirculation(state, { program: 2, onMinutes: 5, offMinutes: 10, schedule: { days: [{ day: 1, windows: [{ start: '08:00', end: '09:00' }] }] } });
  assert.ok(program.writes.some(item => item.index === CIRC.program && item.value === 2));
  assert.ok(program.writes.some(item => item.index === CIRC.days + 2 && item.value === 28800));
});

test('writeCirculationSettings writes program, schedule and cycles', async () => {
  const state = params();
  state[CIRC.five2] = 25200; state[CIRC.five2 + 1] = 30600;
  const writes = [];
  const read = async () => state;
  const write = async ({ index, value }) => { writes.push({ index, value }); state[index] = value; return value; };
  const result = await writeCirculationSettings({
    host: 'test',
    input: { program: 1, onMinutes: 6, offMinutes: 10, schedule: { weekdays: [{ start: '07:00', end: '08:30' }], weekend: [{ start: '09:00', end: '09:30' }] } },
    read, write
  });
  assert.equal(result.changed, true);
  assert.deepEqual(writes.map(item => item.index), [CIRC.on, CIRC.five2 + 10, CIRC.five2 + 11]);
  assert.equal(result.after.onMinutes, 6);
  assert.equal(result.after.schedule.weekend[0].start, '09:00');
});

test('writeCirculationSettings clears removed windows', async () => {
  const state = params();
  state[CIRC.five2] = 25200; state[CIRC.five2 + 1] = 30600;
  const writes = [];
  const read = async () => state;
  const write = async ({ index, value }) => { writes.push({ index, value }); state[index] = value; return value; };
  await writeCirculationSettings({ host: 'test', input: { program: 1, onMinutes: 5, offMinutes: 10, schedule: { weekdays: [], weekend: [] } }, read, write });
  assert.deepEqual(writes, [{ index: CIRC.five2, value: 0 }, { index: CIRC.five2 + 1, value: 0 }]);
});

test('writeCirculationSettings restores written values when a later write fails', async () => {
  const state = params();
  const writes = [];
  const read = async () => state;
  let fail = false;
  const write = async ({ index, value }) => {
    writes.push({ index, value });
    if (fail && index === CIRC.off) throw new Error('test failure');
    state[index] = value;
    return value;
  };
  fail = true;
  await assert.rejects(writeCirculationSettings({ host: 'test', input: { program: 1, onMinutes: 6, offMinutes: 0, schedule: { weekdays: [], weekend: [] } }, read, write }), /test failure/);
  fail = false;
  assert.equal(state[CIRC.on], 5);
  assert.equal(state[CIRC.off], 10);
});
