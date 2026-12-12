import { describe, expect, it } from 'vitest';
import jpeg from 'jpeg-js';
import { PNG } from 'pngjs';
import { evenOutPaper, onEvenPaper, rgbOf } from './evenPaper';

/**
 * The black-marker drawings came back on paper of a different colour each
 * time, and shaded like a photographed sheet; the stored picture is redrawn
 * on one paper colour with one ink.
 */
const PAPER = [242, 235, 220] as const;
const INK = [27, 28, 26] as const;
const W = 160;
const H = 120;

/**
 * A sheet like the image model's: beige getting darker towards the bottom
 * (rgb 238 222 194 at the top, 25 levels darker at the bottom), JPEG-ish
 * noise, a 6 px marker line across at y 40, and a solid 48 px square of ink
 * (a bar of chocolate), larger than one block of the estimate.
 */
function sheet(): Uint8Array {
  const data = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const shade = (y / H) * 25 + ((x * 7 + y * 13) % 5) - 2;
      let rgb = [238 - shade, 222 - shade, 194 - shade];
      if (y >= 40 && y < 46) rgb = [45, 42, 40];
      if (x >= 90 && x < 138 && y >= 60 && y < 108) rgb = [30, 28, 27];
      data.set([...rgb, 255], (y * W + x) * 4);
    }
  }
  return data;
}

const at = (data: Uint8Array, x: number, y: number) => [...data.subarray((y * W + x) * 4, (y * W + x) * 4 + 3)];

describe('evenOutPaper', () => {
  it('makes all the paper one colour, top and bottom, and the ink one ink', () => {
    const data = sheet();
    evenOutPaper(data, W, H, PAPER, INK);
    for (const [x, y] of [[0, 0], [159, 0], [10, 20], [80, 30], [5, 119], [159, 119], [40, 100]]) {
      expect(at(data, x, y), `paper at ${x},${y}`).toEqual([...PAPER]);
    }
    expect(at(data, 20, 42)).toEqual([...INK]);
  });

  it('keeps a patch of solid ink larger than a block as ink, not as paper', () => {
    const data = sheet();
    evenOutPaper(data, W, H, PAPER, INK);
    expect(at(data, 114, 84)).toEqual([...INK]);
    expect(at(data, 91, 61)).toEqual([...INK]);
  });

  it('mixes paper and ink at the soft edge of a line, by how dark it is', () => {
    const data = sheet();
    // Half as dark as a full line, one row above it.
    data.set([140, 130, 118, 255], (39 * W + 20) * 4);
    evenOutPaper(data, W, H, PAPER, INK);
    const edge = at(data, 20, 39);
    expect(edge[0]).toBeGreaterThan(INK[0]);
    expect(edge[0]).toBeLessThan(PAPER[0]);
  });
});

describe('onEvenPaper', () => {
  const COLOURS = { paper: '#F2EBDC', ink: '#1B1C1A' };

  it('reads the JPEG an image model sends and stores a PNG on even paper', () => {
    const jpg = jpeg.encode({ data: sheet(), width: W, height: H }, 90).data;
    const out = onEvenPaper({ bytes: new Uint8Array(jpg), mimeType: 'image/jpeg' }, COLOURS)!;
    expect(out.mimeType).toBe('image/png');
    const png = PNG.sync.read(Buffer.from(out.bytes));
    expect([png.width, png.height]).toEqual([W, H]);
    for (const [x, y] of [[0, 0], [159, 119], [10, 20], [40, 100]]) {
      expect([...png.data.subarray((y * W + x) * 4, (y * W + x) * 4 + 3)], `${x},${y}`).toEqual([...PAPER]);
    }
  });

  it('reads a PNG too, and leaves a format it cannot read to the caller', () => {
    const source = new PNG({ width: W, height: H });
    source.data = Buffer.from(sheet());
    const out = onEvenPaper({ bytes: new Uint8Array(PNG.sync.write(source)), mimeType: 'image/png' }, COLOURS)!;
    expect(PNG.sync.read(Buffer.from(out.bytes)).data.subarray(0, 3)).toEqual(Buffer.from(PAPER));
    expect(onEvenPaper({ bytes: new Uint8Array([1, 2, 3]), mimeType: 'image/webp' }, COLOURS)).toBeNull();
  });

  it('reads colours written as #RRGGBB, and nothing else', () => {
    expect(rgbOf('#F2EBDC')).toEqual([242, 235, 220]);
    expect(() => rgbOf('cream')).toThrow();
  });
});
