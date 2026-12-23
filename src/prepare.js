/* Prepares the images of a sequence from a film, with the ffmpeg that is already on the computer. */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join } from 'node:path';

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
/** What ffmpeg reads as "one of these images". Halves within halves, because it refuses a plain sum of more than a hundred terms. */
export const those = (list) => (list.length < 2 ? `eq(n,${list[0]})` : `(${those(list.slice(0, list.length >> 1))}+${those(list.slice(list.length >> 1))})`);
/** The best quality that fits, by halves. `weigh` gives the bytes for a quality. */
export function fit(budget, weigh, low = 35, high = 86) {
  if (weigh(high) <= budget) return high;
  let best = low;
  for (let a = low, b = high; b - a > 3;) { const q = (a + b) >> 1; if (weigh(q) <= budget) { best = q; a = q; } else b = q; }
  return best;
}

export const seconds = (t) => { if (t === undefined) return undefined; if (!/^(\d+:){0,2}\d*\.?\d+s?$/.test(t)) throw new Error(`"${t}" is not a time; write 2.5 or 0:02.5`); return String(t).replace('s', '').split(':').reduce((n, p) => n * 60 + Number(p), 0); };
export const megabytes = (t) => { const m = String(t).trim().match(/^(\d*\.?\d+)\s*(kb|mb)?$/i); if (!m || !+m[1]) throw new Error(`"${t}" is not a weight; write 2.5MB or 900kB`); return +m[1] * (/kb/i.test(m[2] ?? '') ? 1024 : 1048576); };
const whole = (v, name, low, high = Infinity) => { if (!Number.isInteger(Number(v)) || v === '' || v < low || v > high) throw new Error(`--${name} takes a whole number, ${high < Infinity ? `from ${low} to ${high}` : `${low} or more`}, not "${v}"`); return Number(v); };
/** The images of a renderer, "shots/%04d.png": where they begin. Null when the name is that of one file. */
function numbered(film) {
  const [, head, tail] = basename(film).match(/^(.*?)%0?\d*d(.*)$/) ?? [];
  if (head === undefined || existsSync(film) || !existsSync(dirname(film))) return null;
  const all = readdirSync(dirname(film)).filter((f) => f.startsWith(head) && f.endsWith(tail)).map((f) => f.slice(head.length, f.length - tail.length)).filter((n) => /^\d+$/.test(n)).map(Number);
  return all.length ? all.reduce((a, b) => Math.min(a, b)) : null;
}

export function prepare(film, options = {}) {
  const o = { out: 'frames', format: 'webp', width: 1280, small: 720, budget: '2.5MB', ffmpeg: 'ffmpeg', sheet: 12, say: () => {}, ...options };
  const run = (args, more = {}) => {
    const r = spawnSync(o.ffmpeg, ['-hide_banner', '-nostdin', '-v', 'error', ...args], { maxBuffer: 1 << 30, ...more });
    if (r.error?.code === 'ENOENT') throw new Error('ffmpeg was not found. Install it from https://ffmpeg.org/, or give its path with --ffmpeg');
    if (r.status !== 0 && /fps_mode/.test(r.stderr)) throw new Error('this ffmpeg is too old; version 5.1 or later is needed');
    if (r.status !== 0) throw new Error(`ffmpeg: ${String(r.stderr ?? '').trim().split('\n')[0].replace(/^\[[^\]]*\] */, '') || r.error || 'it stopped'}`); // the first line says why, the last only that it failed
    return r;
  };
  const begins = film ? numbered(film) : null;
  if (!film || (begins === null && !existsSync(film))) throw new Error(`there is no film at ${film}`);
  const budget = megabytes(o.budget), wide = whole(o.width, 'width', 16), narrow = whole(o.small || 0, 'small', 0);
  if (o.frames !== undefined) whole(o.frames, 'frames', 2);
  if (o.quality !== undefined) whole(o.quality, 'quality', 1, 100);
  if (existsSync(o.out) && !statSync(o.out).isDirectory()) throw new Error(`${o.out} is a file; --out takes a folder`);
  const format = FORMATS[o.format]; if (!format) throw new Error(`the format is ${Object.keys(FORMATS).join(', ')}`);
  if (!run(['-encoders']).stdout.toString().includes(format.encoder)) throw new Error(`this ffmpeg cannot write ${o.format} (${format.encoder} is missing); try --format jpg`);
  const background = o.background?.replace(/^#?/, '0x'); if (background && !/^0x[\da-f]{6}$/i.test(background)) throw new Error('--background is a colour such as #FFF4E2');

  // The part of the film that counts: from the first image that you chose to the last.
  const from = seconds(o.first), to = seconds(o.last);
  const input = [...(begins === null ? [] : ['-framerate', '25', '-start_number', String(begins)]), '-i', film];
  const cut = [from !== undefined ? `gte(t,${from - 0.001})` : '', to !== undefined ? `lte(t,${to + 0.001})` : ''].filter(Boolean).join('*');
  const flat = (w) => `scale=${w}:-2:flags=lanczos+accurate_rnd+full_chroma_int` + (background ? `,format=rgba,split[v][c];[c]drawbox=c=${background}:t=fill:replace=1[p];[p][v]overlay=format=auto` : '');
  const chain = (w, keep) => [cut && `select='${cut}'`, keep && `select='${keep}'`, square, flat(w)].filter(Boolean).join(',');

  // The first image as it is shown: a telephone writes its film on its side, and some cameras write pixels that are not square.
  const look = spawnSync(o.ffmpeg, ['-hide_banner', '-nostdin', ...input, '-vf', 'showinfo', '-frames:v', '1', '-f', 'null', '-'], { encoding: 'utf8' }).stderr, probe = look.match(/sar:(\d+)\/(\d+) s:(\d+)x(\d+)/);
  if (!probe) throw new Error(`${film} has no picture that ffmpeg can read`);
  const stretch = +probe[1] && +probe[2] ? probe[1] / probe[2] : 1, square = stretch === 1 ? '' : 'scale=trunc(iw*sar/2)*2:ih,setsar=1';
  const sw = stretch === 1 ? +probe[3] : Math.trunc((probe[3] * stretch) / 2) * 2, sh = +probe[4], width = Math.min(wide, sw) & ~1, small = narrow < width ? narrow & ~1 : 0, height = Math.round((width * sh) / sw / 2) * 2;
  if (wide > sw) o.say(`The film is ${sw} px wide: the images will be too.`);
  if (/arib-std-b67|smpte2084/.test(look)) o.say('This film is in HDR, so the images will look paler than it does. Convert it to SDR first.');

  // Only what a former run left is replaced. Its snippet says that the folder is ours.
  const snippet = join(o.out, 'snippet.html'), images = (folder) => (existsSync(folder) ? readdirSync(folder).filter((f) => /^\d{3,}\.(webp|avif|jpg)$/.test(f)).map((f) => join(folder, f)) : []);
  const sets = [width, small].filter(Boolean).map((w) => join(o.out, `${w}`)), ours = existsSync(snippet) && readFileSync(snippet, 'utf8').includes('data-scrollstill');
  if (!ours && (existsSync(snippet) || sets.some((f) => images(f).length) || ['first', 'last', 'sheet'].some((n) => ['webp', 'jpg'].some((k) => existsSync(join(o.out, `${n}.${k}`)))))) throw new Error(`${o.out} already holds images or a snippet.html that this command did not write; give another --out`);

  const grey = run([...input, '-vf', [cut && `select='${cut}'`, `scale=${SMALL.join(':')}:flags=area,format=gray`].filter(Boolean).join(','), '-fps_mode', 'passthrough', '-f', 'rawvideo', '-']).stdout;
  const total = grey.length / (SMALL[0] * SMALL[1]), change = changes(grey);
  if (total < 2) throw new Error('fewer than two images between --first and --last');
  const most = 120, count = Math.min(total, o.frames === undefined ? howMany(change, { most }) : Number(o.frames)), at = pick(total, count);
  o.say(`${total} images in this part of the film` + (count === total ? ', and all of them are needed.' : o.frames !== undefined ? `; ${count} are kept, as you asked.`
    : count < most ? `; ${count} are enough.` : `. It moves so much that ${most} may not be enough: choose a shorter part, or ask for more with --frames.`));

  // The markup. Its addresses hold whatever the folder is called.
  const still = FORMATS[o.format === 'avif' ? 'webp' : o.format], kind = o.format === 'avif' ? 'webp' : o.format, large = Math.min(sw, Math.max(width, 1920)) & ~1;
  const tall = (w) => Math.round((w * sh) / sw / 2) * 2, ratio = +(width / height).toFixed(4), size = `width="${large}" height="${tall(large)}"`, sheet = Math.min(o.sheet, count), sheetWidth = Math.min(960, width) & ~1;
  const base = (o.base ?? (isAbsolute(o.out) ? basename(o.out) : o.out).replace(/%/g, '%25')).replace(/\\/g, '/').replace(/\/$/, '').replace(/[\s"<>#?]/g, encodeURIComponent).replace(/&/g, '&amp;');
  const name = basename(o.base ?? o.out).normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\w]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'pictures';
  const html = `<section class="scrollstill" data-scrollstill="${base}/${width}/###.${o.format}"${small ? ` data-small="${base}/${small}/###.${o.format}"` : ''} data-count="${count}" style="--scrollstill-ratio: ${ratio}">
  <div class="scrollstill-stage">
    <a class="scrollstill-skip" href="#after-${name}">Skip the pictures</a>
    <img src="${base}/first.${kind}" ${size} alt="SAY WHAT THE FIRST IMAGE SHOWS">
    <img src="${base}/last.${kind}" ${size} alt="SAY WHAT THE LAST IMAGE SHOWS" loading="lazy">
    <noscript><div class="scrollstill-sheet" style="--count: ${sheet}"><img src="${base}/sheet.${kind}" width="${sheetWidth}" height="${tall(sheetWidth) * sheet}" alt=""></div></noscript>
  </div>
</section>
<div id="after-${name}"></div>
`;

  const temporary = mkdtempSync(join(tmpdir(), 'scrollstill-'));
  const write = (list, w, q, folder) => {
    mkdirSync(folder, { recursive: true });
    run([...input, '-vf', chain(w, those([...new Set(list)])), '-fps_mode', 'passthrough', ...(o.format === 'avif' ? ['-f', 'image2'] : []), ...format.args(q), join(folder.replace(/%/g, '%%'), `%03d.${o.format}`)]); // the folder may hold a per cent sign of its own
    return readdirSync(folder).filter((f) => f.endsWith('.' + o.format)).reduce((n, f) => n + statSync(join(folder, f)).size, 0);
  };
  try {
    // Quality is tried on eight images, spread over the film, before the rest is written.
    const trial = pick(count, Math.min(8, count)).map((i) => at[i]), memo = new Map();
    const weigh = (q) => { if (!memo.has(q)) memo.set(q, (write(trial, width, q, join(temporary, `q${q}`)) / trial.length) * count); return memo.get(q); };
    const quality = o.quality ? Number(o.quality) : fit(budget, weigh);
    mkdirSync(o.out, { recursive: true });
    writeFileSync(snippet, html); // first, so that a run cut short can be started again
    for (const f of sets.flatMap(images)) rmSync(f);
    const weight = write(at, width, quality, join(o.out, `${width}`));
    const light = small ? write(at, small, quality, join(o.out, `${small}`)) : 0;
    if (!o.quality && weight > budget * 1.05) o.say(`Even at the lowest quality worth showing, the images weigh more than you asked. Take a smaller --width or fewer --frames.`);

    // The two ends are seen at rest, so they are written with care. The sheet is for a page without a script.
    for (const [name, n] of [['first', at[0]], ['last', at.at(-1)]]) run([...input, '-vf', chain(large, `eq(n,${n})`), '-frames:v', '1', ...still.args(80), ...still.still, '-update', '1', '-y', join(o.out, `${name}.${kind}`)]);
    run([...input, '-vf', `${chain(sheetWidth, those(pick(count, sheet).map((i) => at[i])))},tile=1x${sheet}`, '-frames:v', '1', ...still.args(Math.min(70, quality)), '-update', '1', '-y', join(o.out, `sheet.${kind}`)]);

    return { count, total, width, height, small, quality, format: o.format, weight, light, sheet, ratio, html };
  } finally { rmSync(temporary, { recursive: true, force: true }); }
}
