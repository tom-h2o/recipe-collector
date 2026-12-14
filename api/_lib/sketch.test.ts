import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';

vi.mock('./sentry.js', () => ({ captureException: vi.fn() }));

import { keepCoverInGallery, pictureFromAnswer, readSketchModel, readSketchStyle, SketchError } from './sketch';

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

/** recipe_images as keepCoverInGallery reads and writes it: by recipe and address. */
function galleryDb(rows: Record<string, unknown>[] = []) {
  const from = (table: string) => {
    if (table !== 'recipe_images') throw new Error(`unexpected table ${table}`);
    const filters: Record<string, unknown> = {};
    const chain = {
      select: () => chain,
      eq: (column: string, value: unknown) => { filters[column] = value; return chain; },
      limit: async () => ({
        data: rows.filter((r) => Object.entries(filters).every(([c, v]) => r[c] === v)).map((r) => ({ id: r.id })),
        error: null,
      }),
      insert: async (row: Record<string, unknown>) => { rows.push({ id: `img-${rows.length + 1}`, ...row }); return { error: null }; },
    };
    return chain;
  };
  return { db: { from } as unknown as SupabaseClient, rows };
}

// Migration 0096: every cover is one of the recipe's photos, whichever way it came.
describe('keepCoverInGallery', () => {
  const OURS = 'https://proj.supabase.co/storage/v1/object/public/recipe-images/shortcut/abc%20d.jpg';
  const recipe = (image_url: string) => ({ id: 'r1', user_id: 'u1', image_url });

  it('keeps a website\'s picture as from a website, with no path', async () => {
    const { db, rows } = galleryDb();
    await keepCoverInGallery(db, recipe('https://www.rewe.de/images/kuerbissuppe.jpg'));
    expect(rows).toEqual([expect.objectContaining({
      recipe_id: 'r1', user_id: 'u1', url: 'https://www.rewe.de/images/kuerbissuppe.jpg', storage_path: null, source: 'website', sort_order: 0,
    })]);
  });

  it('keeps a file in our bucket as an upload, with its path', async () => {
    const { db, rows } = galleryDb();
    await keepCoverInGallery(db, recipe(OURS));
    expect(rows).toEqual([expect.objectContaining({ url: OURS, storage_path: 'shortcut/abc d.jpg', source: 'upload', sort_order: 0 })]);
  });

  it('writes the source it is given', async () => {
    const { db, rows } = galleryDb();
    await keepCoverInGallery(db, recipe(OURS), 'website');
    await keepCoverInGallery(db, { ...recipe('https://images.unsplash.com/photo-1'), id: 'r2' }, 'stock');
    expect(rows).toEqual([
      expect.objectContaining({ recipe_id: 'r1', url: OURS, storage_path: 'shortcut/abc d.jpg', source: 'website' }),
      expect.objectContaining({ recipe_id: 'r2', url: 'https://images.unsplash.com/photo-1', storage_path: null, source: 'stock' }),
    ]);
  });

  it('adds nothing when a row of the recipe already names the cover', async () => {
    const { db, rows } = galleryDb([{ id: 'img-a', recipe_id: 'r1', url: OURS, source: 'upload' }]);
    await keepCoverInGallery(db, recipe(OURS));
    expect(rows).toHaveLength(1);
  });
});
