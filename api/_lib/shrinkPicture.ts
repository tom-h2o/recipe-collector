export type StoredPicture = { bytes: Uint8Array; mimeType: string };

/**
 * Re-encodes a painting as a JPEG at quality 85 (mozjpeg), the same size in
 * pixels (transparency becomes white): about a quarter of the bytes with no visible difference. Never
 * throws: a picture sharp cannot read, or one that would not come out smaller,
 * is returned as it came, so a painting is never lost to this step.
 */
export async function shrinkPicture(picture: StoredPicture): Promise<StoredPicture> {
  try {
    // Loaded here, not at the top: a native binary that will not load on the
    // host must cost one picture its shrinking, not every route that imports this.
    const { default: sharp } = await import('sharp');
    const out = await sharp(picture.bytes).flatten({ background: '#ffffff' }).jpeg({ quality: 85, mozjpeg: true }).toBuffer();
    if (out.length >= picture.bytes.length) return picture;
    return { bytes: new Uint8Array(out.buffer, out.byteOffset, out.byteLength), mimeType: 'image/jpeg' };
  } catch (err) {
    console.warn('A picture could not be shrunk; it is stored as it came.', err instanceof Error ? err.message : err);
    return picture;
  }
}
