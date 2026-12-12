import jpeg from 'jpeg-js';
import { PNG } from 'pngjs';

/**
 * Lays a line drawing on paper of exactly one colour.
 *
 * The black-marker style asks for cream paper, and every picture came back on
 * a different one: from grey-white to beige to peach, and darker towards the
 * bottom like a photographed sheet (eleven drawings measured on 2026-12-12:
 * paper from rgb(220 204 175) to rgb(238 222 194), corners up to 25 levels
 * apart within one picture). Asking for a colour does not fix that, since an
 * image model does not keep to one; so the picture is redrawn here: how much
 * darker than the paper around it each pixel is says how much ink it holds,
 * and the result is the given paper colour with the given ink on it. Only for
 * a style that is ink on paper (shared/sketchPrompt.ts, `paper`): a painting
 * has no paper to even out.
 *
 * Pure JavaScript (jpeg-js, pngjs) rather than a native image library: a
 * picture is about a million pixels, read once, when it is made.
 */

export type Rgb = readonly [number, number, number];

/** Side of the squares the paper's own brightness is estimated in. */
const BLOCK = 32;
/** Darker than the paper around it by less than this share: paper (grain, JPEG noise). */
const PAPER_UP_TO = 0.08;
/** Darker by this share or more: all ink. A marker line is about 75 % darker. */
const INK_FROM = 0.5;
/**
 * How much darker than the sheet as a whole a square may take its paper to
 * be: enough for the shading of a photographed sheet, too little for a square
 * that is nearly all ink (a black bar of chocolate) to pass for paper.
 */
const MAX_SHADE = 0.15;

function luminance(r: number, g: number, b: number): number {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

function smoothstep(from: number, to: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

/** The value below which `share` of a histogram's counts lie. */
function percentile(histogram: Uint32Array, total: number, share: number): number {
  const wanted = total * share;
  let seen = 0;
  for (let v = 0; v < histogram.length; v++) {
    seen += histogram[v];
    if (seen >= wanted) return v;
  }
  return histogram.length - 1;
}

/**
 * Rewrites RGBA pixels in place: paper becomes `paper` exactly, ink becomes
 * `ink`, the edges of a line a mix of the two in proportion.
 */
export function evenOutPaper(data: Uint8Array, width: number, height: number, paper: Rgb, ink: Rgb): void {
  const pixels = width * height;
  const lum = new Float32Array(pixels);
  for (let i = 0; i < pixels; i++) lum[i] = luminance(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);

  // The paper's brightness per square: most of a square is paper, so its
  // bright end (the 90th percentile) is the paper there, shading included.
  const cols = Math.ceil(width / BLOCK);
  const rows = Math.ceil(height / BLOCK);
  const blockPaper = new Float32Array(cols * rows);
  const histogram = new Uint32Array(256);
  for (let by = 0; by < rows; by++) {
    for (let bx = 0; bx < cols; bx++) {
      histogram.fill(0);
      let total = 0;
      for (let y = by * BLOCK; y < Math.min(height, (by + 1) * BLOCK); y++) {
        for (let x = bx * BLOCK; x < Math.min(width, (bx + 1) * BLOCK); x++) {
          histogram[Math.round(lum[y * width + x])]++;
          total++;
        }
      }
      blockPaper[by * cols + bx] = percentile(histogram, total, 0.9);
    }
  }
  // The sheet as a whole: what most squares say. No square may be darker
  // than that by more than the shading of a photographed sheet.
  const sheet = [...blockPaper].sort((a, b) => a - b)[Math.floor(blockPaper.length * 0.75)] ?? 255;
  const floor = sheet * (1 - MAX_SHADE);
  for (let i = 0; i < blockPaper.length; i++) blockPaper[i] = Math.max(blockPaper[i], floor, 1);

  // Each pixel against the paper where it is, read between the squares'
  // centres so the shading has no steps.
  const paperAt = (x: number, y: number) => {
    const fx = Math.min(cols - 1, Math.max(0, (x + 0.5) / BLOCK - 0.5));
    const fy = Math.min(rows - 1, Math.max(0, (y + 0.5) / BLOCK - 0.5));
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const x1 = Math.min(cols - 1, x0 + 1);
    const y1 = Math.min(rows - 1, y0 + 1);
    const ax = fx - x0;
    const ay = fy - y0;
    const top = blockPaper[y0 * cols + x0] * (1 - ax) + blockPaper[y0 * cols + x1] * ax;
    const bottom = blockPaper[y1 * cols + x0] * (1 - ax) + blockPaper[y1 * cols + x1] * ax;
    return top * (1 - ay) + bottom * ay;
  };

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const darker = 1 - lum[i] / paperAt(x, y);
      const t = smoothstep(PAPER_UP_TO, INK_FROM, darker);
      const o = i * 4;
      data[o] = Math.round(paper[0] + (ink[0] - paper[0]) * t);
      data[o + 1] = Math.round(paper[1] + (ink[1] - paper[1]) * t);
      data[o + 2] = Math.round(paper[2] + (ink[2] - paper[2]) * t);
      data[o + 3] = 255;
    }
  }
}

/** "#F2EBDC" → [242, 235, 220]. */
export function rgbOf(hex: string): Rgb {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) throw new Error(`Not a colour: ${hex}`);
  return [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)];
}

/**
 * A picture from the image model on even paper, as a PNG (line art keeps its
 * edges there, and is smaller than the JPEG it came as). Null for a format
 * this cannot read (WebP so far, which no image model has sent): the caller
 * keeps the picture as it came.
 */
export function onEvenPaper(
  picture: { bytes: Uint8Array; mimeType: string },
  colours: { paper: string; ink: string },
): { bytes: Uint8Array; mimeType: 'image/png' } | null {
  let image: { width: number; height: number; data: Uint8Array };
  if (picture.mimeType === 'image/jpeg') {
    image = jpeg.decode(picture.bytes, { useTArray: true, formatAsRGBA: true, maxMemoryUsageInMB: 256 });
  } else if (picture.mimeType === 'image/png') {
    const png = PNG.sync.read(Buffer.from(picture.bytes));
    image = { width: png.width, height: png.height, data: png.data };
  } else {
    return null;
  }
  evenOutPaper(image.data, image.width, image.height, rgbOf(colours.paper), rgbOf(colours.ink));
  const png = new PNG({ width: image.width, height: image.height });
  png.data = Buffer.from(image.data.buffer, image.data.byteOffset, image.data.byteLength);
  return { bytes: new Uint8Array(PNG.sync.write(png, { colorType: 2 })), mimeType: 'image/png' };
}
