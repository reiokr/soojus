import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeOrder, moveToTarget, reorder } from '../src/card-order.js';

test('mergeOrder keeps the saved order and appends new ids', () => {
  assert.deepEqual(mergeOrder(['a', 'b', 'c', 'd'], ['d', 'b', 'x']), ['d', 'b', 'a', 'c']);
});

test('mergeOrder appends a new card after the saved ones', () => {
  assert.deepEqual(mergeOrder(['a', 'b', 'new', 'c'], ['a', 'b', 'c']), ['a', 'b', 'c', 'new']);
  assert.deepEqual(mergeOrder(['first', 'a', 'b', 'c'], ['a', 'b', 'c']), ['a', 'b', 'c', 'first']);
});

test('mergeOrder handles an empty or invalid saved order', () => {
  assert.deepEqual(mergeOrder(['a', 'b'], []), ['a', 'b']);
  assert.deepEqual(mergeOrder(['a', 'b'], null), ['a', 'b']);
  assert.deepEqual(mergeOrder(['a', 'b'], 'a'), ['a', 'b']);
});

test('reorder moves an item up or down', () => {
  assert.deepEqual(reorder(['a', 'b', 'c', 'd'], 0, 2), ['b', 'c', 'a', 'd']);
  assert.deepEqual(reorder(['a', 'b', 'c', 'd'], 3, 1), ['a', 'd', 'b', 'c']);
  assert.deepEqual(reorder(['a', 'b'], 0, 1), ['b', 'a']);
  assert.deepEqual(reorder(['a', 'b'], 0, 0), ['a', 'b']);
  assert.deepEqual(reorder(['a', 'b'], -1, 1), ['a', 'b']);
});

test('moveToTarget uses the index among the other cards', () => {
  assert.deepEqual(moveToTarget(['a', 'b', 'c', 'd'], 'a', 0), ['a', 'b', 'c', 'd']);
  assert.deepEqual(moveToTarget(['a', 'b', 'c', 'd'], 'a', 2), ['b', 'c', 'a', 'd']);
  assert.deepEqual(moveToTarget(['a', 'b', 'c', 'd'], 'a', 3), ['b', 'c', 'd', 'a']);
  assert.deepEqual(moveToTarget(['a', 'b', 'c', 'd'], 'd', 0), ['d', 'a', 'b', 'c']);
  assert.deepEqual(moveToTarget(['a', 'b'], 'a', 99), ['b', 'a']);
  assert.deepEqual(moveToTarget(['a', 'b'], 'x', 0), ['a', 'b']);
});
