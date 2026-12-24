/**
 * Draws the snow that lies on the name at Christmas: public/wordmark-snow.svg.
 *
 *   node scripts/make-wordmark-snow.mjs
 *
 * The name is always "Speisekammer" in the same script (.wordmark in
 * src/index.css), so its snow can be a drawing. It is not drawn by hand: this
 * renders the name large, reads the upper edge of the letters column by column
 * and heaps a little snow on each rise. The drawing covers the wordmark's
 * whole box (padding included), WIDTH by HEIGHT em, which index.css repeats.
 * Run it again after changing the wordmark's font, stroke or padding.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const EM = 400;
/** The box, in em: line height 1.25 plus the padding above and below. */
const HEIGHT = 1.45;
/** A heap: how far down a rise it reaches, its depth above the edge and how much of the letter it covers, in em. */
const REACH = 0.1;
const DEPTH = 0.062;
const COVER = 0.03;
const NARROWEST = 0.1;

const font = readFileSync(join(ROOT, 'node_modules/@fontsource/dancing-script/files/dancing-script-latin-700-normal.woff2')).toString('base64');
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 2600, height: 700 } });
await page.setContent(`<style>
  @font-face { font-family: DS; font-weight: 700; src: url(data:font/woff2;base64,${font}); }
  body { margin: 0; background: #fff }
  div { position: absolute; left: 0; top: 0; white-space: nowrap; color: #000; font: 700 ${EM}px/1.25 DS;
        -webkit-text-stroke: 0.035em #000; padding: 0.08em 0.12em 0.12em 0.04em }
</style><div>Speisekammer</div>`);
await page.evaluate(() => document.fonts.load('700 400px DS').then(() => document.fonts.ready));
const width = await page.evaluate(() => document.querySelector('div').getBoundingClientRect().width);
const shot = (await page.screenshot({ clip: { x: 0, y: 0, width: Math.ceil(width), height: HEIGHT * EM } })).toString('base64');
/** The topmost dark pixel of every column, or -1. */
const edge = await page.evaluate(async (src) => {
  const image = new Image();
  image.src = `data:image/png;base64,${src}`;
  await image.decode();
  const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height });
  const context = canvas.getContext('2d');
  context.drawImage(image, 0, 0);
  const { data } = context.getImageData(0, 0, image.width, image.height);
  return Array.from({ length: image.width }, (_, x) => {
    for (let y = 0; y < image.height; y++) if (data[(y * image.width + x) * 4] < 128) return y;
    return -1;
  });
}, shot);
await browser.close();

const heaps = [];
const taken = new Array(edge.length).fill(false);
const byHeight = edge.map((y, x) => ({ x, y })).filter((p) => p.y >= 0).sort((a, b) => a.y - b.y);
for (const { x: peak, y } of byHeight) {
  if (taken[peak]) continue;
  // A rise: nothing next to it is higher.
  const near = edge.slice(Math.max(0, peak - 8), peak + 9).filter((v) => v >= 0);
  if (Math.min(...near) < y) continue;
  let from = peak;
  let to = peak;
  const holds = (at, before) => edge[at] >= 0 && edge[at] <= y + REACH * EM && Math.abs(edge[at] - edge[before]) < 0.03 * EM && !taken[at];
  while (from > 0 && holds(from - 1, from)) from--;
  while (to < edge.length - 1 && holds(to + 1, to)) to++;
  for (let x = from; x <= to; x++) taken[x] = true;
  if (to - from >= NARROWEST * EM) heaps.push([from, to]);
}

const n = (v) => ((v / EM) * 100).toFixed(1);
/** The letters' edge under a heap, evened out: snow does not follow a tip, it lies over it. */
const smooth = (x, from, to) => {
  const span = Math.round((to - from) / 3);
  const near = edge.slice(Math.max(from, x - span), Math.min(to, x + span) + 1);
  return near.reduce((sum, v) => sum + v, 0) / near.length;
};
const top = Math.min(...edge.filter((v) => v >= 0));
// On every tall letter, and on every second one of the others: a little snow, not a hedge.
let low = 0;
const kept = heaps.sort((a, b) => a[0] - b[0]).filter(([from, to]) => {
  const tall = Math.min(...edge.slice(from, to + 1)) < top + 0.22 * EM;
  return tall || low++ % 2 === 0;
});
const paths = kept.map(([from, to], i) => {
  const steps = 10;
  const above = [];
  const below = [];
  for (let s = 0; s <= steps; s++) {
    const u = s / steps;
    const x = Math.round(from + (to - from) * u);
    const round = Math.sqrt(Math.sin(Math.PI * u));
    const uneven = 1 + 0.12 * Math.sin(u * 5 + i * 2.1);
    above.push([x, Math.min(edge[x] - 0.02 * EM * round, smooth(x, from, to) - DEPTH * EM * round * uneven)]);
    below.push([x, edge[x] + COVER * EM * round * (1 + 0.5 * Math.sin(u * 11 + i))]);
  }
  const points = [...above, ...below.reverse().slice(1, -1)];
  // Through the middle of each side, so the outline has no corners.
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const start = mid(points[points.length - 1], points[0]);
  return `M${n(start[0])} ${n(start[1])}` + points.map((p, k) => {
    const m = mid(p, points[(k + 1) % points.length]);
    return `Q${n(p[0])} ${n(p[1])} ${n(m[0])} ${n(m[1])}`;
  }).join('') + 'Z';
});
const W = (width / EM) * 100;
writeFileSync(join(ROOT, 'public/wordmark-snow.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W.toFixed(1)} ${HEIGHT * 100}"><path fill="#fff" d="${paths.join('')}"/></svg>\n`);
console.log(`${kept.length} heaps; the box is ${(W / 100).toFixed(3)} by ${HEIGHT} em; highest ${Math.min(...edge.filter((v) => v >= 0)) / EM} em from the top`);
