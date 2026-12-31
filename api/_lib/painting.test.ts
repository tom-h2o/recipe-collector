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
vi.mock('./scenes.js', () => ({
  writeScene: vi.fn(async () => ({ scene: 'A pizza on a windowsill.', title_en: 'On the windowsill', title_de: 'Auf der Fensterbank', direction: 'seen from straight above; fresh from the oven; on a windowsill with daylight coming in' })),
  writeSurprise: vi.fn(async () => 'A pizza as a small town, seen from above.'),
}));
vi.mock('./pictureBatch.js', () => ({ queueStyles: vi.fn(async () => ({ batchName: null, queued: 0 })) }));

import sharp from 'sharp';
import { writeScene } from './scenes.js';
import { generateFromParts } from './gemini.js';
import { createScene, firstScene, paintNow, promptFor, storePicture, type SceneRow } from './painting';
import { queueStyles } from './pictureBatch.js';
import { FIRST_SCENE_DAILY_LIMIT } from '../../shared/usage';
import { legacySetting, picturePrompt, PICTURE_STYLE_IDS } from '../../shared/sketchPrompt';

const PROJECT = 'https://proj.supabase.co';
const OWN = (path: string) => `${PROJECT}/storage/v1/object/public/recipe-images/${path}`;
const PNG_BASE64 = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]).toString('base64');
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1]);

type Row = Record<string, unknown>;

/** Just enough of the tables, the bucket and picture_view() for one recipe's first scene. */
function fakeDatabase(
  tables: Record<string, Row[]>,
  { ownStyle = 'cezanne' as string | null, failUpsert, failRemove = false, scenesLeft = 99 as number | null }: { ownStyle?: string | null; failUpsert?: string; failRemove?: boolean; scenesLeft?: number | null } = {},
) {
  const uploads: string[] = [];
  const uploaded: { path: string; bytes: Uint8Array; contentType?: string }[] = [];
  const removedFiles: string[] = [];
  const logs: Row[] = [];
  const taken: Row[] = [];
  let counter = 0;
  const from = (table: string) => {
    const filters: ((r: Row) => boolean)[] = [];
    let update: Row | null = null;
    let remove = false;
    let inserted: Row | null = null;
    let max = Infinity;
    const rows = () => (tables[table] ?? []).filter((r) => filters.every((f) => f(r))).slice(0, max);
    const run = () => {
      const hit = rows();
      if (update) for (const r of hit) Object.assign(r, update);
      if (remove) tables[table] = (tables[table] ?? []).filter((r) => !hit.includes(r));
      return hit;
    };
    const chain = {
      select: () => chain,
      eq: (col: string, v: unknown) => { filters.push((r) => r[col] === v); return chain; },
      is: (col: string, v: unknown) => { filters.push((r) => (r[col] ?? null) === v); return chain; },
      limit: (n: number) => { max = n; return chain; },
      update: (values: Row) => { update = values; return chain; },
      delete: () => { remove = true; return chain; },
      insert: (row: Row) => {
        if (table === 'gemini_logs') { logs.push(row); return Promise.resolve({ error: null }); }
        inserted = { id: `${table}-${++counter}`, created_at: '2026-12-13T10:00:00Z', ...row };
        (tables[table] ??= []).push(inserted);
        return chain;
      },
      upsert: async (row: Row, { onConflict }: { onConflict: string }) => {
        if (table === failUpsert) return { error: { message: `${table} refused` } };
        const keys = onConflict.split(',');
        const existing = (tables[table] ??= []).find((r) => keys.every((k) => r[k] === row[k]));
        if (existing) Object.assign(existing, row); else tables[table].push({ ...row });
        return { error: null };
      },
      single: async () => ({ data: inserted ?? rows()[0] ?? null, error: null }),
      maybeSingle: async () => ({ data: rows()[0] ?? null, error: null }),
      then: (resolve: (v: unknown) => unknown) => Promise.resolve({ data: run(), error: null }).then(resolve),
    };
    return chain;
  };
  const supabase = {
    from,
    // The day's first scenes left (consume_ai_call), and the owner's style (picture_view).
    rpc: async (name: string, args: Row) => name === 'consume_ai_call' ? (taken.push(args), scenesLeft === null ? { data: null, error: { code: 'XX000', message: 'down' } } : { data: [{ allowed: scenesLeft-- > 0, used: 1 }], error: null }) : ({ data: ownStyle ? { own_style: ownStyle } : null, error: ownStyle ? null : { message: 'nope' } }),
    storage: {
      from: () => ({
        upload: async (path: string, bytes: Uint8Array, opts?: { contentType?: string }) => { uploads.push(path); uploaded.push({ path, bytes, contentType: opts?.contentType }); return { error: null }; },
        getPublicUrl: (path: string) => ({ data: { publicUrl: OWN(path) } }),
        remove: async (paths: string[]) => {
          if (failRemove) return { error: { message: 'the bucket refused' } };
          removedFiles.push(...paths);
          return { error: null };
        },
      }),
    },
  };
  return { supabase: supabase as unknown as SupabaseClient, tables, uploads, uploaded, removedFiles, logs, taken };
}

function imageClient(answer: () => Promise<unknown>) {
  const generateContent = vi.fn(answer);
  return { client: { models: { generateContent } } as unknown as GoogleGenAI, generateContent };
}
const drawing = () => Promise.resolve({ modelVersion: 'img-1', candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: PNG_BASE64 } }] } }] });

const MODEL = 'gemini-nano-banana-3';
const scene = (fields: Partial<SceneRow> = {}): SceneRow => ({ id: 's1', recipe_id: 'r1', scene: 'A pizza on a windowsill.', direction: 'seen from above', kind: 'scene', ...fields });
const recipe = (fields: Row = {}): Row => ({ id: 'r1', user_id: 'u1', title: 'Pizza', image_url: null, cover_shows_dish: null, sketch_url: null, dish_look: 'A round pizza with basil.', sketch_ingredients: null, tags: ['Baking', 'Italian'], ...fields });
const sceneRow = (fields: Row = {}): Row => ({ id: 's1', recipe_id: 'r1', scene: 'x', direction: null, kind: 'scene', ...fields });

beforeEach(() => {
  vi.stubEnv('VITE_SUPABASE_URL', PROJECT);
  vi.mocked(generateFromParts).mockReset();
  vi.mocked(queueStyles).mockClear();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('promptFor', () => {
  it('builds a style\'s prompt from the scene and the recipe, and names the variant it used', async () => {
    const db = fakeDatabase({ recipes: [recipe({ sketch_ingredients: ['a sprig of basil'] })] });
    const { prompt, variant } = await promptFor(db.supabase, scene(), 'pop', 'sculpture');
    expect(variant).toBe('sculpture');
    expect(prompt).toBe(picturePrompt({ style: 'pop', variant: 'sculpture', scene: 'A pizza on a windowsill.', dishLook: 'A round pizza with basil.', ingredients: ['a sprig of basil'] }));
  });

  it('paints a legacy scene in the setting its recipe always had', async () => {
    const db = fakeDatabase({ recipes: [recipe()] });
    const { prompt } = await promptFor(db.supabase, scene({ kind: 'legacy', scene: '' }), 'cezanne');
    expect(prompt).toContain(legacySetting('r1'));
  });

  it('writes a Creative text per scene and ends it with the fixed tail', async () => {
    const db = fakeDatabase({ recipes: [recipe()] });
    const { prompt, variant } = await promptFor(db.supabase, scene(), 'surprise');
    expect(variant).toBeNull();
    expect(prompt).toContain('A pizza as a small town');
    expect(prompt.endsWith('Landscape, 4:3.')).toBe(true);
  });
});

describe('storePicture', () => {
  const picture = { bytes: new Uint8Array([1, 2, 3]), mimeType: 'image/png' };
  const input = (extra: Row = {}) => ({ scene: scene(), style: 'pop', variant: 'frosting', prompt: 'P', picture, userId: null, ...extra });

  it('stores the file under the recipe and style, and the row', async () => {
    const db = fakeDatabase({ scene_pictures: [] });
    const stored = await storePicture(db.supabase, input());
    expect(db.uploads).toEqual([expect.stringMatching(/^sketches\/r1-pop-[0-9a-f]{8}\.png$/)]);
    expect(stored).toMatchObject({ scene_id: 's1', style: 'pop', variant: 'frosting', prompt: 'P', url: OWN(db.uploads[0]), created_by: null });
    expect(db.tables.scene_pictures).toHaveLength(1);
  });

  it('stores a large painting as a smaller JPEG, also when it came as PNG', async () => {
    const png = new Uint8Array(await sharp({ create: { width: 1152, height: 864, channels: 3, noise: { type: 'gaussian', mean: 128, sigma: 40 } } }).png().toBuffer());
    const db = fakeDatabase({ scene_pictures: [] });
    await storePicture(db.supabase, input({ picture: { bytes: png, mimeType: 'image/png' } }));
    expect(db.uploaded).toHaveLength(1);
    expect(db.uploaded[0].path).toMatch(/^sketches\/r1-pop-[0-9a-f]{8}\.jpg$/);
    expect(db.uploaded[0].contentType).toBe('image/jpeg');
    expect(db.uploaded[0].bytes.length).toBeLessThan(png.length);
  });

  it('stores a picture sharp cannot read as it came', async () => {
    const db = fakeDatabase({ scene_pictures: [] });
    await storePicture(db.supabase, input());
    expect(db.uploaded[0]).toMatchObject({ contentType: 'image/png', bytes: picture.bytes });
    expect(db.uploaded[0].path).toMatch(/\.png$/);
  });

  it('sets the asker\'s scene choice on the scene\'s first picture only', async () => {
    const db = fakeDatabase({ scene_pictures: [], recipe_picture_choices: [] });
    await storePicture(db.supabase, input({ chooseFor: 'me' }));
    expect(db.tables.recipe_picture_choices).toEqual([{ user_id: 'me', recipe_id: 'r1', scene_id: 's1' }]);
    db.tables.recipe_picture_choices[0].scene_id = 'other';
    await storePicture(db.supabase, input({ chooseFor: 'me' }));
    expect(db.tables.recipe_picture_choices).toEqual([{ user_id: 'me', recipe_id: 'r1', scene_id: 'other' }]);
  });

  it('picks the picture for the asker when asked', async () => {
    const db = fakeDatabase({ scene_pictures: [], recipe_picture_choices: [], scene_picture_choices: [] });
    const stored = await storePicture(db.supabase, input({ chooseFor: 'me', pick: true }));
    expect(db.tables.scene_picture_choices).toEqual([{ user_id: 'me', scene_id: 's1', style: 'pop', picture_id: stored.id }]);
    await storePicture(db.supabase, input({ chooseFor: 'me' }));
    expect(db.tables.scene_picture_choices).toHaveLength(1);
  });
});

describe('paintNow', () => {
  it('paints, stores one file and one row, and logs once', async () => {
    const db = fakeDatabase({ recipes: [recipe()], scene_pictures: [] });
    const { client, generateContent } = imageClient(drawing);
    const stored = await paintNow(db.supabase, { scene: scene(), style: 'pop', variant: 'frosting', model: MODEL, userId: 'u1', client });
    expect(db.uploads).toEqual([expect.stringMatching(/^sketches\/r1-pop-[0-9a-f]{8}\.png$/)]);
    expect(db.tables.scene_pictures).toEqual([expect.objectContaining({ style: 'pop', variant: 'frosting', prompt: expect.stringContaining('A pizza on a windowsill.') })]);
    expect(stored.url).toBe(OWN(db.uploads[0]));
    expect(db.logs).toEqual([expect.objectContaining({ endpoint: 'sketch', status: 'success', recipe_id: 'r1', user_id: 'u1' })]);
    expect(generateContent).toHaveBeenCalledWith(expect.objectContaining({ model: MODEL, config: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: '4:3', imageSize: '1K' } } }));
  });

  it('logs what the model sent and what was stored when they differ', async () => {
    const png = await sharp({ create: { width: 1152, height: 864, channels: 3, noise: { type: 'gaussian', mean: 128, sigma: 40 } } }).png().toBuffer();
    const big = () => Promise.resolve({ modelVersion: 'img-1', candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: png.toString('base64') } }] } }] });
    const db = fakeDatabase({ recipes: [recipe()], scene_pictures: [] });
    const { client } = imageClient(big);
    await paintNow(db.supabase, { scene: scene(), style: 'pop', variant: 'frosting', model: MODEL, userId: 'u1', client });
    expect(db.logs[0].output).toMatch(/^image\/png, \d+ KB \u2192 image\/jpeg, \d+ KB$/);
  });

  it('logs only the one size when nothing was shrunk', async () => {
    const db = fakeDatabase({ recipes: [recipe()], scene_pictures: [] });
    const { client } = imageClient(drawing);
    await paintNow(db.supabase, { scene: scene(), style: 'pop', variant: 'frosting', model: MODEL, userId: 'u1', client });
    expect(db.logs[0].output).toMatch(/^image\/png, \d+ KB$/);
  });

  it('logs one error row and throws when the model refuses', async () => {
    const db = fakeDatabase({ recipes: [recipe()], scene_pictures: [] });
    const { client } = imageClient(() => Promise.reject(Object.assign(new Error('denied'), { status: 403 })));
    await expect(paintNow(db.supabase, { scene: scene(), style: 'cezanne', model: MODEL, userId: null, client })).rejects.toThrow();
    expect(db.logs).toEqual([expect.objectContaining({ endpoint: 'sketch', status: 'error' })]);
    expect(db.uploads).toEqual([]);
  });
});

describe('createScene', () => {
  const asked = (client: GoogleGenAI) => ({
    recipe: { id: 'r1', title: 'Pizza', dish_look: 'A round pizza with basil.' },
    createdBy: 'u1', style: 'cezanne' as const, model: MODEL, userId: 'u1', chooseFor: 'u1', client,
  });

  it('removes the stored file with the scene when a step after the upload fails', async () => {
    const db = fakeDatabase({ recipes: [recipe()], recipe_scenes: [], scene_pictures: [] }, { failUpsert: 'recipe_picture_choices' });
    const { client } = imageClient(drawing);
    await expect(createScene(db.supabase, asked(client))).rejects.toMatchObject({ message: 'recipe_picture_choices refused' });
    expect(db.uploads).toHaveLength(1);
    expect(db.removedFiles).toEqual(db.uploads);
    expect(db.tables.recipe_scenes).toEqual([]);
    expect(queueStyles).not.toHaveBeenCalled();
  });

  it('throws the original error when the file cannot be removed either, and says so in the log', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const db = fakeDatabase({ recipes: [recipe()], recipe_scenes: [], scene_pictures: [] }, { failUpsert: 'recipe_picture_choices', failRemove: true });
    const { client } = imageClient(drawing);
    await expect(createScene(db.supabase, asked(client))).rejects.toMatchObject({ message: 'recipe_picture_choices refused' });
    expect(db.tables.recipe_scenes).toEqual([]);
    expect(warn).toHaveBeenCalledWith('Removing the files of a failed scene failed:', 'the bucket refused');
    warn.mockRestore();
  });
});

describe('firstScene', () => {
  it('does nothing while pictures are off', async () => {
    const db = fakeDatabase({ settings: [{ id: 1, sketch_model: null }], recipes: [recipe()] });
    const { client, generateContent } = imageClient(drawing);
    expect(await firstScene(db.supabase, 'r1', { client })).toEqual({ outcome: 'off' });
    expect(generateContent).not.toHaveBeenCalled();
  });

  it('reports a missing recipe and one with no description of the dish', async () => {
    const { client, generateContent } = imageClient(drawing);
    expect(await firstScene(fakeDatabase({ recipes: [] }).supabase, 'r1', { model: MODEL, client })).toEqual({ outcome: 'missing' });
    const unread = fakeDatabase({ recipes: [recipe({ dish_look: '' })], recipe_scenes: [] });
    expect(await firstScene(unread.supabase, 'r1', { model: MODEL, client })).toEqual({ outcome: 'no-look' });
    expect(generateContent).not.toHaveBeenCalled();
  });

  it('leaves a recipe with a scene alone, an earlier drawing\'s legacy scene included', async () => {
    const { client, generateContent } = imageClient(drawing);
    for (const kind of ['scene', 'legacy']) {
      const db = fakeDatabase({ recipes: [recipe()], recipe_scenes: [sceneRow({ kind })] });
      expect(await firstScene(db.supabase, 'r1', { model: MODEL, client })).toEqual({ outcome: 'has-scene' });
    }
    expect(generateContent).not.toHaveBeenCalled();
  });

  it('writes a scene, paints the owner\'s own style now and queues the other six', async () => {
    const db = fakeDatabase({ recipes: [recipe()], recipe_scenes: [], scene_pictures: [], recipe_images: [] }, { ownStyle: 'baroque' });
    const { client } = imageClient(drawing);
    const result = await firstScene(db.supabase, 'r1', { model: MODEL, client });
    expect(result).toMatchObject({ outcome: 'painted' });
    expect(db.tables.recipe_scenes).toEqual([expect.objectContaining({ recipe_id: 'r1', kind: 'scene', created_by: null, title_en: 'On the windowsill' })]);
    // the kind of dish, for the moments and places it is offered
    expect(writeScene).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ recipeId: 'r1', tags: ['Baking', 'Italian'] }));
    expect(db.uploads).toEqual([expect.stringMatching(/^sketches\/r1-baroque-[0-9a-f]{8}\.png$/)]);
    expect(db.tables.scene_pictures).toEqual([expect.objectContaining({ style: 'baroque', created_by: null })]);
    expect(db.logs.map((l) => l.endpoint)).toEqual(['sketch']);
    expect(queueStyles).toHaveBeenCalledTimes(1);
    const queued = vi.mocked(queueStyles).mock.calls[0][1];
    expect(queued.styles).toEqual(PICTURE_STYLE_IDS.filter((s) => s !== 'baroque'));
    expect(queued.styles).toHaveLength(6);
    expect(queued.model).toBe(MODEL);
  });

  // Saving a recipe costs nothing once its tags are cached, and each save
  // brought a painting and six more in a batch, without any limit.
  it('stops for the day once a person has had their first scenes, and says nothing', async () => {
    const db = fakeDatabase({ recipes: [recipe(), recipe({ id: 'r2' })], recipe_scenes: [], scene_pictures: [], recipe_images: [] }, { scenesLeft: 1 });
    const { client, generateContent } = imageClient(drawing);
    expect(await firstScene(db.supabase, 'r1', { model: MODEL, client })).toMatchObject({ outcome: 'painted' });
    expect(await firstScene(db.supabase, 'r2', { model: MODEL, client })).toEqual({ outcome: 'limit' });
    expect(generateContent).toHaveBeenCalledTimes(1);
    expect(queueStyles).toHaveBeenCalledTimes(1);
    expect(db.taken[0]).toMatchObject({ p_user_id: 'u1', p_bucket: 'first-scene', p_limit: FIRST_SCENE_DAILY_LIMIT });
  });

  it('counts before looking at a photo, which is a paid call too', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JPEG)));
    const db = fakeDatabase({ recipes: [recipe({ image_url: OWN('card.jpg') })], recipe_scenes: [] }, { scenesLeft: 0 });
    expect(await firstScene(db.supabase, 'r1', { model: MODEL, client: imageClient(drawing).client })).toEqual({ outcome: 'limit' });
    expect(generateFromParts).not.toHaveBeenCalled();
  });

  it('paints nothing when the count cannot be made, and does not throw', async () => {
    const db = fakeDatabase({ recipes: [recipe()], recipe_scenes: [] }, { scenesLeft: null });
    const { client, generateContent } = imageClient(drawing);
    expect(await firstScene(db.supabase, 'r1', { model: MODEL, client })).toMatchObject({ outcome: 'failed' });
    expect(generateContent).not.toHaveBeenCalled();
  });

  it('paints in the default style when the owner\'s own cannot be read', async () => {
    const db = fakeDatabase({ recipes: [recipe()], recipe_scenes: [], scene_pictures: [] }, { ownStyle: null });
    const { client } = imageClient(drawing);
    await firstScene(db.supabase, 'r1', { model: MODEL, client });
    expect(db.uploads[0]).toMatch(/^sketches\/r1-cezanne-/);
  });

  it('takes a picture from a web page to show the dish, without asking a model', async () => {
    const db = fakeDatabase({ recipes: [recipe({ image_url: 'https://site.example/pizza.jpg' })], recipe_scenes: [] });
    const { client, generateContent } = imageClient(drawing);
    expect(await firstScene(db.supabase, 'r1', { model: MODEL, client })).toEqual({ outcome: 'cover-shows-dish' });
    expect(db.tables.recipes[0].cover_shows_dish).toBe(true);
    expect(generateContent).not.toHaveBeenCalled();
  });

  it('looks at its own photo; a handwritten card gets a scene and stays in the gallery', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JPEG)));
    vi.mocked(generateFromParts).mockResolvedValue({ text: '{"shows_dish": false}', modelVersion: 'v' });
    const db = fakeDatabase({ recipes: [recipe({ image_url: OWN('card.jpg') })], recipe_scenes: [], scene_pictures: [], recipe_images: [] });
    const { client } = imageClient(drawing);
    expect(await firstScene(db.supabase, 'r1', { model: MODEL, client })).toMatchObject({ outcome: 'painted' });
    expect(db.tables.recipes[0]).toMatchObject({ cover_shows_dish: false, image_url: OWN('card.jpg') });
    expect(db.tables.recipe_images).toEqual([expect.objectContaining({ recipe_id: 'r1', url: OWN('card.jpg') })]);
    expect(db.logs.map((l) => l.endpoint)).toEqual(['cover-check', 'sketch']);
  });

  it('leaves a photo of the dish alone', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JPEG)));
    vi.mocked(generateFromParts).mockResolvedValue({ text: '{"shows_dish": true}', modelVersion: 'v' });
    const db = fakeDatabase({ recipes: [recipe({ image_url: OWN('dish.jpg') })], recipe_scenes: [] });
    const { client, generateContent } = imageClient(drawing);
    expect(await firstScene(db.supabase, 'r1', { model: MODEL, client })).toEqual({ outcome: 'cover-shows-dish' });
    expect(generateContent).not.toHaveBeenCalled();
  });

  it('a refused image call returns failed, never throws, and leaves no scene behind', async () => {
    const db = fakeDatabase({ recipes: [recipe()], recipe_scenes: [], scene_pictures: [] });
    const refusal = Object.assign(new Error('{"error":{"code":403,"status":"PERMISSION_DENIED"}}'), { status: 403 });
    const { client } = imageClient(() => Promise.reject(refusal));
    const result = await firstScene(db.supabase, 'r1', { model: MODEL, client });
    expect(result.outcome).toBe('failed');
    expect(result.error).toBeTruthy();
    expect(db.tables.recipe_scenes).toEqual([]);
    expect(db.tables.scene_pictures).toEqual([]);
    expect(db.uploads).toEqual([]);
    expect(db.logs).toEqual([expect.objectContaining({ endpoint: 'sketch', status: 'error' })]);
    expect(queueStyles).not.toHaveBeenCalled();
  });
});
