import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';

/**
 * The admin's pictures backfill (migration 0093): GET /api/account?tab=sketches
 * counts what is left, POST ?action=sketches does a few of it. A recipe that
 * shows a painting and has no scene of its own gets one, and every style of it
 * is queued for Gemini's Batch mode; nothing is painted at once, and nothing
 * is taken from anyone's allowance. A scene somebody sees that lacks a style
 * (one added later, or one that failed three times) has that style queued.
 */

const ADMIN = '00000000-0000-4000-8000-00000000000a';
// Oldest first: the backfill takes recipes in the order they were saved.
const R1 = '11111111-1111-4111-8111-000000000001'; // no photo, no scene yet
const R2 = '11111111-1111-4111-8111-000000000002'; // the owner chose its earlier drawing over the photo
const R3 = '11111111-1111-4111-8111-000000000003'; // a photo of the dish: not the backfill's
const R4 = '11111111-1111-4111-8111-000000000004'; // no description of the dish to paint from
const R5 = '11111111-1111-4111-8111-000000000005'; // has a scene, seen, lacking Surprise me
const LEGACY = '22222222-2222-4222-8222-000000000002';
const SEEN = '22222222-2222-4222-8222-000000000005';
const ALL = ['baroque', 'impressionism', 'cezanne', 'cubism', 'pop', 'modern', 'surprise'];

type Row = Record<string, unknown>;

const h = vi.hoisted(() => ({
  userId: vi.fn<() => Promise<string | null>>(),
  model: vi.fn<() => Promise<string | null>>(),
  writeScene: vi.fn(),
  writeSurprise: vi.fn(),
  create: vi.fn(),
  generateContent: vi.fn(),
  allowed: vi.fn(),
  db: null as unknown as ReturnType<typeof fakeDatabase>,
}));

/** Just enough of PostgREST for the backfill: filters, pages, head counts, writes, one RPC. */
function fakeDatabase(tables: Record<string, Row[]>, inUse: Record<string, Row[]>) {
  let counter = 0;
  const from = (table: string) => {
    const filters: ((r: Row) => boolean)[] = [];
    let mode: 'select' | 'update' | 'delete' = 'select';
    let values: Row = {};
    let inserted: Row[] | null = null;
    let head = false;
    let window: [number, number] | null = null;
    let max = Infinity;
    const list = () => (tables[table] ??= []);
    const result = () => {
      if (inserted) return { data: inserted, error: null };
      const hit = list().filter((r) => filters.every((f) => f(r)));
      if (mode === 'update') { for (const r of hit) Object.assign(r, values); return { data: hit, error: null }; }
      if (mode === 'delete') { tables[table] = list().filter((r) => !hit.includes(r)); return { data: hit, error: null }; }
      if (head) return { data: null, count: hit.length, error: null };
      const rows = window ? hit.slice(window[0], window[1] + 1) : hit;
      return { data: rows.slice(0, max).map((r) => ({ ...r })), error: null };
    };
    const chain = {
      select: (_columns?: string, opts?: { head?: boolean }) => { if (opts?.head) head = true; return chain; },
      eq: (c: string, v: unknown) => { filters.push((r) => r[c] === v); return chain; },
      neq: (c: string, v: unknown) => { filters.push((r) => r[c] !== v); return chain; },
      is: (c: string, v: unknown) => { filters.push((r) => (r[c] ?? null) === v); return chain; },
      not: (c: string, op: string, v: unknown) => {
        if (op !== 'is') throw new Error(`not.${op} is not faked`);
        filters.push((r) => (r[c] ?? null) !== v);
        return chain;
      },
      in: (c: string, v: unknown[]) => { filters.push((r) => v.includes(r[c])); return chain; },
      lt: (c: string, v: number) => { filters.push((r) => Number(r[c]) < v); return chain; },
      order: () => chain,
      range: (a: number, b: number) => { window = [a, b]; return chain; },
      limit: (n: number) => { max = n; return chain; },
      update: (v: Row) => { mode = 'update'; values = v; return chain; },
      delete: () => { mode = 'delete'; return chain; },
      insert: (input: Row | Row[]) => {
        inserted = (Array.isArray(input) ? input : [input]).map((row) => ({
          id: `${table}-${++counter}`, created_at: `2026-12-13T10:00:${String(counter).padStart(2, '0')}Z`, ...row,
        }));
        list().push(...inserted);
        return chain;
      },
      single: async () => ({ data: (result().data as Row[] | null)?.[0] ?? null, error: null }),
      maybeSingle: async () => ({ data: (result().data as Row[] | null)?.[0] ?? null, error: null }),
      then: (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) => Promise.resolve(result()).then(resolve, reject),
    };
    return chain;
  };
  const rpc = async (name: string, args: { p_recipe: string }) => (name === 'pictures_in_use'
    ? { data: inUse[args.p_recipe] ?? [], error: null }
    : { data: null, error: { message: `no function ${name}` } });
  const supabase = {
    from,
    rpc,
    auth: { admin: { getUserById: async (id: string) => ({ data: { user: { id, email: `${id}@example.test`, email_confirmed_at: '2026-01-01T00:00:00Z' } }, error: null }) } },
  };
  return { supabase, tables };
}

vi.mock('./_lib/supabase.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('./_lib/supabase.js')>();
  return {
    ...real,
    getUserId: () => h.userId(),
    getServerSupabase: () => h.db.supabase,
    getSettings: async () => ({ gemini_model: real.DEFAULT_MODEL, task_models: {}, temperature_unit: 'C' as const }),
  };
});
vi.mock('./_lib/sketch.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('./_lib/sketch.js')>(),
  readSketchModel: () => h.model(),
  readSketchStyle: async () => 'cezanne',
}));
vi.mock('./_lib/gemini.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('./_lib/gemini.js')>(),
  getGeminiClient: () => ({
    batches: { create: (params: unknown) => h.create(params) },
    models: { generateContent: (params: unknown) => h.generateContent(params) },
  }),
  insertGeminiLog: vi.fn(),
}));
vi.mock('./_lib/scenes.js', () => ({
  writeScene: (s: unknown, input: Row) => h.writeScene(s, input),
  writeSurprise: (s: unknown, input: Row) => h.writeSurprise(s, input),
}));
vi.mock('./_lib/rateLimit.js', () => ({ checkRateLimit: () => h.allowed() }));
vi.mock('./_lib/sentry.js', () => ({ captureException: vi.fn() }));

import handler from './account';

function call(method: 'GET' | 'POST', query: Record<string, string>, body?: unknown) {
  const res = {
    statusCode: 0,
    body: undefined as unknown,
    setHeader: vi.fn(),
    status(code: number) { this.statusCode = code; return this; },
    json(payload: unknown) { this.body = payload; return this; },
    end() { return this; },
  };
  const req = { method, query, headers: { authorization: 'Bearer t' }, body };
  return handler(req as unknown as VercelRequest, res as unknown as VercelResponse).then(() => res);
}

const recipe = (id: string, fields: Row = {}): Row => ({
  id, user_id: 'owner', title: `Recipe ${id.slice(-1)}`, image_url: null, cover_shows_dish: null,
  dish_look: 'A golden tart.', sketch_ingredients: null, painting_over_photo: null,
  created_at: `2026-12-0${id.slice(-1)}T10:00:00Z`, ...fields,
});
const picture = (sceneId: string, style: string): Row => ({ id: `pic-${sceneId.slice(-1)}-${style}`, scene_id: sceneId, style, variant: null, url: `https://x/${style}.png`, prompt: 'P' });

beforeEach(() => {
  vi.clearAllMocks();
  process.env.ADMIN_USER_ID = ADMIN;
  h.db = fakeDatabase({
    recipes: [
      recipe(R1),
      recipe(R2, { image_url: 'https://x/photo.jpg', cover_shows_dish: true, painting_over_photo: true }),
      recipe(R3, { image_url: 'https://x/photo.jpg', cover_shows_dish: true, painting_over_photo: false }),
      recipe(R4, { dish_look: null }),
      recipe(R5),
    ],
    recipe_scenes: [
      { id: LEGACY, recipe_id: R2, scene: '', title_en: 'Earlier picture', title_de: 'Früheres Bild', direction: null, kind: 'legacy', created_by: null, created_at: '2026-12-01T10:00:00Z' },
      { id: SEEN, recipe_id: R5, scene: 'A tart on a windowsill.', title_en: 'Windowsill', title_de: 'Fensterbank', direction: 'from above', kind: 'scene', created_by: null, created_at: '2026-12-05T10:00:00Z' },
    ],
    scene_pictures: [
      picture(LEGACY, 'marker'),
      ...ALL.filter((s) => s !== 'surprise').map((s) => picture(SEEN, s)),
    ],
    picture_jobs: [],
  }, {
    // The earlier drawing is what R2's owner sees until its new scene has a picture.
    [R2]: [{ scene_id: LEGACY, picture_id: picture(LEGACY, 'marker').id }],
    [R5]: [{ scene_id: SEEN, picture_id: picture(SEEN, 'cezanne').id }],
  });
  h.userId.mockResolvedValue(ADMIN);
  h.model.mockResolvedValue('image-model');
  h.writeScene.mockImplementation(async (_s: unknown, input: Row) => ({
    scene: `A scene of ${String(input.title)}.`, title_en: 'In the garden', title_de: 'Im Garten', direction: 'from the side',
  }));
  h.writeSurprise.mockResolvedValue('A tart as a small town.');
  let batches = 0;
  h.create.mockImplementation(async () => ({ name: `batches/${++batches}` }));
  h.allowed.mockResolvedValue({ allowed: true, limit: 100 });
});

const sceneOf = (recipeId: string) => (h.db.tables.recipe_scenes as Row[]).find((s) => s.recipe_id === recipeId && s.kind === 'scene');
const jobsOf = (sceneId: unknown) => (h.db.tables.picture_jobs as Row[]).filter((j) => j.scene_id === sceneId);
type BatchCall = { model: string; src: { metadata: { job_id: string } }[] };

describe('GET /api/account?tab=sketches', () => {
  it('counts the recipes without a scene, the scenes lacking a style, and the jobs, calling no AI', async () => {
    const res = await call('GET', { tab: 'sketches' });
    expect(res.statusCode).toBe(200);
    // R1 and R2; R2's earlier drawing is seen, but an earlier scene is not given new styles.
    expect(res.body).toEqual({ model: 'image-model', style: 'cezanne', candidates: 2, missing: 1, waiting: 0, failed: 0 });
    expect(h.writeScene).not.toHaveBeenCalled();
    expect(h.create).not.toHaveBeenCalled();
  });

  it('does not count a style that is waiting, or failed and still to be sent again', async () => {
    h.db.tables.picture_jobs.push({ id: 'j1', scene_id: SEEN, style: 'surprise', status: 'waiting', tries: 1, prompt: 'P' });
    expect((await call('GET', { tab: 'sketches' })).body).toMatchObject({ missing: 0, waiting: 1, failed: 0 });
    Object.assign(h.db.tables.picture_jobs[0], { status: 'failed', tries: 2 });
    expect((await call('GET', { tab: 'sketches' })).body).toMatchObject({ missing: 0, waiting: 0, failed: 1 });
    // Failed three times: it is missing again, for the admin to send once more.
    Object.assign(h.db.tables.picture_jobs[0], { tries: 3 });
    expect((await call('GET', { tab: 'sketches' })).body).toMatchObject({ missing: 1, failed: 1 });
  });

  it('is the admin\'s alone', async () => {
    h.userId.mockResolvedValue('someone-else');
    expect((await call('GET', { tab: 'sketches' })).statusCode).toBe(403);
  });
});

describe('POST /api/account?action=sketches', () => {
  it('queues seven jobs per candidate in one batch and paints nothing at once', async () => {
    const res = await call('POST', { action: 'sketches' }, {});
    expect(res.statusCode).toBe(200);

    for (const id of [R1, R2]) {
      const scene = sceneOf(id);
      // The owner's default: nobody's scene, nobody's choice.
      expect(scene, id).toMatchObject({ kind: 'scene', created_by: null, title_en: 'In the garden', direction: 'from the side' });
      const jobs = jobsOf(scene!.id);
      expect(jobs.map((j) => j.style).sort()).toEqual([...ALL].sort());
      expect(jobs.every((j) => j.status === 'waiting' && j.choose_for === null && j.tries === 1)).toBe(true);
      // One batch per scene, with all seven.
      const names = new Set(jobs.map((j) => j.batch_name));
      expect(names.size).toBe(1);
      const sent = h.create.mock.calls.map(([p]) => p as BatchCall).find((p) => p.src.some((s) => s.metadata.job_id === jobs[0].id));
      expect(sent?.src).toHaveLength(7);
      expect(sent?.model).toBe('image-model');
    }
    expect(h.writeScene).toHaveBeenCalledTimes(2);
    expect(h.writeScene).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ recipeId: R1, dishLook: 'A golden tart.', userId: null }));
    expect(h.generateContent).not.toHaveBeenCalled();
    expect(h.db.tables.scene_pictures).toHaveLength(7);
    expect(h.allowed).not.toHaveBeenCalled();
    // A photo of the dish and a recipe with nothing to paint from are left alone.
    expect(sceneOf(R3)).toBeUndefined();
    expect(sceneOf(R4)).toBeUndefined();
  });

  it('queues the style a seen scene lacks, Surprise me with its own text', async () => {
    const res = await call('POST', { action: 'sketches' }, {});
    const jobs = jobsOf(SEEN);
    expect(jobs).toEqual([expect.objectContaining({ style: 'surprise', status: 'waiting', choose_for: null, prompt: expect.stringContaining('A tart as a small town.') })]);
    const sent = h.create.mock.calls.map(([p]) => p as BatchCall).find((p) => p.src.some((s) => s.metadata.job_id === jobs[0].id));
    expect(sent?.src).toHaveLength(1);
    expect(h.writeSurprise).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ recipeId: R5, userId: null }));
    // The earlier drawing R2's owner sees is not given new styles.
    expect(jobsOf(LEGACY)).toEqual([]);
    expect(res.body).toEqual({
      results: [
        expect.objectContaining({ id: R1, title: 'Recipe 1', outcome: 'queued' }),
        expect.objectContaining({ id: R2, title: 'Recipe 2', outcome: 'queued' }),
        expect.objectContaining({ id: SEEN, title: 'Recipe 5', outcome: 'queued' }),
      ],
      remaining: 0,
    });
    expect((await call('GET', { tab: 'sketches' })).body).toMatchObject({ candidates: 0, missing: 0, waiting: 15, failed: 0 });
  });

  it('takes a few per request, oldest first, and leaves out what the run skips', async () => {
    let res = await call('POST', { action: 'sketches' }, { limit: 1 });
    expect(res.body).toEqual({ results: [expect.objectContaining({ id: R1, outcome: 'queued' })], remaining: 2 });
    h.db.tables.recipe_scenes = h.db.tables.recipe_scenes.filter((s) => s.recipe_id !== R1);
    res = await call('POST', { action: 'sketches' }, { limit: 1, skip: [R1] });
    expect(res.body).toEqual({ results: [expect.objectContaining({ id: R2, outcome: 'queued' })], remaining: 1 });
    res = await call('POST', { action: 'sketches' }, { limit: 2, skip: [R1, SEEN] });
    expect(res.body).toEqual({ results: [], remaining: 0 });
  });

  it('says which failed, and leaves no scene without a picture to come', async () => {
    h.writeScene.mockRejectedValueOnce(new Error('The scene could not be written.'));
    const res = await call('POST', { action: 'sketches' }, { limit: 1 });
    expect(res.body).toEqual({ results: [{ id: R1, title: 'Recipe 1', outcome: 'failed', error: 'The scene could not be written.' }], remaining: 2 });
    expect(sceneOf(R1)).toBeUndefined();
  });

  it('keeps the scene when the batch is refused: its jobs are sent again with the next one', async () => {
    h.create.mockRejectedValueOnce(new Error('Billing required'));
    const res = await call('POST', { action: 'sketches' }, { limit: 1 });
    expect(res.body).toEqual({ results: [expect.objectContaining({ id: R1, outcome: 'failed' })], remaining: 2 });
    const jobs = jobsOf(sceneOf(R1)!.id);
    expect(jobs).toHaveLength(7);
    expect(jobs.every((j) => j.status === 'failed' && j.tries === 1)).toBe(true);
  });

  it('refuses a request it cannot do, before any AI call', async () => {
    for (const body of [{ limit: 11 }, { limit: 0 }, { skip: ['not-a-uuid'] }, { limit: 1, model: 'x' }]) {
      expect((await call('POST', { action: 'sketches' }, body)).statusCode, JSON.stringify(body)).toBe(400);
    }
    h.model.mockResolvedValue(null);
    expect((await call('POST', { action: 'sketches' }, {})).statusCode).toBe(409);
    h.userId.mockResolvedValue('someone-else');
    expect((await call('POST', { action: 'sketches' }, {})).statusCode).toBe(403);
    expect(h.writeScene).not.toHaveBeenCalled();
    expect(h.create).not.toHaveBeenCalled();
  });
});
