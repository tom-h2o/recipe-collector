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
const S = 'M39.400 30.400c.300-2.700-2.300-4.600-5.600-4.300-4 .400-6.400 3.500-4.600 6.500 1.700 2.800 6.800 2.900 8.500 6 1.600 3-1 6.600-5.300 6.700-3.600.100-6.100-2-5.600-4.900';

/**
 * The mark on a green ground, as an SVG document.
 * `radius`: the tile's corners (0 where the system rounds or crops it itself).
 * `scale`: how much of the tile the jar takes. `s`: the S's stroke, or 0 for
 * no S, at sizes where it would be a smudge.
 */
function icon({ size, radius = 0, scale = 0.9, s = 3.4 }) {
  const jar = `<g fill="${WHITE}">${LID}<path d="${BODY}"/></g>`
    + (s ? `<path d="${S}" transform="translate(0 2.5)" fill="none" stroke="${GREEN}" stroke-width="${s}" stroke-linecap="round" stroke-linejoin="round"/>` : '');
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
writeFileSync(join(PUBLIC, 'favicon.svg'), `${icon({ size: 32, radius: 14, scale: 0.94, s: 4.2 })}\n`);
writeFileSync(join(PUBLIC, 'favicon.ico'), ico([
  { size: 16, png: await png({ size: 16, radius: 14, scale: 0.94, s: 0 }) },
  { size: 32, png: await png({ size: 32, radius: 14, scale: 0.94, s: 4.2 }) },
  { size: 48, png: await png({ size: 48, radius: 14, scale: 0.94, s: 3.8 }) },
]));
// iOS rounds the corners itself and wants no transparency.
writeFileSync(join(PUBLIC, 'apple-touch-icon.png'), await png({ size: 180, scale: 0.84 }));
writeFileSync(join(PUBLIC, 'icon-192.png'), await png({ size: 192, radius: 14, scale: 0.9 }));
writeFileSync(join(PUBLIC, 'icon-512.png'), await png({ size: 512, radius: 14, scale: 0.9 }));
// Android crops up to 20% off every edge of a maskable icon, so the jar is smaller.
writeFileSync(join(PUBLIC, 'icon-maskable-512.png'), await png({ size: 512, scale: 0.62 }));
await browser.close();
console.log('Icons written to public/.');
