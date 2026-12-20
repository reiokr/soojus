import test from 'node:test';
import assert from 'node:assert/strict';
import { DHW_ADVANCED_IDS, DHW_HIDDEN_IDS, DHW_PRIMARY_IDS, dhwDescriptionKey, isDhwPrimary, isHiddenDhwSetting, splitDhwSettings } from '../src/dhw-settings.js';

const point = (parameterId, writable = true) => ({ parameterId, writable });

test('DHW settings split into primary controls and advanced features in stable order', () => {
  const writable = [
    point('5105'), point('6146'), point('25000'), point('40009'), point('5004'),
    point('6147'), point('40007'), point('25001'), point('6', false), point('99999')
  ];
  const { primary, advanced } = splitDhwSettings(writable);
  assert.deepEqual(primary.map(p => p.parameterId), DHW_PRIMARY_IDS);
  assert.deepEqual(advanced.map(p => p.parameterId), [...DHW_ADVANCED_IDS, '99999']);
  assert.deepEqual(primary.concat(advanced).filter(isHiddenDhwSetting), []);
  assert.deepEqual(DHW_HIDDEN_IDS, ['40007', '40009']);
});

test('DHW settings expose no duplicates and tolerate missing points', () => {
  const { primary, advanced } = splitDhwSettings([point('5105')]);
  assert.deepEqual(primary.map(p => p.parameterId), ['5105']);
  assert.deepEqual(advanced, []);
  assert.deepEqual(splitDhwSettings([]), { primary: [], advanced: [] });
  assert.equal(isDhwPrimary(point('5004')), true);
  assert.equal(isDhwPrimary(point('25000')), false);
  assert.equal(isHiddenDhwSetting(point('40009')), true);
  assert.equal(isHiddenDhwSetting(point('25001')), false);
});

test('DHW setting descriptions cover the organised controls', () => {
  assert.equal(dhwDescriptionKey(point('5004')), 'dhwSettings.modeHint');
  assert.equal(dhwDescriptionKey(point('5105')), 'dhwSettings.setpointHint');
  assert.equal(dhwDescriptionKey(point('25000')), 'dhwSettings.quickChargeHint');
  assert.equal(dhwDescriptionKey(point('25001')), 'dhwSettings.boostHint');
  assert.equal(dhwDescriptionKey(point('6146')), 'dhwSettings.boostTargetHint');
  assert.equal(dhwDescriptionKey(point('6147')), 'dhwSettings.boostDurationHint');
  assert.equal(dhwDescriptionKey(point('99999')), null);
  assert.equal(dhwDescriptionKey(null), null);
});
