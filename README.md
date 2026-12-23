# Scrollstill

A film that a page plays as it scrolls, from images prepared in advance. It goes forwards and backwards with the finger, starts and ends on images that you choose, and melts into the page at its edges. No dependencies.

![A plan becomes a house: the walls rise, the roofs close, a tree grows, and the sun crosses the court. Then it all goes back.](docs/house.webp)

*The plan of a house, built by the scroll, then undone. This is the film of the [demonstration page](demo/index.html). The house does not exist; [we drew it](demo/film/house.py) for this page.*

## Start in a minute

You need Node 22 or later and [ffmpeg](https://ffmpeg.org/) 5.1 or later, only to prepare the images. The page itself needs neither.

```sh
npx github:VahagBarseghian/scrollstill film.mp4 --out house
```

```
64 images in this part of the film, and all of them are needed.
64 images of 1280 x 800 px, quality 86: 1,340 kB
64 images of 720 px for phones: 651 kB
The markup to paste is in house/snippet.html
```

Paste that markup into your page, write the two descriptions, and add the style sheet and the script from [src](src):

```html
<link rel="stylesheet" href="scrollstill.css">
<script type="module" src="scrollstill.js"></script>
```

Then look at the page through a server, for example `npx serve`. Opened straight from the disk, a page may not load the script, and you see the two still images.

No film at hand? The repository holds one: `demo/film/house.mp4`.

## What the visitor gets

| The visitor | What happens |
| --- | --- |
| scrolls | Every image is drawn on a canvas, in both directions |
| uses the keyboard | The usual keys scroll. With the picture in focus, left and right go one image at a time, and Home and End go to the two ends |
| asks for less motion | The film steps aside. The first and the last image stay, one after the other |
| saves data | The same two images, and nothing more is fetched |
| has no script | The scroll alone turns twelve images from a single sheet, where the browser can. Elsewhere, the two ends |
| listens to the page | Two descriptions, those of the first and the last image, and a link that skips the pictures |

## What it costs

The house above, measured:

| | Wide screen | Phone |
| --- | --- | --- |
| Images | 64, of 1280 × 800 px | 64, of 720 × 450 px |
| Sent, the two still images included | 1,388 kB | 700 kB |
| Script and styles, compressed | 5 kB | 5 kB |
| Decoded at one time, at most | 24 images, 94 MB | 64 images, 79 MB |

- **The network.** Nothing is fetched until the sequence is near. Then the two ends come first, the middle next, then the gaps, so the film can be scrolled before it has all arrived.
- **Memory.** The compressed images stay, because they are small. Decoded, each image of 1280 × 800 pixels takes 4 MB, so only those near the finger are kept: 96 MB at most, unless you say otherwise.
- **The processor.** Nothing runs while the page is still.

## Prepare the images

```sh
scrollstill film.mp4 --first 0:01.5 --last 0:08 --budget 1.5MB --out house --base /img/house
```

| Option | What it does | If left out |
| --- | --- | --- |
| `--first`, `--last` | the images to begin and end with, as times in the film | the whole film |
| `--budget` | what all the images may weigh together; the quality follows | `2.5MB` |
| `--frames` | how many images | counted from the movement in the film, from 24 to 120, or all of them in a shorter film |
| `--width`, `--small` | width of the images, and of a second set for phones | `1280`, `720` |
| `--format` | `webp`, `avif`, or `jpg` | `webp` |
| `--background` | a colour behind a film that has transparency | none |
| `--base` | address of the folder on your site, for the markup | the folder itself |

The number of images follows the picture, not the clock. The tool compares the images of the film two by two and keeps as few as it can without a step that the eye would see. The first and the last are also saved at a higher quality, because they are seen at rest.

A pattern such as `shots/house_%04d.png` works in place of a film, for images that come straight from a renderer.

A second run replaces the images of the first. In a folder that holds pictures it did not write, the command stops and touches nothing.

## Set the page

On the section, in CSS:

| Property | What it does | If left out |
| --- | --- | --- |
| `--scrollstill-length` | how far the visitor scrolls through the film | `300vh` |
| `--scrollstill-height` | height of the stage | `100svh` |
| `--scrollstill-top` | where the stage stops, for a page with a fixed header | `0px` |
| `--scrollstill-edge` | how wide the edges melt into the page | `9%` |
| `--scrollstill-words` | where the words stand | `74svh` |

On the section, in HTML: `data-hold` (part of the scroll during which each end holds, `0.06`), `data-glide` (milliseconds that the picture takes to catch up with the finger, `90`), `data-memory` (megabytes, `96`), and `data-label` (its name for a screen reader).

Words can come and go with the pictures:

```html
<ul class="scrollstill-words">
  <li style="--from: .28; --to: .48"><p>The walls rise at half past eleven.</p></li>
</ul>
```

The property `--scrollstill-progress` goes from 0 to 1 on the section, for anything else that you want to move. A `scrollstill` event carries the same number, the image shown, and how many are decoded.

To start a sequence yourself, load the script with `?manual` and call it:

```js
import { scrollstill } from './scrollstill.js?manual';
const film = scrollstill(document.querySelector('#house'), { memory: 48 });
film?.stop();  // back to the two stills, with nothing left in memory
```

The call gives `null` when the two stills stay, because the visitor asks for less motion or fewer bytes.

## A film that melts into the page

Give the film the background of your page. The edges fade on their own, but a different white shows through the fade. Compression moves a flat colour by one or two levels in 255; the fade hides that. From Blender, render with a transparent ground and let `--background` lay the colour behind.

## Limits

- One film of 64 images is a pleasure; five on one page are a burden. Keep it for the moment that deserves it.
- The page itself must scroll, not a box inside it. A parent with `overflow: hidden` stops the stage from staying in place: write `overflow: clip` instead.
- A film in HDR, as many telephones record, comes out paler than it is. The command says so; convert the film first.
- The film is seen whole on every screen. On a phone held upright, a wide film is therefore small. Prepare a second film, taller, if it matters.
- The path without a script needs scroll-driven animations. Chrome and Edge have them, and Safari since version 26. Elsewhere, the visitor sees the two ends.
- We tested it in Chrome on Windows. The code uses nothing that current Safari and Firefox lack, but we have not measured it there. Tell us what you see.
- It plays images, not sound.

## Help

Questions and faults go in the [issues](https://github.com/VahagBarseghian/scrollstill/issues). To change something, read [CONTRIBUTING.md](CONTRIBUTING.md).

The sun in the film is exact for Yerevan on 21 March 2026. It comes from [Truenoon](https://github.com/VahagBarseghian/truenoon).

[MIT](LICENSE), the pictures included. Made by [VisuAura](https://visuaura.com/).
