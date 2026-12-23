/*
 * Scrollstill 1.0.0. MIT. A film that the page plays as it scrolls, from images prepared in advance.
 * Without this script the page still shows the first and the last image; scrollstill.css sees to that.
 */

const less = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
/** Has the visitor asked for less motion, or for fewer bytes? */
const calm = () => Boolean(less?.matches || globalThis.navigator?.connection?.saveData);

/** The order in which frames arrive: the two ends, then the middle, then the middles of what is left. */
export function order(count) {
  const out = [], seen = new Set(), add = (i) => { if (!seen.has(i)) { seen.add(i); out.push(i); } };
  add(0); add(count - 1);
  for (let step = count - 1; step > 0.5; step /= 2) for (let i = step / 2; i < count - 1; i += step) add(Math.round(i));
  for (let i = 0; i < count; i++) add(i);
  return out;
}

/** The frame to show, for a progress from 0 to 1. The first and last images hold for a moment at each end. */
export function frameAt(progress, count, hold = 0.06) {
  const p = Math.min(1, Math.max(0, (progress - hold) / (1 - 2 * hold)));
  return Math.round(p * (count - 1));
}

/** How many decoded frames may stay in memory. Never fewer than five, never more than there are. */
export const allowance = (megabytes, width, height, count) => Math.min(count, Math.max(5, Math.floor((megabytes * 1048576) / (width * height * 4))));

/** Starts one sequence. Returns { progress, frame, decoded, stop() }, or null when the stills stay: less motion, fewer bytes, or markup that lacks something. */
export function scrollstill(section, options = {}) {
  const d = section.dataset, stage = section.querySelector('.scrollstill-stage'), [first, last] = stage?.querySelectorAll('img') ?? [];
  const o = {
    frames: d.scrollstill, small: d.small, count: +d.count, hold: +(d.hold ?? 0.06),
    glide: +(d.glide ?? 90),        // milliseconds that the picture takes to catch up with the finger
    memory: +(d.memory ?? 96),      // megabytes of decoded frames
    parallel: 4, ...options,
  };
  if (!first || !last || !o.frames || !(o.count > 1)) { console.warn('Scrollstill needs a stage with two images, the address of the frames, and their count.', section); return null; }

  if (calm()) return null;

  const canvas = document.createElement('canvas'), pen = canvas.getContext('2d', { alpha: false });
  const words = [...section.querySelectorAll('.scrollstill-words > *')].map((e) => { const s = getComputedStyle(e); return { e, from: +(s.getPropertyValue('--from') || 0), to: +(s.getPropertyValue('--to') || 1) }; }), queue = order(o.count);
  const files = new Array(o.count), open = new Map(), decoding = new Set(), out = new AbortController();
  let shown = -1, want = 0, now = 0, then = 0, running = false, near = false, busy = 0, failed = 0, keep = 5, progress = 0;

  const pattern = o.small && innerWidth * Math.min(devicePixelRatio, 2) <= 1000 ? o.small : o.frames;
  const address = (i) => pattern.replace(/#+/, (m) => String(i + 1).padStart(m.length, '0'));

  /* Compressed files stay, because they are small. Decoded frames do not, because each is several megabytes. */
  const fetchNext = async () => {
    if (!near || busy >= o.parallel || !queue.length) return;
    const i = queue.shift(); busy++;
    try {
      const r = await fetch(address(i), { signal: out.signal });
      if (!r.ok) throw new Error(r.status);
      files[i] = await r.blob();
      if (Math.abs(i - want) <= keep / 2 || shown < 0) decode(i);
    } catch { if (!out.signal.aborted && ++failed >= Math.min(4, o.count)) stop(); } finally { busy--; fetchNext(); }
  };
  const decode = async (i) => {
    if (!files[i] || open.has(i) || decoding.has(i) || decoding.size > 2) return;
    decoding.add(i);
    try {
      const picture = await createImageBitmap(files[i]);
      if (out.signal.aborted) return picture.close();
      open.set(i, picture);
      keep = allowance(o.memory, picture.width, picture.height, o.count);
      while (open.size > keep) { // the frame farthest from the finger leaves first
        let far = i; for (const k of open.keys()) if (Math.abs(k - want) > Math.abs(far - want)) far = k;
        open.get(far).close(); open.delete(far); if (far === i) break;
      }
      wake();
    } catch { files[i] = undefined; } finally { decoding.delete(i); ahead(); }
  };
  const ahead = () => { // what comes next, on both sides, nearest first
    for (let k = 0; k <= keep / 2 - 1; k++) for (const i of k ? [want + k, want - k] : [want]) if (files[i] && !open.has(i)) { if (decoding.size > 2) return; decode(i); }
  };
  const closest = (i) => { for (let k = 0; k < o.count; k++) { if (open.has(i - k)) return i - k; if (open.has(i + k)) return i + k; } return -1; };

  const draw = (i) => {
    const picture = open.get(i); if (!picture) return;
    if (canvas.width !== picture.width || canvas.height !== picture.height) { canvas.width = picture.width; canvas.height = picture.height; }
    pen.drawImage(picture, 0, 0); shown = i;
    if (!canvas.isConnected) { first.after(canvas); stage.dataset.playing = ''; }
  };

  const top = () => parseFloat(getComputedStyle(stage).top) || 0;
  const measure = () => {
    const r = section.getBoundingClientRect(), way = r.height - stage.offsetHeight;
    progress = way > 0 ? Math.min(1, Math.max(0, (top() - r.top) / way)) : 0;
  };
  const turn = (t) => {
    if (out.signal.aborted) return;
    measure();
    const gone = Math.min(100, t - (then || t - 16)); then = t;
    now += (progress - now) * (o.glide ? 1 - Math.exp(-gone / o.glide) : 1);
    if (Math.abs(progress - now) < 0.0004) now = progress;
    want = frameAt(now, o.count, o.hold);
    ahead();
    const best = closest(want);
    if (best >= 0 && best !== shown) draw(best);
    stage.dataset.end = shown === want && want === 0 ? 'first' : shown === want && want === o.count - 1 ? 'last' : '';
    section.style.setProperty('--scrollstill-progress', now.toFixed(4));
    for (const w of words) w.e.toggleAttribute('data-on', now >= w.from && now <= w.to);
    section.dispatchEvent(new CustomEvent('scrollstill', { detail: { progress: now, frame: want, decoded: open.size, most: keep } }));
    if (now !== progress || (shown !== want && decoding.size)) requestAnimationFrame(turn); else { running = false; then = 0; }
  };
  const wake = () => { if (!running && near) { running = true; requestAnimationFrame(turn); } };

  /* Keys. The page scrolls as it always does; with the picture in focus, left and right go one frame at a time. */
  const go = (p) => { const way = section.offsetHeight - stage.offsetHeight; scrollTo({ top: section.getBoundingClientRect().top + scrollY - top() + p * way, behavior: 'instant' }); };
  const place = (i) => (i <= 0 ? 0 : i >= o.count - 1 ? 1 : o.hold + (i / (o.count - 1)) * (1 - 2 * o.hold));
  const key = (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    measure(); // keys may come faster than the screen is drawn
    const from = frameAt(progress, o.count, o.hold), to = { ArrowRight: from + 1, ArrowLeft: from - 1, Home: 0, End: o.count - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault(); go(place(to));
  };

  const eye = new IntersectionObserver(([e]) => { near = e.isIntersecting; if (near) { for (let k = 0; k < o.parallel; k++) fetchNext(); wake(); } }, { rootMargin: '150% 0px' });
  const handle = { get progress() { return now; }, get frame() { return want; }, get decoded() { return open.size; }, stop };
  function stop() { // back to the two stills, and nothing left in memory
    out.abort(); eye.disconnect(); canvas.remove();
    for (const p of open.values()) p.close(); open.clear(); files.length = 0;
    for (const k of ['playing', 'end']) delete stage.dataset[k];
    for (const k of ['tabindex', 'role', 'aria-label', 'aria-keyshortcuts']) stage.removeAttribute(k);
    for (const w of words) w.e.removeAttribute('data-on');
    delete section.dataset.ready; section.style.removeProperty('--scrollstill-progress'); live.delete(section);
  }

  canvas.setAttribute('aria-hidden', 'true');
  for (const [k, v] of [['tabindex', '0'], ['role', 'group'], ['aria-label', d.label ?? first.alt], ['aria-keyshortcuts', 'ArrowLeft ArrowRight Home End']]) stage.setAttribute(k, v);
  section.dataset.ready = '';
  for (const [on, what, f] of [[window, 'scroll', wake], [window, 'resize', wake], [stage, 'keydown', key]]) on.addEventListener(what, f, { signal: out.signal, passive: what !== 'keydown' });
  less?.addEventListener('change', () => less.matches && stop(), { signal: out.signal });
  eye.observe(section);
  live.set(section, handle);
  return handle;
}

const live = new Map();
/** Starts every sequence of the page, or gives the stills back to someone who asks for less motion or fewer bytes. */
export function start(root = document) {
  for (const s of root.querySelectorAll('[data-scrollstill]')) {
    if (calm()) live.get(s)?.stop(); else if (!live.has(s)) scrollstill(s);
  }
}
if (typeof document !== 'undefined' && !new URL(import.meta.url).searchParams.has('manual')) { start(); less.addEventListener('change', () => start()); }
