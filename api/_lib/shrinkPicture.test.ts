import { describe, expect, it, vi } from 'vitest';
import sharp from 'sharp';
import { shrinkPicture } from './shrinkPicture';

const noise = () =>
  sharp({ create: { width: 1152, height: 864, channels: 3, noise: { type: 'gaussian', mean: 128, sigma: 40 } } });

describe('shrinkPicture', () => {
  it('re-encodes a large JPEG smaller at the same size', async () => {
    const bytes = new Uint8Array(await noise().jpeg({ quality: 100 }).toBuffer());
    const out = await shrinkPicture({ bytes, mimeType: 'image/jpeg' });
    expect(out.mimeType).toBe('image/jpeg');
    expect(out.bytes.length).toBeLessThan(bytes.length);
    const meta = await sharp(out.bytes).metadata();
    expect([meta.width, meta.height, meta.format]).toEqual([1152, 864, 'jpeg']);
  });

  it('turns a PNG into a JPEG', async () => {
    const bytes = new Uint8Array(await noise().png().toBuffer());
    const out = await shrinkPicture({ bytes, mimeType: 'image/png' });
    expect(out.mimeType).toBe('image/jpeg');
    expect(out.bytes.length).toBeLessThan(bytes.length);
    expect((await sharp(out.bytes).metadata()).format).toBe('jpeg');
  });

  it('returns bytes that are not a picture unchanged, with their type', async () => {
    const bytes = new Uint8Array([1, 2, 3, 4]);
    const out = await shrinkPicture({ bytes, mimeType: 'image/png' });
    expect(out.bytes).toBe(bytes);
    expect(out.mimeType).toBe('image/png');
  });

  it('returns an already small JPEG unchanged', async () => {
    const bytes = new Uint8Array(await noise().jpeg({ quality: 40 }).toBuffer());
    const out = await shrinkPicture({ bytes, mimeType: 'image/jpeg' });
    expect(out.bytes).toBe(bytes);
    expect(out.mimeType).toBe('image/jpeg');
  });

  it('returns the picture unchanged when sharp cannot be loaded', async () => {
    vi.resetModules();
    vi.doMock('sharp', () => { throw new Error('native binary missing'); });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const { shrinkPicture: shrink } = await import('./shrinkPicture');
      const bytes = new Uint8Array([1, 2, 3]);
      const out = await shrink({ bytes, mimeType: 'image/jpeg' });
      expect(out.bytes).toBe(bytes);
      expect(out.mimeType).toBe('image/jpeg');
    } finally {
      warn.mockRestore();
      vi.doUnmock('sharp');
      vi.resetModules();
    }
  });
});
