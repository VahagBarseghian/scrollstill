import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { changes, fit, howMany, megabytes, pick, prepare, seconds, those } from '../src/prepare.js';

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
test('weights are read as people write them', () => { assert.equal(megabytes('2.5MB'), 2621440); assert.equal(megabytes('900 kB'), 921600); for (const t of ['heavy', '1.2.3', '0', '', '1,5MB']) assert.throws(() => megabytes(t), /not a weight/, t); });
test('times are read as people write them', () => { assert.equal(seconds('0:02.5'), 2.5); assert.equal(seconds('1:00:03'), 3603); assert.equal(seconds('8s'), 8); assert.equal(seconds(0.5), 0.5); for (const t of ['', 'abc', '-1', '1:2:3:4']) assert.throws(() => seconds(t), /not a time/, t); });
test('no choice of images nests deeper than ffmpeg allows', () => {
  let deep = 0, d = 0; for (const c of those(Array.from({ length: 1000 }, (_, i) => i))) { if (c === '(') deep = Math.max(deep, ++d); if (c === ')') d--; } // it stops at a hundred
  assert.ok(deep < 16, String(deep)); assert.equal(those([3]), 'eq(n,3)'); assert.equal(those([1, 2, 3]), '(eq(n,1)+(eq(n,2)+eq(n,3)))');
});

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

/* The films that people really have. Each is made here, small, in a folder with a space and an accent. */
const make = (...a) => { const r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...a], { encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); };
const inside = (work) => () => {
  const home = mkdtempSync(join(tmpdir(), 'scrollstill été ')), film = join(home, 'mon film.mp4');
  try { make('-f', 'lavfi', '-i', 'testsrc2=s=320x180:d=6:r=25', '-pix_fmt', 'yuv420p', film); work({ home, film, small: { width: 160, small: 0, format: 'jpg', quality: 60 } }); } finally { rmSync(home, { recursive: true, force: true }); }
};
const run = (...a) => spawnSync(process.execPath, [fileURLToPath(new URL('../bin/scrollstill.js', import.meta.url)), ...a], { encoding: 'utf8' });

test('more than a hundred images', { skip }, inside(({ home, film, small }) => {
  const r = prepare(film, { ...small, out: join(home, 'f'), frames: 130 });
  assert.equal(r.count, 130); assert.equal(readdirSync(join(home, 'f', '160')).length, 130);
}));
test('a film held upright, or with stretched pixels, keeps the shape it has on a screen', { skip }, inside(({ home, film, small }) => {
  const upright = join(home, 'upright.mp4'), wide = join(home, 'wide.mp4');
  make('-display_rotation', '90', '-i', film, '-c', 'copy', upright); make('-i', film, '-t', '1', '-vf', 'setsar=4/3', wide);
  const a = prepare(upright, { ...small, out: join(home, 'a'), frames: 3 }); assert.deepEqual([a.width, a.height], [160, 284]); assert.match(a.html, /ratio: 0\.5634/); assert.match(a.html, /first\.jpg" width="180" height="320"/);
  const b = prepare(wide, { ...small, out: join(home, 'b'), frames: 3 }); assert.ok(b.ratio > 2.3 && b.ratio < 2.4, String(b.ratio));
}));
test('images from a renderer, whatever stands before the number and wherever it begins', { skip }, inside(({ home, film, small }) => {
  mkdirSync(join(home, 'shots')); make('-i', film, '-frames:v', '12', '-start_number', '40', join(home, 'shots', 'house_%04d.png'));
  assert.equal(prepare(join(home, 'shots', 'house_%04d.png'), { ...small, out: join(home, 'f') }).total, 12);
  assert.throws(() => prepare(join(home, 'shots', 'other_%04d.png'), { out: join(home, 'g') }), /no film/);
}));
test('a film with a per cent sign in its name is a film', { skip }, inside(({ home, film, small }) => {
  make('-i', film, '-t', '1', '-c', 'copy', join(home, '100%done.mp4')); assert.equal(prepare(join(home, '100%done.mp4'), { ...small, out: join(home, 'f'), frames: 2 }).count, 2);
}));
test('a folder that holds the pictures of someone else is left alone; our own is replaced', { skip }, inside(({ home, film, small }) => {
  const out = join(home, 'f'), theirs = join(out, '160', '001.jpg');
  mkdirSync(join(out, '160'), { recursive: true }); writeFileSync(theirs, 'a photograph');
  assert.throws(() => prepare(film, { ...small, out }), /did not write/); assert.equal(readFileSync(theirs, 'utf8'), 'a photograph');
  prepare(film, { ...small, out: join(home, 'g'), frames: 9 }); prepare(film, { ...small, out: join(home, 'g'), frames: 4 }); assert.equal(readdirSync(join(home, 'g', '160')).length, 4);
}));
test('the markup holds whatever the folder is called', { skip }, inside(({ home, film, small }) => {
  const { html } = prepare(film, { ...small, out: join(home, 'Été 50% & #1'), frames: 2 });
  assert.match(html, /data-scrollstill="Été%2050%25%20&amp;%20%231\/160\/###\.jpg"/); assert.match(html, /href="#after-ete-50-1"[\s\S]*id="after-ete-50-1"/);
  assert.match(prepare(film, { ...small, out: join(home, 'g'), base: '/img/house/', frames: 2 }).html, /src="\/img\/house\/first\.jpg"/);
}));
test('the command explains itself when something is wrong, before it touches anything', { skip }, inside(({ home, film }) => {
  assert.equal(run('--help').status, 0);
  const out = join(home, 'f');
  for (const [a, m] of [[['no-such-film.mp4'], /no film/], [['a.mp4', 'b.mp4'], /one film/], [['--nonsense'], /nonsense/], [[film, '--frames', '10.5'], /--frames takes a whole number/], [[film, '--frames', '1'], /2 or more/], [[film, '--quality', 'high'], /--quality/], [[film, '--width', '0'], /--width/],
    [[film, '--small=-4'], /--small/], [[film, '--budget', '1.2.3'], /not a weight/], [[film, '--format', 'gif'], /the format is/], [[film, '--background', '#FFF'], /a colour such as/], [[film, '--first', '90'], /fewer than two/], [[film, '--ffmpeg', 'nowhere'], /ffmpeg was not found/]]) {
    const r = run(...a, '--out', out); assert.equal(r.status, 2, a.join(' ')); assert.match(r.stderr, /^scrollstill: /); assert.match(r.stderr, m);
  }
  assert.equal(existsSync(out), false); writeFileSync(out, ''); assert.match(run(film, '--out', out).stderr, /is a file/);
}));
