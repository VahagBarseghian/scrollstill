#!/usr/bin/env node
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { prepare } from '../src/prepare.js';

const HELP = `scrollstill <film> [options]

  --out frames          the folder for the images
  --first 0:01.5        the image to begin with, as a time in the film
  --last 0:08           the image to end with
  --budget 2.5MB        what all the images may weigh together; the quality follows
  --frames 64           how many; counted from the movement in the film if left out
  --width 1280          of the images, never wider than the film
  --small 720           a second set for phones; 0 for none
  --format webp         or avif, or jpg
  --quality 70          fixes the quality and leaves the budget aside
  --background #FFF4E2  puts this colour behind a film that has transparency
  --base /img/house     the address of the folder on your site, for the snippet
  --ffmpeg <path>       which ffmpeg to use
  --help                this text

  scrollstill house.mp4 --first 0 --last 8 --out public/house --base /house
`;
const stop = (m) => { process.stderr.write(`scrollstill: ${m}\n`); process.exit(2); };
let o, films;
try {
  const text = { type: 'string' };
  ({ values: o, positionals: films } = parseArgs({ allowPositionals: true, options: { out: text, first: text, last: text, budget: text, frames: text, width: text, small: text, format: text, quality: text, background: text, base: text, ffmpeg: text, help: { type: 'boolean', short: 'h' } } }));
} catch (e) { stop(e.message); }
if (o.help || !films.length) { process.stdout.write(HELP); process.exit(0); }
if (films.length > 1) stop('one film at a time');
for (const k of ['width', 'small']) if (o[k] !== undefined && !(o[k] = Number(o[k]), o[k] >= 0)) stop(`--${k} takes a number of pixels`);

try {
  const kb = (b) => `${Math.round(b / 1024).toLocaleString('en-GB')} kB`, out = o.out ?? 'frames';
  const r = prepare(films[0], { ...o, say: (t) => process.stdout.write(`${t}\n`) });
  process.stdout.write(`${r.count} images of ${r.width} x ${r.height} px, quality ${r.quality}: ${kb(r.weight)}\n`
    + (r.small ? `${r.count} images of ${r.small} px for phones: ${kb(r.light)}\n` : '')
    + `The markup to paste is in ${join(out, 'snippet.html').replaceAll('\\', '/')}\n`);
} catch (e) { stop(e.message); }
