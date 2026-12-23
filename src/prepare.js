/* Prepares the images of a sequence from a film, with the ffmpeg that is already on the computer. */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const FORMATS = {
  webp: { encoder: 'libwebp', still: ['-quality', '90'], args: (q) => ['-c:v', 'libwebp', '-quality', String(q), '-compression_level', '5'] },
  avif: { encoder: 'libaom-av1', still: ['-crf', '18'], args: (q) => ['-c:v', 'libaom-av1', '-still-picture', '1', '-cpu-used', '6', '-crf', String(Math.round(63 - q * 0.53))] },
  jpg: { encoder: 'mjpeg', still: ['-q:v', '2'], args: (q) => ['-c:v', 'mjpeg', '-q:v', String(Math.max(2, Math.round(31 - q * 0.31)))] },
};
export const SMALL = [64, 40]; // the size at which two images are compared

/** How much the picture changes from one image to the next, in percent of the way from black to white. */
export function changes(grey, size = SMALL[0] * SMALL[1]) {
  const out = [];
  for (let i = size; i + size <= grey.length; i += size) { let d = 0; for (let k = 0; k < size; k++) d += Math.abs(grey[i + k] - grey[i + k - size]); out.push((d / size / 255) * 100); }
  return out;
}
/**
 * How many images the film needs. The largest step between two of them stays under `step` percent,
 * so the eye joins them. Never fewer than `least`, never more than `most`, nor more than the film has.
 */
export function howMany(change, { step = 1.5, least = 24, most = 120 } = {}) {
  const total = change.length + 1;
  for (let n = Math.min(least, total); n < Math.min(most, total); n++) {
    const at = pick(total, n); let worst = 0;
    for (let i = 1; i < n; i++) { let s = 0; for (let k = at[i - 1]; k < at[i]; k++) s += change[k]; worst = Math.max(worst, s); }
    if (worst <= step) return n;
  }
  return Math.min(most, total);
}
/** Which images of the film: evenly in time, the two ends always among them. */
export const pick = (total, n) => (n < 2 ? [0] : Array.from({ length: n }, (_, i) => Math.round((i * (total - 1)) / (n - 1))));
/** The best quality that fits, by halves. `weigh` gives the bytes for a quality. */
export function fit(budget, weigh, low = 35, high = 86) {
  if (weigh(high) <= budget) return high;
  let best = low;
  for (let a = low, b = high; b - a > 3;) { const q = (a + b) >> 1; if (weigh(q) <= budget) { best = q; a = q; } else b = q; }
  return best;
}

const seconds = (t) => { if (t === undefined) return undefined; const v = String(t).replace(/s$/, '').split(':').reduce((n, p) => n * 60 + Number(p), 0); if (!Number.isFinite(v)) throw new Error(`"${t}" is not a time; write 2.5 or 0:02.5`); return v; };
export const megabytes = (t) => { const m = String(t).trim().match(/^([\d.]+)\s*(kb|mb)?$/i); if (!m) throw new Error(`"${t}" is not a weight; write 2.5MB or 900kB`); return +m[1] * (/kb/i.test(m[2] ?? '') ? 1024 : 1048576); };

export function prepare(film, options = {}) {
  const o = { out: 'frames', format: 'webp', width: 1280, small: 720, budget: '2.5MB', ffmpeg: 'ffmpeg', sheet: 12, say: () => {}, ...options };
  const run = (args, more = {}) => {
    const r = spawnSync(o.ffmpeg, ['-hide_banner', '-nostdin', '-v', 'error', ...args], { maxBuffer: 1 << 30, ...more });
    if (r.error?.code === 'ENOENT') throw new Error('ffmpeg was not found. Install it from https://ffmpeg.org/, or give its path with --ffmpeg');
    if (r.status !== 0) throw new Error(`ffmpeg: ${String(r.stderr).trim().split('\n').at(-1) || r.error || 'it stopped'}`);
    return r;
  };
  if (!film || !existsSync(film.replace(/%0?\d*d.*$/, '') || '.')) throw new Error(`there is no film at ${film}`);
  const format = FORMATS[o.format]; if (!format) throw new Error(`the format is ${Object.keys(FORMATS).join(', ')}`);
  if (!run(['-encoders']).stdout.toString().includes(format.encoder)) throw new Error(`this ffmpeg cannot write ${o.format} (${format.encoder} is missing); try --format jpg`);
  const background = o.background?.replace(/^#?/, '0x'); if (background && !/^0x[\da-f]{6}$/i.test(background)) throw new Error('--background is a colour such as #FFF4E2');

  // The part of the film that counts: from the first image that you chose to the last.
  const from = seconds(o.first), to = seconds(o.last);
  const input = [...(/%0?\d*d/.test(film) ? ['-framerate', '25'] : []), '-i', film];
  const cut = [from !== undefined ? `gte(t,${from - 0.001})` : '', to !== undefined ? `lte(t,${to + 0.001})` : ''].filter(Boolean).join('*');
  const flat = (w) => `scale=${w}:-2:flags=lanczos+accurate_rnd+full_chroma_int` + (background ? `,format=rgba,split[v][c];[c]drawbox=c=${background}:t=fill:replace=1[p];[p][v]overlay=format=auto` : '');
  const chain = (w, keep) => [cut && `select='${cut}'`, keep && `select='${keep}'`, flat(w)].filter(Boolean).join(',');

  const probe = spawnSync(o.ffmpeg, ['-hide_banner', '-nostdin', ...input], { encoding: 'utf8' }).stderr.match(/Video:.*?\b(\d{2,5})x(\d{2,5})\b/);
  if (!probe) throw new Error(`${film} has no picture that ffmpeg can read`);
  const [sw, sh] = [+probe[1], +probe[2]], width = Math.min(o.width, sw) & ~1, small = o.small && o.small < width ? o.small & ~1 : 0, height = Math.round((width * sh) / sw / 2) * 2;
  if (o.width > sw) o.say(`The film is ${sw} px wide: the images will be too.`);

  const grey = run([...input, '-vf', [cut && `select='${cut}'`, `scale=${SMALL.join(':')}:flags=area,format=gray`].filter(Boolean).join(','), '-fps_mode', 'passthrough', '-f', 'rawvideo', '-']).stdout;
  const total = grey.length / (SMALL[0] * SMALL[1]), change = changes(grey);
  if (total < 2) throw new Error('fewer than two images between --first and --last');
  const count = Math.min(total, o.frames ? Number(o.frames) : howMany(change));
  if (!(count >= 2)) throw new Error('--frames takes a number, 2 or more');
  const at = pick(total, count), those = (l) => [...new Set(l)].map((n) => `eq(n,${n})`).join('+');
  o.say(count === total ? `${total} images in this part of the film, and all of them are needed.` : `${total} images in this part of the film; ${count} are enough.`);

  const temporary = mkdtempSync(join(tmpdir(), 'scrollstill-')), budget = megabytes(o.budget);
  const write = (list, w, q, folder) => {
    mkdirSync(folder, { recursive: true });
    run([...input, '-vf', chain(w, those(list)), '-fps_mode', 'passthrough', ...(o.format === 'avif' ? ['-f', 'image2'] : []), ...format.args(q), join(folder, `%03d.${o.format}`)]);
    return readdirSync(folder).filter((f) => f.endsWith('.' + o.format)).reduce((n, f) => n + statSync(join(folder, f)).size, 0);
  };
  try {
    // Quality is tried on eight images, spread over the film, before the rest is written.
    const trial = pick(count, Math.min(8, count)).map((i) => at[i]), memo = new Map();
    const weigh = (q) => { if (!memo.has(q)) memo.set(q, (write(trial, width, q, join(temporary, `q${q}`)) / trial.length) * count); return memo.get(q); };
    const quality = o.quality ? Number(o.quality) : fit(budget, weigh);
    for (const f of [`${width}`, small && `${small}`]) if (f && existsSync(join(o.out, f))) for (const k of readdirSync(join(o.out, f))) if (/^\d{3}\.(webp|avif|jpg)$/.test(k)) rmSync(join(o.out, f, k)); // our own images from a former run
    const weight = write(at, width, quality, join(o.out, `${width}`));
    const light = small ? write(at, small, quality, join(o.out, `${small}`)) : 0;
    if (weight > budget * 1.05) o.say(`Even at the lowest quality worth showing, the images weigh more than you asked. Take a smaller --width or fewer --frames.`);

    // The two ends are seen at rest, so they are written with care. The sheet is for a page without a script.
    const still = FORMATS[o.format === 'avif' ? 'webp' : o.format], kind = o.format === 'avif' ? 'webp' : o.format, large = Math.min(sw, Math.max(width, 1920)) & ~1;
    for (const [name, n] of [['first', at[0]], ['last', at.at(-1)]]) run([...input, '-vf', chain(large, `eq(n,${n})`), '-frames:v', '1', ...still.args(80), ...still.still, '-update', '1', '-y', join(o.out, `${name}.${kind}`)]);
    const sheet = Math.min(o.sheet, count), sw2 = Math.min(960, width) & ~1;
    run([...input, '-vf', `${chain(sw2, those(pick(count, sheet).map((i) => at[i])))},tile=1x${sheet}`, '-frames:v', '1', ...still.args(Math.min(70, quality)), '-update', '1', '-y', join(o.out, `sheet.${kind}`)]);

    const ratio = +(width / height).toFixed(4), result = { count, total, width, height, small, quality, format: o.format, weight, light, sheet, ratio, seconds: +(performance.now() / 1000).toFixed(1) };
    const base = (o.base ?? o.out).replace(/\\/g, '/').replace(/\/$/, ''), size = `width="${large}" height="${Math.round(large / ratio)}"`;
    const html = `<section class="scrollstill" data-scrollstill="${base}/${width}/###.${o.format}"${small ? ` data-small="${base}/${small}/###.${o.format}"` : ''} data-count="${count}" style="--scrollstill-ratio: ${ratio}">
  <div class="scrollstill-stage">
    <a class="scrollstill-skip" href="#after-pictures">Skip the pictures</a>
    <img src="${base}/first.${kind}" ${size} alt="SAY WHAT THE FIRST IMAGE SHOWS">
    <img src="${base}/last.${kind}" ${size} alt="SAY WHAT THE LAST IMAGE SHOWS" loading="lazy">
    <noscript><div class="scrollstill-sheet" style="--count: ${sheet}"><img src="${base}/sheet.${kind}" width="${sw2}" height="${Math.round((sw2 * sh) / sw / 2) * 2 * sheet}" alt=""></div></noscript>
  </div>
</section>
<div id="after-pictures"></div>
`;
    writeFileSync(join(o.out, 'snippet.html'), html);
    return { ...result, html };
  } finally { rmSync(temporary, { recursive: true, force: true }); }
}
