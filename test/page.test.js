/* The demonstration page in a real browser. Skipped when none is installed. */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { find, open } from './browser.js';

const skip = !find() && 'no browser is installed';
let browser;
before(async () => { if (!skip) browser = await open(); });
after(() => browser?.close());

const LISTEN = `window.now = {}; house.addEventListener('scrollstill', (e) => { now = e.detail; window.most = Math.max(now.decoded, window.most ?? 0); }); true`;
const to = (p) => `scrollTo({ top: house.offsetTop + ${p} * (house.offsetHeight - house.firstElementChild.offsetHeight), behavior: 'instant' }); true`;
const STAGE = `document.querySelector('.scrollstill-stage')`;

test('the film follows the scroll, both ways, and memory stays under its ceiling', { skip, timeout: 60000 }, async () => {
  const p = await browser.page('/demo/');
  await p.until(`document.querySelector('.scrollstill canvas')`); await p.run(LISTEN);
  await p.run(to(0.5)); await p.until('now.frame === 32 || now.frame === 31');
  await p.run(to(1)); await p.until(`now.frame === 63 && ${STAGE}.dataset.end === 'last'`);
  await p.run(to(0.25)); await p.until('now.frame > 10 && now.frame < 18');
  await p.run(to(0)); await p.until(`now.frame === 0 && ${STAGE}.dataset.end === 'first'`);
  for (let i = 0; i <= 20; i++) { await p.run(to(i / 20)); await new Promise((r) => setTimeout(r, 60)); }
  await p.until('now.frame === 63'); assert.ok((await p.run('window.most')) <= 24);
  assert.equal(await p.run(`document.querySelector('.scrollstill noscript').getClientRects().length`), 0, 'the markup kept for no script stays out of sight');
  await p.close();
});
test('left and right go one image at a time, Home and End go to the ends', { skip, timeout: 60000 }, async () => {
  const p = await browser.page('/demo/');
  await p.until(`document.querySelector('.scrollstill canvas')`); await p.run(LISTEN); await p.run(to(0.5)); await p.until('Math.abs(now.progress - 0.5) < 0.001');
  const from = await p.run(`${STAGE}.focus({ preventScroll: true }); now.frame`);
  await p.press('ArrowRight'); await p.until(`now.frame === ${from + 1}`); await p.press('ArrowLeft'); await p.press('ArrowLeft'); await p.until(`now.frame === ${from - 1}`);
  await p.press('End'); await p.until('now.frame === 63'); await p.press('Home'); await p.until('now.frame === 0');
  await p.close();
});
test('less motion: two stills, no canvas, no long scroll, even when it is asked for midway', { skip, timeout: 60000 }, async () => {
  const p = await browser.page('/demo/', { reduce: true });
  await p.until(`document.readyState === 'complete'`); await new Promise((r) => setTimeout(r, 300));
  const still = `!document.querySelector('.scrollstill canvas') && !('ready' in house.dataset) && house.offsetHeight < innerHeight * 3 && [...house.querySelectorAll('img')].every((i) => i.checkVisibility({ opacityProperty: true }) && getComputedStyle(i).opacity === '1')`;
  assert.ok(await p.run(still));
  await p.media(false); await p.until(`'ready' in house.dataset`); await p.media(true); await p.until(still);
  await p.close();
});
test('a sequence that you start yourself keeps the same promises: less motion, and missing images', { skip, timeout: 60000 }, async () => {
  const p = await browser.page('/examples/hour/', { reduce: true });
  await p.until(`document.readyState === 'complete' && !document.getElementById('hour')`);
  const call = (more = '{}') => `import('/src/scrollstill.js?manual').then((m) => { window.film = m.scrollstill(document.getElementById('house'), ${more}); return film === null; })`;
  const house = `document.getElementById('house')`;
  assert.equal(await p.run(call()), true); assert.equal(await p.run(`'ready' in ${house}.dataset`), false);
  await p.media(false); assert.equal(await p.run(call()), false); await p.until(`document.querySelector('.scrollstill canvas')`);
  await p.media(true); await p.until(`!('ready' in ${house}.dataset) && !document.querySelector('.scrollstill canvas')`);
  await p.media(false); assert.equal(await p.run(call(`{ frames: '/nowhere/###.webp', small: '/nowhere/###.webp' }`)), false); await p.until(`!('ready' in ${house}.dataset)`);
  await p.close();
});
test('on a phone, nothing sticks out, with the film and without it', { skip, timeout: 60000 }, async () => {
  for (const reduce of [false, true]) {
    const p = await browser.page('/demo/', { width: 390, height: 844, reduce });
    await p.until(reduce ? `document.readyState === 'complete'` : `document.querySelector('.scrollstill canvas')`); await new Promise((r) => setTimeout(r, 300));
    assert.equal(await p.run('document.documentElement.scrollWidth - document.documentElement.clientWidth'), 0); await p.close();
  }
});
test('no script: the scroll turns the sheet', { skip, timeout: 60000 }, async () => {
  const p = await browser.page('/demo/', { script: false });
  const at = `(() => { const s = document.querySelector('.scrollstill-sheet img'); if (!s?.complete || !s.naturalWidth) return null; const a = s.getBoundingClientRect(), b = s.parentElement.getBoundingClientRect(); return Math.round((b.top - a.top) / (a.height / 12)) + 1; })()`;
  assert.equal(await p.until(at), 1);
  await p.run(to(0.5)); await p.until(`[6, 7].includes(${at})`); await p.run(to(1)); await p.until(`${at} === 12`); await p.run(to(0)); await p.until(`${at} === 1`);
  await p.close();
});
