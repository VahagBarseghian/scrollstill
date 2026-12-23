import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allowance, frameAt, order } from '../src/scrollstill.js';

test('every image is asked for once, the ends first, then the widest gap', () => {
  for (const n of [2, 3, 9, 64, 121]) { const o = order(n); assert.equal(o.length, n); assert.equal(new Set(o).size, n); assert.deepEqual(o.slice(0, 2), [0, n - 1]); }
  assert.equal(order(65)[2], 32);
  const half = [...order(64).slice(0, 34)].sort((a, b) => a - b); // with half of the images, no gap is wider than three
  for (let i = 1; i < half.length; i++) assert.ok(half[i] - half[i - 1] <= 3, `${half[i - 1]} to ${half[i]}`);
});
test('the ends hold, and the middle is the middle', () => {
  assert.equal(frameAt(0, 64), 0); assert.equal(frameAt(0.05, 64), 0); assert.equal(frameAt(0.95, 64), 63); assert.equal(frameAt(1, 64), 63); assert.equal(frameAt(0.5, 65), 32);
  assert.equal(frameAt(-1, 64), 0); assert.equal(frameAt(2, 64), 63);
});
test('memory has a ceiling', () => { assert.equal(allowance(96, 1280, 800, 64), 24); assert.equal(allowance(96, 3840, 2400, 64), 5); assert.equal(allowance(96, 720, 450, 20), 20); });
