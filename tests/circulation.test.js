import test from 'node:test';
import assert from 'node:assert/strict';
import { CIRC, parseCirculation, validateCycles, writeCirculation } from '../server/circulation.js';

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
