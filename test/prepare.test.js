import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { changes, fit, howMany, megabytes, pick, prepare } from '../src/prepare.js';

test('images are taken evenly, with both ends', () => {
  assert.deepEqual(pick(10, 4), [0, 3, 6, 9]); assert.deepEqual(pick(3, 3), [0, 1, 2]); assert.equal(pick(251, 60).at(-1), 250);
});
test('the change between images is a percentage', () => {
  const grey = new Uint8Array(12).fill(0); grey.fill(255, 4, 8);
  assert.deepEqual(changes(grey, 4), [100, 100]);
});
test('a calm film needs few images, a lively one needs more', () => {
  assert.equal(howMany(new Array(249).fill(0.05)), 24);
  const lively = howMany(new Array(249).fill(0.4)); assert.ok(lively > 60 && lively < 100, String(lively));
  assert.equal(howMany(new Array(249).fill(5)), 120); assert.equal(howMany(new Array(9).fill(5)), 10);
});
test('the quality is the best that fits', () => {
  const q = fit(500, (v) => v * 10); assert.ok(q <= 50 && q >= 46, String(q));
  assert.equal(fit(1e9, (v) => v), 86); assert.equal(fit(1, (v) => v * 10), 35);
});
test('weights are read as people write them', () => { assert.equal(megabytes('2.5MB'), 2621440); assert.equal(megabytes('900 kB'), 921600); assert.throws(() => megabytes('heavy')); });

const skip = spawnSync('ffmpeg', ['-version']).status !== 0 && 'ffmpeg is not installed';
test('a film becomes images within the budget', { skip }, () => {
  const out = mkdtempSync(join(tmpdir(), 'scrollstill-test-')), film = join(out, 'film.mp4');
  try {
    assert.equal(spawnSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=480x300:d=3:r=25', '-pix_fmt', 'yuv420p', film]).status, 0);
    const r = prepare(film, { out: join(out, 'f'), first: 0.5, last: '0:02.5', frames: 12, width: 480, small: 240, budget: '200kB', format: 'jpg', base: '/f' });
    assert.equal(r.count, 12); assert.equal(readdirSync(join(out, 'f', '480')).length, 12); assert.equal(readdirSync(join(out, 'f', '240')).length, 12);
    assert.ok(r.weight < 215000, String(r.weight)); assert.equal(r.total, 50);
    for (const f of ['first.jpg', 'last.jpg', 'sheet.jpg', 'snippet.html']) assert.ok(existsSync(join(out, 'f', f)), f);
    assert.match(readFileSync(join(out, 'f', 'snippet.html'), 'utf8'), /data-scrollstill="\/f\/480\/###\.jpg" data-small="\/f\/240\/###\.jpg" data-count="12"/);
  } finally { rmSync(out, { recursive: true, force: true }); }
});
test('the command explains itself when something is wrong', () => {
  const run = (...a) => spawnSync(process.execPath, [fileURLToPath(new URL('../bin/scrollstill.js', import.meta.url)), ...a], { encoding: 'utf8' });
  assert.equal(run('--help').status, 0);
  for (const a of [['no-such-film.mp4'], ['a.mp4', 'b.mp4'], ['--nonsense']]) { const r = run(...a); assert.equal(r.status, 2); assert.match(r.stderr, /^scrollstill: /); }
});
