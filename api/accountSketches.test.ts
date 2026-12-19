import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';

/**
 * The admin's pictures backfill (migration 0093): GET /api/account?tab=sketches
 * counts what is left, POST ?action=sketches does a few of it. A recipe that
 * shows a painting and has no scene of its own gets one, and every style of it
 * is queued for Gemini's Batch mode; nothing is painted at once, and nothing
 * is taken from anyone's allowance. A scene of its own that lacks a style
 * (no picture and no job waiting for it) has it sent again: its failed job
 * while that may still be tried, else a new one. A step in which Batch mode
 * refused every batch says so, and the card's run stops there.
 */

const ADMIN = '00000000-0000-4000-8000-00000000000a';
// Oldest first: the backfill takes recipes in the order they were saved.
const R1 = '11111111-1111-4111-8111-000000000001'; // no photo, no scene yet
const R2 = '11111111-1111-4111-8111-000000000002'; // the owner chose its earlier drawing over the photo
const R3 = '11111111-1111-4111-8111-000000000003'; // a photo of the dish: not the backfill's
const R4 = '11111111-1111-4111-8111-000000000004'; // no description of the dish to paint from
const R5 = '11111111-1111-4111-8111-000000000005'; // has a scene of its own, lacking Creative
const LEGACY = '22222222-2222-4222-8222-000000000002';
const SEEN = '22222222-2222-4222-8222-000000000005';
const ORPHAN = '22222222-2222-4222-8222-000000000006';
const UNSEEN = '22222222-2222-4222-8222-000000000007';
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

/** Just enough of PostgREST for the backfill: filters, pages, head counts, writes. */
function fakeDatabase(tables: Record<string, Row[]>, missingColumns: string[] = []) {
  let counter = 0;
  const from = (table: string) => {
    const filters: ((r: Row) => boolean)[] = [];
    let mode: 'select' | 'update' | 'delete' = 'select';
    let values: Row = {};
    let inserted: Row[] | null = null;
    let head = false;
    let window: [number, number] | null = null;
    let max = Infinity;
    let missing: string | undefined;
    const list = () => (tables[table] ??= []);
    const result = () => {
      if (missing) return { data: null, error: { code: '42703', message: `column ${table}.${missing} does not exist` } };
      if (inserted) return { data: inserted, error: null };
      const hit = list().filter((r) => filters.every((f) => f(r)));
      if (mode === 'update') { for (const r of hit) Object.assign(r, values); return { data: hit, error: null }; }
      if (mode === 'delete') { tables[table] = list().filter((r) => !hit.includes(r)); return { data: hit, error: null }; }
      if (head) return { data: null, count: hit.length, error: null };
      const rows = window ? hit.slice(window[0], window[1] + 1) : hit;
      return { data: rows.slice(0, max).map((r) => ({ ...r })), error: null };
    };
    const chain = {
      select: (columns?: string, opts?: { head?: boolean }) => {
        if (opts?.head) head = true;
        missing = missingColumns.find((c) => columns?.includes(c));
        return chain;
      },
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
      gte: (c: string, v: string) => { filters.push((r) => r[c] != null && String(r[c]) >= v); return chain; },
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
  // Who sees which scene does not matter to the backfill: no function is called.
  const rpc = async (name: string) => ({ data: null, error: { message: `no function ${name}` } });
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
  dish_look: 'A golden tart.', sketch_ingredients: null, tags: ['Baking'], painting_over_photo: null,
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
    // R1 and R2, and R5's scene; R2's earlier drawing is not given new styles.
    expect(res.body).toEqual({
      model: 'image-model', style: 'cezanne', candidates: 2, missing: 1, waiting: 0, failed: 0,
      arrived: 0, timed: 0, averageSeconds: null,
    });
    expect(h.writeScene).not.toHaveBeenCalled();
    expect(h.create).not.toHaveBeenCalled();
  });

  it('counts a style as lacking until a picture or a job waiting for it brings it', async () => {
    h.db.tables.picture_jobs.push({ id: 'j1', scene_id: SEEN, style: 'surprise', status: 'waiting', tries: 1, prompt: 'P' });
    expect((await call('GET', { tab: 'sketches' })).body).toMatchObject({ missing: 0, waiting: 1, failed: 0 });
    // Failed: still lacking, sent again by the next run (and by any batch before it).
    Object.assign(h.db.tables.picture_jobs[0], { status: 'failed', tries: 2 });
    expect((await call('GET', { tab: 'sketches' })).body).toMatchObject({ missing: 1, waiting: 0, failed: 1 });
    // Failed three times: still lacking, for a new job.
    Object.assign(h.db.tables.picture_jobs[0], { tries: 3 });
    expect((await call('GET', { tab: 'sketches' })).body).toMatchObject({ missing: 1, failed: 1 });
    h.db.tables.scene_pictures.push(picture(SEEN, 'surprise'));
    expect((await call('GET', { tab: 'sketches' })).body).toMatchObject({ missing: 0, failed: 1 });
  });

  it('counts a scene nobody sees, and one left without any job, as lacking its styles', async () => {
    h.db.tables.recipe_scenes.push(
      // The function stopped between writing R1's scene and queueing it.
      { id: ORPHAN, recipe_id: R1, scene: 'A tart in the rain.', title_en: 'Rain', title_de: 'Regen', direction: 'from below', kind: 'scene', created_by: null, created_at: '2026-12-06T10:00:00Z' },
      // A connected account's scene that nobody has chosen, with one picture.
      { id: UNSEEN, recipe_id: R5, scene: 'A tart on a boat.', title_en: 'Boat', title_de: 'Boot', direction: 'from the side', kind: 'scene', created_by: 'friend', created_at: '2026-12-07T10:00:00Z' },
    );
    h.db.tables.scene_pictures.push(picture(UNSEEN, 'baroque'));
    // R1 has a scene of its own now: no longer a recipe without one.
    expect((await call('GET', { tab: 'sketches' })).body).toMatchObject({ candidates: 1, missing: 3 });
  });

  describe('Batch mode over the last 7 days', () => {
    const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();
    const done = (id: string, collectedHoursAgo: number, tookHours: number | null): Row => ({
      id, scene_id: SEEN, style: 'surprise', status: 'done', tries: 1, prompt: 'P',
      requested_at: ago(collectedHoursAgo + 5),
      finished_at: tookHours === null ? null : ago(collectedHoursAgo + 5 - tookHours),
      collected_at: ago(collectedHoursAgo),
    });
    const jobs = () => [
      done('j1', 24, 2),
      done('j2', 48, 4),
      // Collected before 0094, or Gemini reported no time: arrived, not timed.
      done('j3', 24, null),
      // Ten days ago: outside the window.
      done('j4', 240, 1),
      { id: 'j5', scene_id: SEEN, style: 'pop', status: 'failed', tries: 3, prompt: 'P', requested_at: ago(30), collected_at: ago(24), finished_at: null },
    ];

    it('counts what arrived and how long Gemini took on average, from order to finish', async () => {
      h.db.tables.picture_jobs.push(...jobs());
      expect((await call('GET', { tab: 'sketches' })).body).toMatchObject({ arrived: 3, timed: 2, averageSeconds: 3 * 3600, failed: 1, waiting: 0 });
    });

    it('still answers, without the times, before migration 0094', async () => {
      h.db = fakeDatabase({ ...h.db.tables, picture_jobs: jobs() }, ['finished_at']);
      const res = await call('GET', { tab: 'sketches' });
      expect(res.statusCode).toBe(200);
      expect(res.body).toMatchObject({ arrived: 3, timed: 0, averageSeconds: null, failed: 1 });
    });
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
    expect(h.writeScene).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ recipeId: R1, dishLook: 'A golden tart.', tags: ['Baking'], userId: null }));
    expect(h.generateContent).not.toHaveBeenCalled();
    expect(h.db.tables.scene_pictures).toHaveLength(7);
    expect(h.allowed).not.toHaveBeenCalled();
    // A photo of the dish and a recipe with nothing to paint from are left alone.
    expect(sceneOf(R3)).toBeUndefined();
    expect(sceneOf(R4)).toBeUndefined();
  });

  it('queues the style a scene lacks, Creative with its own text', async () => {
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
    // Every batch of the step was refused: said, so the card's run stops.
    expect(res.body).toEqual({
      results: [{ id: R1, title: 'Recipe 1', outcome: 'failed', error: 'Billing required' }],
      remaining: 2,
      refused: 'Billing required',
    });
    const jobs = jobsOf(sceneOf(R1)!.id);
    expect(jobs).toHaveLength(7);
    expect(jobs.every((j) => j.status === 'failed' && j.tries === 1)).toBe(true);
  });

  it('says a step whose every batch Batch mode refused, and sends nothing twice once it accepts again', async () => {
    h.create.mockRejectedValue(new Error('Billing required'));
    let res = await call('POST', { action: 'sketches' }, {});
    expect(res.statusCode).toBe(200);
    expect(res.body).toMatchObject({ refused: 'Billing required', remaining: 0 });
    expect((res.body as { results: Row[] }).results.map((r) => [r.id, r.outcome])).toEqual([[R1, 'failed'], [R2, 'failed'], [SEEN, 'failed']]);
    // Each refused batch also carried the failed jobs before it: R1's were sent three times.
    const r1 = sceneOf(R1)!.id;
    const r2 = sceneOf(R2)!.id;
    expect(jobsOf(r1).every((j) => j.status === 'failed' && j.tries === 3)).toBe(true);
    expect(jobsOf(r2).every((j) => j.status === 'failed' && j.tries === 2)).toBe(true);
    expect(h.writeScene).toHaveBeenCalledTimes(2);

    // Nothing is stranded: every scene of its own still lacks its styles.
    expect((await call('GET', { tab: 'sketches' })).body).toMatchObject({ candidates: 0, missing: 3, waiting: 0, failed: 15 });

    let batches = 0;
    h.create.mockImplementation(async () => ({ name: `batches/ok-${++batches}` }));
    res = await call('POST', { action: 'sketches' }, {});
    expect(res.body).toEqual({
      results: expect.arrayContaining([
        expect.objectContaining({ id: SEEN, outcome: 'queued' }),
        expect.objectContaining({ id: r1, outcome: 'queued' }),
        expect.objectContaining({ id: r2, outcome: 'queued' }),
      ]),
      remaining: 0,
    });
    // No new scene was written for a recipe that has one.
    expect(h.writeScene).toHaveBeenCalledTimes(2);
    for (const sceneId of [SEEN, r1, r2]) {
      const jobs = jobsOf(sceneId);
      const styles = sceneId === SEEN ? ['surprise'] : ALL;
      for (const style of styles) {
        // One job on its way per style, never a job sent again beside a new one.
        expect(jobs.filter((j) => j.style === style && j.status === 'waiting'), `${sceneId} ${style}`).toHaveLength(1);
      }
    }
    // R1's were tried out: new jobs, the old ones left as they were.
    expect(jobsOf(r1)).toHaveLength(14);
    expect(jobsOf(r1).filter((j) => j.status === 'waiting').every((j) => j.tries === 1)).toBe(true);
    // R2's and Creative of R5 could still be tried: the same jobs went out again.
    expect(jobsOf(r2)).toHaveLength(7);
    expect(jobsOf(r2).every((j) => j.status === 'waiting' && j.tries === 3)).toBe(true);
    expect(jobsOf(SEEN)).toHaveLength(1);
    expect((await call('GET', { tab: 'sketches' })).body).toMatchObject({ candidates: 0, missing: 0, waiting: 15, failed: 7 });
  });

  it('queues every style of a scene left without any job, without writing another scene', async () => {
    h.db.tables.recipe_scenes.push({ id: ORPHAN, recipe_id: R1, scene: 'A tart in the rain.', title_en: 'Rain', title_de: 'Regen', direction: 'from below', kind: 'scene', created_by: null, created_at: '2026-12-06T10:00:00Z' });
    const res = await call('POST', { action: 'sketches' }, {});
    expect(res.body).toEqual({
      results: [
        expect.objectContaining({ id: R2, outcome: 'queued' }),
        expect.objectContaining({ id: SEEN, outcome: 'queued' }),
        expect.objectContaining({ id: ORPHAN, outcome: 'queued' }),
      ],
      remaining: 0,
    });
    expect(h.writeScene).toHaveBeenCalledTimes(1);
    expect(h.writeScene).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ recipeId: R2 }));
    expect((h.db.tables.recipe_scenes as Row[]).filter((s) => s.recipe_id === R1)).toHaveLength(1);
    expect(jobsOf(ORPHAN).map((j) => j.style).sort()).toEqual([...ALL].sort());
    expect(jobsOf(ORPHAN).every((j) => j.status === 'waiting')).toBe(true);
  });

  it('leaves a scene that is still being created to createScene, and takes it once it is older than that', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-12-13T12:00:00Z'));
      // createScene wrote R1's scene a minute ago and is still painting it: no picture, no job yet.
      h.db.tables.recipe_scenes.push({ id: ORPHAN, recipe_id: R1, scene: 'A tart in the rain.', title_en: 'Rain', title_de: 'Regen', direction: 'from below', kind: 'scene', created_by: null, created_at: '2026-12-13T11:59:00Z' });
      // Neither counted (R5's scene lacks Creative) nor queued.
      expect((await call('GET', { tab: 'sketches' })).body).toMatchObject({ candidates: 1, missing: 1 });
      let res = await call('POST', { action: 'sketches' }, {});
      expect((res.body as { results: Row[] }).results.map((r) => r.id)).toEqual([R2, SEEN]);
      expect(jobsOf(ORPHAN)).toHaveLength(0);

      // Ten minutes on, a scene still without a job was stranded: the backfill's.
      vi.setSystemTime(new Date('2026-12-13T12:10:00Z'));
      expect((await call('GET', { tab: 'sketches' })).body).toMatchObject({ candidates: 0, missing: 1 });
      res = await call('POST', { action: 'sketches' }, {});
      expect(res.body).toEqual({ results: [expect.objectContaining({ id: ORPHAN, outcome: 'queued' })], remaining: 0 });
      expect(jobsOf(ORPHAN).map((j) => j.style).sort()).toEqual([...ALL].sort());
    } finally {
      vi.useRealTimers();
    }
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
