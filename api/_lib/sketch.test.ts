import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GoogleGenAI } from '@google/genai';
import type { SupabaseClient } from '@supabase/supabase-js';

vi.mock('./sentry.js', () => ({ captureException: vi.fn() }));
vi.mock('./gemini.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('./gemini.js')>(),
  generateFromParts: vi.fn(),
}));
vi.mock('./supabase.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('./supabase.js')>(),
  getSettings: vi.fn(async () => ({ gemini_model: 'gemini-3.5-flash-lite', task_models: {}, temperature_unit: 'C' })),
}));

import { generateFromParts } from './gemini.js';
import { illustrateRecipe, pictureFromAnswer, readSketchModel, readSketchStyle, restyleCandidates, SketchError } from './sketch';
import { settingFor, sketchPrompt, sketchStyleFor } from '../../shared/sketchPrompt';
import jpeg from 'jpeg-js';
import { PNG } from 'pngjs';
import { rgbOf } from './evenPaper';

const PROJECT = 'https://proj.supabase.co';
const OWN = (path: string) => `${PROJECT}/storage/v1/object/public/recipe-images/${path}`;
const PNG_BASE64 = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]).toString('base64');
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1]);

type Row = Record<string, unknown>;

/**
 * Just enough of the tables and the bucket for one recipe's drawing.
 * `missingColumn`: a column a read may not name yet (before its migration).
 */
function fakeDatabase(tables: Record<string, Row[]>, { missingColumn }: { missingColumn?: string } = {}) {
  const uploads: string[] = [];
  const uploaded: Uint8Array[] = [];
  const removedFiles: string[] = [];
  const logs: Row[] = [];
  const from = (table: string) => {
    const filters: ((r: Row) => boolean)[] = [];
    let update: Row | null = null;
    let remove = false;
    let columns = '';
    let sort: { col: string; ascending: boolean } | null = null;
    let max = Infinity;
    const rows = () => {
      const hit = (tables[table] ?? []).filter((r) => filters.every((f) => f(r)));
      if (sort) {
        const { col, ascending } = sort;
        hit.sort((a, b) => (Number(a[col] ?? 0) - Number(b[col] ?? 0)) * (ascending ? 1 : -1));
      }
      return hit.slice(0, max);
    };
    const chain = {
      select: (c?: string) => { columns = c ?? ''; return chain; },
      eq: (col: string, v: unknown) => { filters.push((r) => r[col] === v); return chain; },
      not: (col: string, op: string, v: unknown) => {
        if (op !== 'is' || v !== null) throw new Error(`fake: not.${op} is not supported`);
        filters.push((r) => r[col] !== null && r[col] !== undefined);
        return chain;
      },
      in: (col: string, values: unknown[]) => { filters.push((r) => values.includes(r[col])); return chain; },
      limit: (n: number) => { max = n; return chain; },
      order: (col: string, o?: { ascending?: boolean }) => { sort = { col, ascending: o?.ascending ?? true }; return chain; },
      update: (values: Row) => { update = values; return chain; },
      delete: () => { remove = true; return chain; },
      insert: async (row: Row) => {
        if (table === 'gemini_logs') logs.push(row);
        else (tables[table] ??= []).push(row);
        return { error: null };
      },
      single: async () => ({ data: rows()[0] ?? null, error: null }),
      maybeSingle: async () => (missingColumn && columns.includes(missingColumn)
        ? { data: null, error: { code: '42703', message: `column recipes.${missingColumn} does not exist` } }
        : { data: rows().map((r) => (missingColumn ? Object.fromEntries(Object.entries(r).filter(([k]) => k !== missingColumn)) : r))[0] ?? null, error: null }),
      then: (resolve: (v: unknown) => unknown) => {
        const hit = rows();
        if (update) for (const r of hit) Object.assign(r, update);
        if (remove) tables[table] = (tables[table] ?? []).filter((r) => !hit.includes(r));
        return Promise.resolve({ data: hit, error: null }).then(resolve);
      },
    };
    return chain;
  };
  const supabase = {
    from,
    storage: {
      from: () => ({
        upload: async (path: string, bytes: Uint8Array) => { uploads.push(path); uploaded.push(bytes); return { error: null }; },
        getPublicUrl: (path: string) => ({ data: { publicUrl: OWN(path) } }),
        remove: async (paths: string[]) => { removedFiles.push(...paths); return { error: null }; },
      }),
    },
  };
  return { supabase: supabase as unknown as SupabaseClient, tables, uploads, uploaded, removedFiles, logs };
}

function imageClient(answer: () => Promise<unknown>) {
  const generateContent = vi.fn(answer);
  return { client: { models: { generateContent } } as unknown as GoogleGenAI, generateContent };
}
const drawing = () => Promise.resolve({ modelVersion: 'img-1', candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: PNG_BASE64 } }] } }] });

function recipe(fields: Row = {}): Row {
  return { id: 'r1', user_id: 'u1', image_url: null, cover_shows_dish: null, sketch_url: null, dish_look: 'A round pizza with basil.', ...fields };
}

beforeEach(() => {
  vi.stubEnv('VITE_SUPABASE_URL', PROJECT);
  vi.mocked(generateFromParts).mockReset();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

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

// A picture's file name carries its style (sketches/<recipe>-<style>-<hex>).
describe('restyleCandidates', () => {
  const pic = (id: string, style: string) => OWN(`sketches/${id}-${style}-1a2b3c4d.png`);
  const db = () => fakeDatabase({
    recipes: [
      // Shown with its drawing: no cover, or a handwritten card.
      recipe({ id: 'a', title: 'A', sketch_url: pic('a', 'marker') }),
      recipe({ id: 'b', title: 'B', sketch_url: pic('b', 'cezanne'), image_url: OWN('card.jpg'), cover_shows_dish: false }),
      // Shown with a photo of the dish (or a cover nobody looked at): left alone.
      recipe({ id: 'g', title: 'G', sketch_url: pic('g', 'marker'), image_url: OWN('dish.jpg'), cover_shows_dish: true }),
      recipe({ id: 'h', title: 'H', sketch_url: pic('h', 'marker'), image_url: OWN('dish.jpg'), cover_shows_dish: null }),
      // The drawing is the cover itself.
      recipe({ id: 'i', title: 'I', sketch_url: pic('i', 'marker'), image_url: pic('i', 'marker'), cover_shows_dish: true }),
      // Shows a marker drawing, but a painting is already among its photos.
      recipe({ id: 'c', title: 'C', sketch_url: pic('c', 'marker') }),
      recipe({ id: 'd', title: 'D', sketch_url: null }),
      recipe({ id: 'e', title: 'E', sketch_url: pic('e', 'marker'), dish_look: '' }),
      // Made before the style was in the name: its style is not known.
      recipe({ id: 'f', title: 'F', sketch_url: OWN('sketches/f-1a2b3c4d.jpg') }),
    ],
    recipe_images: [
      { recipe_id: 'c', url: pic('c', 'cezanne'), source: 'sketch' },
      { recipe_id: 'a', url: OWN('sketches/a-cezanne-but-an-upload.jpg'), source: 'upload' },
    ],
  });

  it('is every recipe shown with a picture in another style, none in the chosen one, and a description to paint from', async () => {
    expect((await restyleCandidates(db().supabase, 'cezanne')).sort((x, y) => x.id.localeCompare(y.id))).toEqual([{ id: 'a', title: 'A' }, { id: 'f', title: 'F' }, { id: 'i', title: 'I' }]);
    expect((await restyleCandidates(db().supabase, 'marker')).map((r) => r.id).sort()).toEqual(['b', 'f']);
  });
});

describe('readSketchModel', () => {
  it('is off without a model, or with an id the app does not offer', async () => {
    expect(await readSketchModel(fakeDatabase({ settings: [{ id: 1, sketch_model: null }] }).supabase)).toBeNull();
    expect(await readSketchModel(fakeDatabase({ settings: [{ id: 1, sketch_model: 'gemini-made-up' }] }).supabase)).toBeNull();
    expect(await readSketchModel(fakeDatabase({ settings: [{ id: 1, sketch_model: 'gemini-nano-banana-3' }] }).supabase)).toBe('gemini-nano-banana-3');
  });
});

// Migration 0092: the admin chooses the style every new picture is made in.
describe('readSketchStyle', () => {
  it('is the painted default until one the app offers is set, and before the migration', async () => {
    expect(await readSketchStyle(fakeDatabase({ settings: [{ id: 1, sketch_style: null }] }).supabase)).toBe('cezanne');
    expect(await readSketchStyle(fakeDatabase({ settings: [{ id: 1, sketch_style: 'watercolour' }] }).supabase)).toBe('cezanne');
    expect(await readSketchStyle(fakeDatabase({ settings: [{ id: 1 }] }).supabase)).toBe('cezanne');
    expect(await readSketchStyle(fakeDatabase({ settings: [] }).supabase)).toBe('cezanne');
    expect(await readSketchStyle(fakeDatabase({ settings: [{ id: 1, sketch_style: 'marker' }] }).supabase)).toBe('marker');
  });
});

describe('illustrateRecipe', () => {
  it('does nothing while drawing is off', async () => {
    const db = fakeDatabase({ settings: [{ id: 1, sketch_model: null }], recipes: [recipe()] });
    const { client, generateContent } = imageClient(drawing);
    expect(await illustrateRecipe(db.supabase, 'r1', { client })).toEqual({ outcome: 'off' });
    expect(generateContent).not.toHaveBeenCalled();
  });

  it('draws a recipe without a picture and stores the drawing, in the gallery too', async () => {
    const db = fakeDatabase({ recipes: [recipe()], recipe_images: [] });
    const { client } = imageClient(drawing);
    expect(await illustrateRecipe(db.supabase, 'r1', { model: 'gemini-nano-banana-3', client })).toMatchObject({ outcome: 'drawn' });
    // The file name says the style it was made in: the still life by default.
    expect(db.uploads).toEqual([expect.stringMatching(/^sketches\/r1-cezanne-[0-9a-f]{8}\.png$/)]);
    expect(db.tables.recipes[0].sketch_url).toBe(OWN(db.uploads[0]));
    expect(db.logs).toEqual([expect.objectContaining({ endpoint: 'sketch', status: 'success', recipe_id: 'r1', user_id: 'u1' })]);
    // In the gallery, so it can be chosen as the cover like any photo.
    expect(db.tables.recipe_images).toEqual([expect.objectContaining({ recipe_id: 'r1', url: OWN(db.uploads[0]), source: 'sketch' })]);
  });

  it('draws again on request: the new picture is shown and takes the cover, the old one stays in the gallery', async () => {
    const old = OWN('sketches/r1-old.png');
    const db = fakeDatabase({
      recipes: [recipe({ image_url: old, cover_shows_dish: true, sketch_url: old })],
      recipe_images: [{ recipe_id: 'r1', url: OWN('card.jpg'), sort_order: 0 }, { recipe_id: 'r1', url: old, source: 'sketch', sort_order: 1 }],
    });
    const { client } = imageClient(drawing);
    const result = await illustrateRecipe(db.supabase, 'r1', { model: 'gemini-nano-banana-3', client, force: true });
    const fresh = OWN(db.uploads[0]);
    expect(result).toMatchObject({ outcome: 'drawn', sketch_url: fresh, image_url: fresh });
    expect(db.tables.recipes[0]).toMatchObject({ sketch_url: fresh, image_url: fresh });
    // The old picture may be in another style and cannot be made again.
    expect(db.tables.recipe_images.map((i) => i.url)).toEqual([OWN('card.jpg'), old, fresh]);
    expect(db.tables.recipe_images[2]).toMatchObject({ source: 'sketch', sort_order: 2 });
    expect(db.removedFiles).toEqual([]);
  });

  it('draws again without touching a cover the person chose that is not the drawing', async () => {
    const old = OWN('sketches/r1-old.png');
    const db = fakeDatabase({
      recipes: [recipe({ image_url: OWN('dish.jpg'), cover_shows_dish: true, sketch_url: old })],
      recipe_images: [{ recipe_id: 'r1', url: OWN('dish.jpg') }, { recipe_id: 'r1', url: old, source: 'sketch' }],
    });
    const { client } = imageClient(drawing);
    await illustrateRecipe(db.supabase, 'r1', { model: 'gemini-nano-banana-3', client, force: true });
    expect(db.tables.recipes[0].image_url).toBe(OWN('dish.jpg'));
  });

  it('takes a picture from a web page to show the dish, without asking a model', async () => {
    const db = fakeDatabase({ recipes: [recipe({ image_url: 'https://site.example/pizza.jpg' })] });
    const { client, generateContent } = imageClient(drawing);
    expect(await illustrateRecipe(db.supabase, 'r1', { model: 'gemini-nano-banana-3', client })).toEqual({ outcome: 'cover-shows-dish' });
    expect(db.tables.recipes[0].cover_shows_dish).toBe(true);
    expect(generateContent).not.toHaveBeenCalled();
    expect(generateFromParts).not.toHaveBeenCalled();
  });

  it('looks at its own photo; a handwritten card gets a drawing and stays in the gallery', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JPEG)));
    vi.mocked(generateFromParts).mockResolvedValue({ text: '{"shows_dish": false}', modelVersion: 'v' });
    const db = fakeDatabase({ recipes: [recipe({ image_url: OWN('card.jpg') })], recipe_images: [] });
    const { client } = imageClient(drawing);
    expect(await illustrateRecipe(db.supabase, 'r1', { model: 'gemini-nano-banana-3', client })).toMatchObject({ outcome: 'drawn' });
    expect(db.tables.recipes[0]).toMatchObject({ cover_shows_dish: false, image_url: OWN('card.jpg') });
    expect(db.tables.recipes[0].sketch_url).toBeTruthy();
    expect(db.tables.recipe_images).toEqual([
      expect.objectContaining({ recipe_id: 'r1', url: OWN('card.jpg'), storage_path: 'card.jpg' }),
      expect.objectContaining({ recipe_id: 'r1', source: 'sketch' }),
    ]);
    expect(db.logs.map((l) => l.endpoint)).toEqual(['cover-check', 'sketch']);
  });

  it('leaves a photo of the dish alone', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JPEG)));
    vi.mocked(generateFromParts).mockResolvedValue({ text: '{"shows_dish": true}', modelVersion: 'v' });
    const db = fakeDatabase({ recipes: [recipe({ image_url: OWN('dish.jpg') })] });
    const { client, generateContent } = imageClient(drawing);
    expect(await illustrateRecipe(db.supabase, 'r1', { model: 'gemini-nano-banana-3', client })).toEqual({ outcome: 'cover-shows-dish' });
    expect(db.tables.recipes[0].cover_shows_dish).toBe(true);
    expect(generateContent).not.toHaveBeenCalled();
  });

  it('a refused drawing (no billing) leaves the recipe as it was, with its photo', async () => {
    const db = fakeDatabase({ recipes: [recipe({ image_url: OWN('card.jpg'), cover_shows_dish: false })], recipe_images: [{ recipe_id: 'r1', url: OWN('card.jpg') }] });
    const refusal = Object.assign(new Error('{"error":{"code":403,"status":"PERMISSION_DENIED"}}'), { status: 403 });
    const { client } = imageClient(() => Promise.reject(refusal));
    const outcome = await illustrateRecipe(db.supabase, 'r1', { model: 'gemini-nano-banana-3', client });
    expect(outcome.outcome).toBe('failed');
    expect(db.tables.recipes[0]).toMatchObject({ sketch_url: null, image_url: OWN('card.jpg') });
    expect(db.uploads).toEqual([]);
    expect(db.logs).toEqual([expect.objectContaining({ endpoint: 'sketch', status: 'error' })]);
  });

  it('skips a recipe that already has a drawing, or no description of the dish', async () => {
    const { client, generateContent } = imageClient(drawing);
    const drawn = fakeDatabase({ recipes: [recipe({ sketch_url: OWN('sketches/x.png') })] });
    expect(await illustrateRecipe(drawn.supabase, 'r1', { model: 'gemini-nano-banana-3', client })).toEqual({ outcome: 'has-sketch' });
    const unread = fakeDatabase({ recipes: [recipe({ dish_look: '' })] });
    expect(await illustrateRecipe(unread.supabase, 'r1', { model: 'gemini-nano-banana-3', client })).toEqual({ outcome: 'no-look' });
    expect(generateContent).not.toHaveBeenCalled();
  });

  // Migration 0091: raw ingredients beside the dish say what kind of dish it is.
  const promptSent = (generateContent: ReturnType<typeof imageClient>['generateContent']) =>
    ((generateContent.mock.calls[0] as unknown[])[0] as { contents: { parts: { text: string }[] }[] }).contents[0].parts[0].text;

  it('draws the chosen ingredients beside the dish', async () => {
    const db = fakeDatabase({ recipes: [recipe({ dish_look: 'A glass of chocolate mousse.', sketch_ingredients: ['a broken bar of dark chocolate', 'a few raspberries'] })], recipe_images: [] });
    const { client, generateContent } = imageClient(drawing);
    expect(await illustrateRecipe(db.supabase, 'r1', { model: 'gemini-nano-banana-3', client })).toMatchObject({ outcome: 'drawn' });
    const prompt = promptSent(generateContent);
    expect(prompt).toContain('The dish: A glass of chocolate mousse.');
    expect(prompt).toContain('as in a still life: a broken bar of dark chocolate and a few raspberries. Laid loosely next to the dish, not on it.');
  });

  it('paints a still life after Cézanne by default, the recipe in a setting of its own', async () => {
    const db = fakeDatabase({
      recipes: [recipe({ dish_look: 'A glass of chocolate mousse.', sketch_ingredients: ['a broken bar of dark chocolate'] })],
      recipe_images: [],
    });
    const { client, generateContent } = imageClient(drawing);
    expect(await illustrateRecipe(db.supabase, 'r1', { model: 'gemini-nano-banana-3', client })).toMatchObject({ outcome: 'drawn' });
    const prompt = promptSent(generateContent);
    expect(prompt).toBe(sketchPrompt('A glass of chocolate mousse.', ['a broken bar of dark chocolate'], { style: 'cezanne', recipeId: 'r1' }));
    expect(prompt.startsWith("An oil painting in the manner of Paul Cézanne's still lifes.")).toBe(true);
    expect(prompt).toContain(`\n\n${settingFor(sketchStyleFor('cezanne'), 'r1')}\n\n`);
    expect(prompt).toContain('painted the same way, as in a still life: a broken bar of dark chocolate.');
    expect(db.logs).toEqual([expect.objectContaining({ endpoint: 'sketch', input: prompt })]);
  });

  it('draws in the style the admin chose', async () => {
    const db = fakeDatabase({ settings: [{ id: 1, sketch_style: 'marker' }], recipes: [recipe({ sketch_ingredients: ['a sprig of basil'] })], recipe_images: [] });
    const { client, generateContent } = imageClient(drawing);
    await illustrateRecipe(db.supabase, 'r1', { model: 'gemini-nano-banana-3', client });
    const prompt = promptSent(generateContent);
    expect(prompt.startsWith('A very simple drawing, like a quick doodle on a kitchen notepad.')).toBe(true);
    expect(prompt).not.toContain('The dish stands on');
    expect(prompt).toContain('drawn the same way, as in a cookbook photo: a sprig of basil.');
  });

  // Each marker drawing came back on paper of another colour; it is stored on one.
  it('stores a marker drawing on one paper colour, as a PNG, and a painting as it came', async () => {
    const W = 64;
    const H = 48;
    const pixels = new Uint8Array(W * H * 4);
    for (let i = 0; i < W * H; i++) pixels.set(i % W > 30 && i % W < 34 ? [40, 38, 36, 255] : [226 - Math.floor(i / W) / 4, 210, 182, 255], i * 4);
    const beige = Buffer.from(jpeg.encode({ data: pixels, width: W, height: H }, 90).data).toString('base64');
    const answer = () => Promise.resolve({ candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/jpeg', data: beige } }] } }] });

    const marker = fakeDatabase({ settings: [{ id: 1, sketch_style: 'marker' }], recipes: [recipe()], recipe_images: [] });
    await illustrateRecipe(marker.supabase, 'r1', { model: 'gemini-nano-banana-3', client: imageClient(answer).client });
    expect(marker.uploads).toEqual([expect.stringMatching(/^sketches\/r1-marker-[0-9a-f]{8}\.png$/)]);
    const png = PNG.sync.read(Buffer.from(marker.uploaded[0]));
    const paper = rgbOf(sketchStyleFor('marker').onPaper!.paper);
    for (const [x, y] of [[0, 0], [63, 47], [10, 40]]) {
      expect([...png.data.subarray((y * W + x) * 4, (y * W + x) * 4 + 3)], `${x},${y}`).toEqual([...paper]);
    }
    expect(marker.logs).toEqual([expect.objectContaining({ status: 'success', output: expect.stringMatching(/^image\/png, \d+ KB, on even paper$/) })]);

    const painted = fakeDatabase({ recipes: [recipe()], recipe_images: [] });
    await illustrateRecipe(painted.supabase, 'r1', { model: 'gemini-nano-banana-3', client: imageClient(answer).client });
    expect(painted.uploads).toEqual([expect.stringMatching(/^sketches\/r1-cezanne-[0-9a-f]{8}\.jpg$/)]);
    expect(Buffer.from(painted.uploaded[0]).toString('base64')).toBe(beige);
  });

  it('keeps a marker drawing as it came when its paper cannot be evened out', async () => {
    // The fixture's PNG is a signature and nothing else: unreadable.
    const db = fakeDatabase({ settings: [{ id: 1, sketch_style: 'marker' }], recipes: [recipe()], recipe_images: [] });
    expect(await illustrateRecipe(db.supabase, 'r1', { model: 'gemini-nano-banana-3', client: imageClient(drawing).client })).toMatchObject({ outcome: 'drawn' });
    expect(Buffer.from(db.uploaded[0]).toString('base64')).toBe(PNG_BASE64);
  });

  it('takes a style it is given without reading the setting', async () => {
    const db = fakeDatabase({ settings: [{ id: 1, sketch_style: 'marker' }], recipes: [recipe()], recipe_images: [] });
    const { client, generateContent } = imageClient(drawing);
    await illustrateRecipe(db.supabase, 'r1', { model: 'gemini-nano-banana-3', style: 'cezanne', client });
    expect(promptSent(generateContent)).toContain('Paul Cézanne');
  });

  it('draws the dish alone when nothing was chosen, and before migration 0091 has run', async () => {
    for (const db of [
      fakeDatabase({ recipes: [recipe({ sketch_ingredients: [] })], recipe_images: [] }),
      fakeDatabase({ recipes: [recipe({ sketch_ingredients: ['a sprig of basil'] })], recipe_images: [] }, { missingColumn: 'sketch_ingredients' }),
    ]) {
      const { client, generateContent } = imageClient(drawing);
      expect(await illustrateRecipe(db.supabase, 'r1', { model: 'gemini-nano-banana-3', client })).toMatchObject({ outcome: 'drawn' });
      const prompt = promptSent(generateContent);
      expect(prompt).not.toContain('Beside the dish');
      expect(prompt.endsWith(`The dish: A round pizza with basil.\n\n${settingFor(sketchStyleFor('cezanne'), 'r1')}\n\nNo other objects.`)).toBe(true);
    }
  });
});
