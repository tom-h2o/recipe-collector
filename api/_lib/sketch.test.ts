import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';

vi.mock('./sentry.js', () => ({ captureException: vi.fn() }));

import { pictureFromAnswer, readSketchModel, readSketchStyle, SketchError } from './sketch';

const PNG_BASE64 = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]).toString('base64');

/** Just enough of the settings table: the global row, or none. */
function settingsDb(rows: Record<string, unknown>[]): SupabaseClient {
  const chain = {
    select: () => chain,
    eq: () => chain,
    single: async () => ({ data: rows[0] ?? null, error: null }),
  };
  return { from: () => chain } as unknown as SupabaseClient;
}

describe('pictureFromAnswer', () => {
  it('takes the first picture in the answer', () => {
    const picture = pictureFromAnswer({ candidates: [{ content: { parts: [{ text: 'here' }, { inlineData: { mimeType: 'image/png', data: PNG_BASE64 } }] } }] });
    expect(picture.mimeType).toBe('image/png');
    expect(picture.bytes[0]).toBe(0x89);
  });

  it('says why there is no picture', () => {
    expect(() => pictureFromAnswer({ promptFeedback: { blockReason: 'SAFETY' } })).toThrow(SketchError);
    expect(() => pictureFromAnswer({ candidates: [{ finishReason: 'IMAGE_SAFETY', content: { parts: [] } }] })).toThrow(/IMAGE_SAFETY/);
  });
});

describe('readSketchModel', () => {
  it('is off without a model, or with an id the app does not offer', async () => {
    expect(await readSketchModel(settingsDb([{ id: 1, sketch_model: null }]))).toBeNull();
    expect(await readSketchModel(settingsDb([{ id: 1, sketch_model: 'gemini-made-up' }]))).toBeNull();
    expect(await readSketchModel(settingsDb([{ id: 1, sketch_model: 'gemini-nano-banana-3' }]))).toBe('gemini-nano-banana-3');
  });
});

// Migration 0092: the admin chooses the style every new picture is made in.
describe('readSketchStyle', () => {
  it('is the painted default until one the app offers is set, and before the migration', async () => {
    expect(await readSketchStyle(settingsDb([{ id: 1, sketch_style: null }]))).toBe('cezanne');
    expect(await readSketchStyle(settingsDb([{ id: 1, sketch_style: 'watercolour' }]))).toBe('cezanne');
    expect(await readSketchStyle(settingsDb([{ id: 1 }]))).toBe('cezanne');
    expect(await readSketchStyle(settingsDb([]))).toBe('cezanne');
    expect(await readSketchStyle(settingsDb([{ id: 1, sketch_style: 'marker' }]))).toBe('cezanne');
    expect(await readSketchStyle(settingsDb([{ id: 1, sketch_style: 'surprise' }]))).toBe('cezanne');
    expect(await readSketchStyle(settingsDb([{ id: 1, sketch_style: 'baroque' }]))).toBe('baroque');
  });
});
