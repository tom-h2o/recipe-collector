// Draws the favicon and the home-screen icons from the Speisekammer mark.
//
//   node scripts/make-icons.mjs
//
// Run it after changing the mark. The shapes are the ones in
// src/components/SpeisekammerLogo.tsx (kept equal by tests/unit/logoMark.test.ts);
// here they get fixed colours, because an icon file has no theme. The PNGs are
// rendered in Chromium (through Playwright, already a dev dependency), so no
// image library is needed.
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const PUBLIC = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
const GREEN = '#315f3b';
const WHITE = '#ffffff';

const LID = '<rect x="20.5" y="7" width="23" height="7.5" rx="3.2"/>';
const BODY = 'M23.5 17.5h17c1.800 0 2.300 1.100 3.300 2.500 1.900 2.600 4.200 4.400 4.200 8.600V49a8 8 0 0 1-8 8H24a8 8 0 0 1-8-8V28.600c0-4.200 2.300-6 4.200-8.600 1-1.400 1.500-2.500 3.300-2.500z';
const S = 'M41.94 28.75 L41.97 27.95 L41.88 27.13 L41.66 26.35 L41.33 25.62 L40.89 24.95 L40.36 24.34 L39.75 23.81 L39.06 23.34 L38.31 22.96 L37.5 22.64 L36.63 22.41 L35.72 22.26 L34.77 22.19 L33.76 22.21 L32.58 22.34 L31.46 22.58 L30.4 22.93 L29.41 23.37 L28.49 23.91 L27.66 24.54 L26.93 25.28 L26.31 26.11 L25.83 27.05 L25.5 28.07 L25.35 29.17 L25.39 30.31 L25.63 31.49 L26.09 32.67 L26.75 33.76 L27.56 34.71 L28.46 35.52 L29.41 36.21 L30.38 36.8 L31.35 37.32 L32.29 37.79 L33.2 38.2 L34.03 38.59 L34.8 38.96 L35.46 39.32 L36.04 39.68 L36.52 40.05 L36.93 40.47 L37.24 40.91 L37.47 41.38 L37.62 41.89 L37.67 42.44 L37.62 43.02 L37.45 43.62 L37.17 44.24 L36.77 44.84 L36.25 45.41 L35.62 45.93 L34.87 46.38 L34.01 46.74 L33.06 47 L32 47.14 L31.11 47.16 L30.26 47.1 L29.47 46.95 L28.73 46.74 L28.06 46.47 L27.46 46.13 L26.94 45.74 L26.49 45.31 L26.13 44.83 L25.84 44.32 L25.63 43.76 L25.51 43.17 L25.48 42.54 L25.56 41.8 L23.96 41.64 L23.87 42.49 L23.91 43.36 L24.08 44.2 L24.36 44.99 L24.76 45.72 L25.26 46.39 L25.86 46.99 L26.55 47.52 L27.31 47.97 L28.14 48.34 L29.04 48.64 L29.99 48.86 L31.01 48.99 L32.08 49.04 L33.34 48.99 L34.57 48.8 L35.73 48.48 L36.81 48.05 L37.82 47.49 L38.73 46.83 L39.55 46.06 L40.25 45.18 L40.82 44.21 L41.24 43.14 L41.48 41.99 L41.52 40.78 L41.34 39.54 L40.93 38.29 L40.27 37.09 L39.44 36.06 L38.51 35.18 L37.52 34.45 L36.51 33.84 L35.5 33.32 L34.52 32.88 L33.57 32.49 L32.69 32.14 L31.89 31.82 L31.18 31.5 L30.58 31.18 L30.09 30.85 L29.67 30.49 L29.29 30 L29.02 29.51 L28.84 29.02 L28.77 28.51 L28.79 27.99 L28.91 27.45 L29.15 26.9 L29.51 26.35 L29.99 25.82 L30.58 25.33 L31.28 24.9 L32.08 24.53 L32.97 24.25 L33.96 24.05 L34.76 23.99 L35.55 24.01 L36.3 24.1 L37 24.26 L37.64 24.49 L38.23 24.78 L38.76 25.12 L39.21 25.51 L39.6 25.93 L39.91 26.4 L40.14 26.9 L40.29 27.44 L40.36 28.02 L40.34 28.69Z M41.14 28.72 m-2.1 0a2.1 2.1 0 1 0 4.2 0a2.1 2.1 0 1 0 -4.2 0Z M24.76 41.72 m-2.1 0a2.1 2.1 0 1 0 4.2 0a2.1 2.1 0 1 0 -4.2 0Z';

/**
 * The mark on a green ground, as an SVG document.
 * `radius`: the tile's corners (0 where the system rounds or crops it itself).
 * `scale`: how much of the tile the jar takes. `s`: how much heavier than drawn
 * the S is (a stroke around its filled shape, so its thin bowls survive small
 * sizes), or null for no S where it would be a smudge.
 */
function icon({ size, radius = 0, scale = 0.9, s = 0 }) {
  const jar = `<g fill="${WHITE}">${LID}<path d="${BODY}"/></g>`
    + (s === null ? '' : `<path d="${S}" transform="translate(0 2.5)" fill="${GREEN}" stroke="${GREEN}" stroke-width="${s}" stroke-linejoin="round"/>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64">`
    + `<rect width="64" height="64" rx="${radius}" fill="${GREEN}"/>`
    + `<g transform="translate(32 32) scale(${scale}) translate(-32 -32)">${jar}</g></svg>`;
}

/** PNG frames in an ICO container (every current browser reads these). */
function ico(frames) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(frames.length, 4);
  let offset = 6 + 16 * frames.length;
  const entries = frames.map(({ size, png }) => {
    const e = Buffer.alloc(16);
    e.writeUInt8(size, 0); e.writeUInt8(size, 1);
    e.writeUInt16LE(1, 4); e.writeUInt16LE(32, 6);
    e.writeUInt32LE(png.length, 8); e.writeUInt32LE(offset, 12);
    offset += png.length;
    return e;
  });
  return Buffer.concat([header, ...entries, ...frames.map((f) => f.png)]);
}

const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });
async function png(options) {
  await page.setViewportSize({ width: options.size, height: options.size });
  await page.setContent(`<body style="margin:0;background:transparent">${icon(options)}</body>`);
  return page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: options.size, height: options.size } });
}

// The tab icon. Rounded, and the S a little heavier: it is seen at 32 px and under.
writeFileSync(join(PUBLIC, 'favicon.svg'), `${icon({ size: 32, radius: 14, scale: 0.94, s: 1 })}\n`);
writeFileSync(join(PUBLIC, 'favicon.ico'), ico([
  { size: 16, png: await png({ size: 16, radius: 14, scale: 0.94, s: null }) },
  { size: 32, png: await png({ size: 32, radius: 14, scale: 0.94, s: 1 }) },
  { size: 48, png: await png({ size: 48, radius: 14, scale: 0.94, s: 0.6 }) },
]));
// iOS rounds the corners itself and wants no transparency.
writeFileSync(join(PUBLIC, 'apple-touch-icon.png'), await png({ size: 180, scale: 0.84 }));
writeFileSync(join(PUBLIC, 'icon-192.png'), await png({ size: 192, radius: 14, scale: 0.9 }));
writeFileSync(join(PUBLIC, 'icon-512.png'), await png({ size: 512, radius: 14, scale: 0.9 }));
// Android crops up to 20% off every edge of a maskable icon, so the jar is smaller.
writeFileSync(join(PUBLIC, 'icon-maskable-512.png'), await png({ size: 512, scale: 0.62 }));
await browser.close();
console.log('Icons written to public/.');
