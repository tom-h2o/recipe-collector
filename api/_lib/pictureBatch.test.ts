import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { GoogleGenAI } from '@google/genai';
import type { SupabaseClient } from '@supabase/supabase-js';

vi.mock('./sentry.js', () => ({ captureException: vi.fn() }));
vi.mock('./scenes.js', () => ({ writeScene: vi.fn(), writeSurprise: vi.fn(async () => 'A pizza as a small town.') }));
vi.mock('./supabase.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('./supabase.js')>(),
  userCanReadRecipe: vi.fn(async () => true),
}));

import { userCanReadRecipe } from './supabase.js';
import { collectBatches, queueStyles } from './pictureBatch';
import type { SceneRow } from './painting';

const PNG_BASE64 = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]).toString('base64');
type Row = Record<string, unknown>;

/** Just enough of the tables and the bucket for the batch. */
function fakeDatabase(tables: Record<string, Row[]>) {
  const logs: Row[] = [];
  let counter = 0;
  const from = (table: string) => {
    const filters: ((r: Row) => boolean)[] = [];
    let update: Row | null = null;
    let inserted: Row[] = [];
    let max = Infinity;
    const rows = () => (tables[table] ?? []).filter((r) => filters.every((f) => f(r))).slice(0, max);
    const run = () => {
      const hit = rows();
      if (update) for (const r of hit) Object.assign(r, update);
      return hit;
    };
    const chain = {
      select: () => chain,
      eq: (col: string, v: unknown) => { filters.push((r) => r[col] === v); return chain; },
      in: (col: string, v: unknown[]) => { filters.push((r) => v.includes(r[col])); return chain; },
      is: (col: string, v: unknown) => { filters.push((r) => (r[col] ?? null) === v); return chain; },
      lt: (col: string, v: number | string) => { filters.push((r) => String(r[col]) < String(v)); return chain; },
      limit: (n: number) => { max = n; return chain; },
      order: () => chain,
      update: (values: Row) => { update = values; return chain; },
      insert: (input: Row | Row[]) => {
        const list = Array.isArray(input) ? input : [input];
        if (table === 'gemini_logs') { logs.push(...list); return Promise.resolve({ error: null }); }
        inserted = list.map((row) => ({ id: `${table}-${++counter}`, created_at: '2026-12-13T10:00:00Z', ...row }));
        (tables[table] ??= []).push(...inserted);
        return chain;
      },
      single: async () => ({ data: inserted[0] ?? rows()[0] ?? null, error: null }),
      maybeSingle: async () => ({ data: rows()[0] ?? null, error: null }),
      then: (resolve: (v: unknown) => unknown) => Promise.resolve({ data: inserted.length ? inserted : run(), error: null }).then(resolve),
    };
    return chain;
  };
  const supabase = {
    from,
    storage: {
      from: () => ({
        upload: async () => ({ error: null }),
        getPublicUrl: (path: string) => ({ data: { publicUrl: `https://proj/${path}` } }),
        remove: async () => ({ error: null }),
      }),
    },
  };
  return { supabase: supabase as unknown as SupabaseClient, tables, logs };
}

const MODEL = 'gemini-image-1';
const scene: SceneRow = { id: 's1', recipe_id: 'r1', scene: 'A pizza on a windowsill.', direction: null, kind: 'scene' };
const recipe = { id: 'r1', title: 'Pizza', dish_look: 'A round pizza.', sketch_ingredients: null };
const job = (fields: Row = {}): Row => ({
  id: 'j1', scene_id: 's1', style: 'baroque', variant: null, prompt: 'P', batch_name: 'batches/a', status: 'waiting',
  tries: 1, error: null, choose_for: null, requested_at: new Date().toISOString(), collected_at: null, ...fields,
});
const sceneRow = { id: 's1', recipe_id: 'r1', scene: 'x', direction: null, kind: 'scene' };

function batchClient(opts: { state?: string; responses?: unknown[]; createError?: Error; getBatches?: Record<string, { state: string; responses?: unknown[] }>; times?: Row } = {}) {
  const create = vi.fn(async (params: unknown) => {
    void params;
    if (opts.createError) throw opts.createError;
    return { name: 'batches/new' };
  });
  const get = vi.fn(async ({ name }: { name: string }) => {
    const by = opts.getBatches?.[name];
    return { name, model: `models/${MODEL}`, state: by?.state ?? opts.state ?? 'JOB_STATE_RUNNING', dest: { inlinedResponses: by?.responses ?? opts.responses ?? [] }, ...opts.times };
  });
  return { client: { batches: { create, get } } as unknown as GoogleGenAI, create, get };
}
const picture = (jobId: string) => ({ metadata: { job_id: jobId }, response: { modelVersion: 'img-1', candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: PNG_BASE64 } }] } }] } });
const refused = (jobId: string) => ({ metadata: { job_id: jobId }, error: { code: 3, message: 'blocked' } });

beforeEach(() => {
  vi.mocked(userCanReadRecipe).mockReset();
  vi.mocked(userCanReadRecipe).mockResolvedValue(true);
});

describe('queueStyles', () => {
  const six = ['baroque', 'impressionism', 'cubism', 'pop', 'modern', 'surprise'] as const;

  it('queues six styles as six jobs in one batch, each with its own job_id', async () => {
    const db = fakeDatabase({ recipes: [{ ...recipe }], picture_jobs: [] });
    const { client, create } = batchClient();
    const out = await queueStyles(db.supabase, { scene, styles: [...six], model: MODEL, userId: 'u1', client });
    expect(out).toEqual({ batchName: 'batches/new', queued: 6, error: null });
    expect(create).toHaveBeenCalledTimes(1);
    const call = create.mock.calls[0][0] as { model: string; src: { metadata: { job_id: string }; config: { imageConfig: unknown } }[]; config: { displayName: string } };
    expect(call.model).toBe(MODEL);
    expect(call.src).toHaveLength(6);
    expect(new Set(call.src.map((r) => r.metadata.job_id)).size).toBe(6);
    expect(call.src[0].config.imageConfig).toEqual({ aspectRatio: '4:3', imageSize: '1K' });
    expect(call.config.displayName).toMatch(/^pictures-/);
    const jobs = db.tables.picture_jobs;
    expect(jobs.map((j) => j.style)).toEqual([...six]);
    expect(jobs.every((j) => j.batch_name === 'batches/new' && j.status === 'waiting' && j.tries === 1 && j.choose_for === 'u1')).toBe(true);
    expect(call.src.map((r) => r.metadata.job_id)).toEqual(jobs.map((j) => j.id));
  });

  it('sends a failed job again while it has been tried fewer than three times, and not after', async () => {
    const db = fakeDatabase({
      recipes: [{ ...recipe }],
      picture_jobs: [job({ id: 'again', status: 'failed', tries: 1, style: 'cubism' }), job({ id: 'never', status: 'failed', tries: 3, style: 'pop' })],
    });
    const { client, create } = batchClient();
    await queueStyles(db.supabase, { scene, styles: ['baroque'], model: MODEL, userId: null, client });
    const ids = (create.mock.calls[0][0] as { src: { metadata: { job_id: string } }[] }).src.map((r) => r.metadata.job_id);
    expect(ids).toContain('again');
    expect(ids).not.toContain('never');
    expect(db.tables.picture_jobs.find((j) => j.id === 'again')).toMatchObject({ status: 'waiting', tries: 2, batch_name: 'batches/new' });
    expect(db.tables.picture_jobs.find((j) => j.id === 'never')).toMatchObject({ status: 'failed', tries: 3 });
  });

  it('marks every job failed with the reason when the batch is refused, and does not throw', async () => {
    const db = fakeDatabase({ recipes: [{ ...recipe }], picture_jobs: [] });
    const { client } = batchClient({ createError: new Error('quota exhausted') });
    const out = await queueStyles(db.supabase, { scene, styles: ['baroque', 'pop'], model: MODEL, userId: null, client });
    expect(out).toEqual({ batchName: null, queued: 0, error: 'quota exhausted' });
    expect(db.tables.picture_jobs).toHaveLength(2);
    for (const j of db.tables.picture_jobs) expect(j).toMatchObject({ status: 'failed', error: 'quota exhausted', tries: 1 });
  });

  it('skips a style whose prompt cannot be made and queues the others', async () => {
    const db = fakeDatabase({ recipes: [{ ...recipe }], picture_jobs: [] });
    const { writeSurprise } = await import('./scenes.js');
    vi.mocked(writeSurprise).mockRejectedValueOnce(new Error('model down'));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { client, create } = batchClient();
    const out = await queueStyles(db.supabase, { scene, styles: ['baroque', 'surprise', 'pop'], model: MODEL, userId: null, client });
    expect(out.queued).toBe(2);
    expect(db.tables.picture_jobs.map((j) => j.style)).toEqual(['baroque', 'pop']);
    expect((create.mock.calls[0][0] as { src: unknown[] }).src).toHaveLength(2);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('adds at most 50 failed jobs to a batch', async () => {
    const failed = Array.from({ length: 70 }, (_, i) => job({ id: `f${i}`, scene_id: `other-${i}`, status: 'failed', tries: 1 }));
    const db = fakeDatabase({ recipes: [{ ...recipe }], picture_jobs: failed });
    const { client, create } = batchClient();
    await queueStyles(db.supabase, { scene, styles: [], model: MODEL, userId: null, client });
    expect((create.mock.calls[0][0] as { src: unknown[] }).src).toHaveLength(50);
  });

  it('sends the scene\'s own failed jobs first, however many others have failed', async () => {
    const others = Array.from({ length: 60 }, (_, i) => job({ id: `f${i}`, scene_id: `other-${i}`, status: 'failed', tries: 1 }));
    const own = [job({ id: 'own-cubism', style: 'cubism', status: 'failed', tries: 2 }), job({ id: 'own-pop', style: 'pop', status: 'failed', tries: 1 })];
    const db = fakeDatabase({ recipes: [{ ...recipe }], picture_jobs: [...others, ...own] });
    const { client, create } = batchClient();
    await queueStyles(db.supabase, { scene, styles: [], model: MODEL, userId: null, client });
    const ids = (create.mock.calls[0][0] as { src: { metadata: { job_id: string } }[] }).src.map((r) => r.metadata.job_id);
    expect(ids).toHaveLength(50);
    expect(ids.slice(0, 2)).toEqual(['own-cubism', 'own-pop']);
  });

  it('never sends a style twice: not where it has a picture or a job waiting, not beside a new job, and one failed job per style', async () => {
    const db = fakeDatabase({
      recipes: [{ ...recipe }],
      scene_pictures: [{ id: 'p1', scene_id: 's1', style: 'cubism' }],
      picture_jobs: [
        job({ id: 'pictured', style: 'cubism', status: 'failed', tries: 1 }),
        job({ id: 'on-its-way', style: 'pop', status: 'waiting', tries: 1 }),
        job({ id: 'beside-waiting', style: 'pop', status: 'failed', tries: 1 }),
        job({ id: 'beside-new', style: 'baroque', status: 'failed', tries: 1 }),
        job({ id: 'modern-1', style: 'modern', status: 'failed', tries: 1 }),
        job({ id: 'modern-2', style: 'modern', status: 'failed', tries: 2 }),
        job({ id: 'elsewhere', scene_id: 's2', style: 'modern', status: 'failed', tries: 2 }),
      ],
    });
    const { client, create } = batchClient();
    // A caller asking for baroque although a failed job of it may still be tried.
    await queueStyles(db.supabase, { scene, styles: ['baroque'], model: MODEL, userId: null, client });
    const ids = (create.mock.calls[0][0] as { src: { metadata: { job_id: string } }[] }).src.map((r) => r.metadata.job_id);
    const fresh = db.tables.picture_jobs.find((j) => j.style === 'baroque' && j.tries === 1 && j.status === 'waiting' && j.id !== 'beside-new');
    expect(ids).toEqual([fresh?.id, 'modern-1', 'elsewhere']);
    // Left out for good: the style has its picture or its job.
    for (const id of ['pictured', 'beside-waiting', 'beside-new', 'modern-2']) {
      expect(db.tables.picture_jobs.find((j) => j.id === id), id).toMatchObject({ status: 'failed', tries: 3 });
    }
    expect(db.tables.picture_jobs.find((j) => j.id === 'on-its-way')).toMatchObject({ status: 'waiting', batch_name: 'batches/a' });
  });
});

describe('collectBatches', () => {
  const waiting = () => fakeDatabase({
    recipes: [{ ...recipe }],
    recipe_scenes: [{ ...sceneRow }],
    scene_pictures: [],
    picture_jobs: [job({ id: 'ok', style: 'baroque' }), job({ id: 'bad', style: 'pop' })],
  });

  it('stores a picture, fails the job whose answer was an error, and logs one row each', async () => {
    const db = waiting();
    const { client } = batchClient({ state: 'JOB_STATE_SUCCEEDED', responses: [picture('ok'), refused('bad')] });
    const out = await collectBatches(db.supabase, { client });
    expect(out).toEqual({ done: 1, failed: 1, waiting: 0 });
    expect(db.tables.scene_pictures).toHaveLength(1);
    expect(db.tables.scene_pictures[0]).toMatchObject({ scene_id: 's1', style: 'baroque' });
    expect(db.tables.picture_jobs.find((j) => j.id === 'ok')).toMatchObject({ status: 'done' });
    expect(db.tables.picture_jobs.find((j) => j.id === 'bad')).toMatchObject({ status: 'failed', error: 'blocked' });
    expect(db.logs.map((l) => [l.endpoint, l.status]).sort()).toEqual([['sketch-batch', 'error'], ['sketch-batch', 'success']]);
    // Nobody's allowance or activity: the job keeps who asked.
    expect(db.logs.every((l) => l.user_id === null && l.model === MODEL)).toBe(true);
  });

  it('stores one picture when two collections run at once on the same batch', async () => {
    const db = fakeDatabase({
      recipes: [{ ...recipe }], recipe_scenes: [{ ...sceneRow }], scene_pictures: [],
      picture_jobs: [job({ id: 'ok', style: 'baroque' })],
    });
    const { client } = batchClient({ state: 'JOB_STATE_SUCCEEDED', responses: [picture('ok')] });
    const [a, b] = await Promise.all([collectBatches(db.supabase, { client }), collectBatches(db.supabase, { client })]);
    expect(db.tables.scene_pictures).toHaveLength(1);
    expect(a.done + b.done).toBe(1);
    expect(db.logs).toHaveLength(1);
  });

  it('records when Gemini finished the batch on the pictures it stored', async () => {
    const db = waiting();
    const { client } = batchClient({ state: 'JOB_STATE_SUCCEEDED', responses: [picture('ok'), refused('bad')], times: { createTime: '2026-12-14T09:00:00Z', updateTime: '2026-12-14T11:30:00Z' } });
    await collectBatches(db.supabase, { client });
    expect(db.tables.picture_jobs.find((j) => j.id === 'ok')).toMatchObject({ status: 'done', finished_at: '2026-12-14T11:30:00.000Z' });
    // A failed picture has no time to count.
    expect(db.tables.picture_jobs.find((j) => j.id === 'bad')?.finished_at ?? null).toBeNull();
  });

  it('takes the batch\'s end time over its last update where Gemini reports one', async () => {
    const db = waiting();
    const { client } = batchClient({ state: 'JOB_STATE_SUCCEEDED', responses: [picture('ok')], times: { endTime: '2026-12-14T10:15:00Z', updateTime: '2026-12-14T11:30:00Z' } });
    await collectBatches(db.supabase, { client });
    expect(db.tables.picture_jobs.find((j) => j.id === 'ok')).toMatchObject({ finished_at: '2026-12-14T10:15:00.000Z' });
  });

  it('leaves the time empty when Gemini reports none or nonsense', async () => {
    const db = waiting();
    const { client } = batchClient({ state: 'JOB_STATE_SUCCEEDED', responses: [picture('ok')], times: { updateTime: 'soon' } });
    await collectBatches(db.supabase, { client });
    expect(db.tables.picture_jobs.find((j) => j.id === 'ok')).toMatchObject({ status: 'done' });
    expect(db.tables.picture_jobs.find((j) => j.id === 'ok')?.finished_at ?? null).toBeNull();
  });

  it('still collects when the time cannot be written (before migration 0094)', async () => {
    const db = waiting();
    const real = db.supabase.from.bind(db.supabase);
    const noColumn = { code: '42703', message: 'column picture_jobs.finished_at does not exist' };
    const old = {
      ...db.supabase,
      from: (t: string) => {
        const chain = real(t) as unknown as { update: (v: Row) => unknown };
        if (t !== 'picture_jobs') return chain;
        const update = chain.update.bind(chain);
        return { ...chain, update: (v: Row) => ('finished_at' in v ? { eq: () => ({ eq: () => ({ is: async () => ({ data: null, error: noColumn }) }) }) } : update(v)) };
      },
    } as unknown as SupabaseClient;
    const { client } = batchClient({ state: 'JOB_STATE_SUCCEEDED', responses: [picture('ok'), refused('bad')], times: { updateTime: '2026-12-14T11:30:00Z' } });
    expect(await collectBatches(old, { client })).toEqual({ done: 1, failed: 1, waiting: 0 });
    expect(db.tables.scene_pictures).toHaveLength(1);
  });

  it('a batch picture of a style painted meanwhile is discarded: no upload, job discarded, one log row, not counted as stored', async () => {
    const db = fakeDatabase({
      recipes: [{ ...recipe }], recipe_scenes: [{ ...sceneRow }],
      scene_pictures: [{ id: 'old', scene_id: 's1', style: 'baroque', variant: null }],
      picture_jobs: [job({ id: 'late', style: 'baroque' })],
    });
    const upload = vi.fn(async () => ({ error: null }));
    const spied = { ...db.supabase, storage: { from: () => ({ upload, getPublicUrl: () => ({ data: { publicUrl: 'x' } }), remove: async () => ({ error: null }) }) } } as unknown as SupabaseClient;
    const { client } = batchClient({ state: 'JOB_STATE_SUCCEEDED', responses: [picture('late')] });
    expect(await collectBatches(spied, { client })).toEqual({ done: 0, failed: 0, waiting: 0 });
    expect(upload).not.toHaveBeenCalled();
    expect(db.tables.scene_pictures).toHaveLength(1);
    expect(db.tables.picture_jobs[0]).toMatchObject({ status: 'discarded' });
    expect(db.logs).toHaveLength(1);
    expect(db.logs[0]).toMatchObject({ endpoint: 'sketch-batch', status: 'success', output: 'Discarded: painted meanwhile', error_message: null });
  });

  it('logs what the model sent and what was stored', async () => {
    const { default: sharp } = await import('sharp');
    const png = await sharp({ create: { width: 1152, height: 864, channels: 3, noise: { type: 'gaussian', mean: 128, sigma: 40 } } }).png().toBuffer();
    const big = { ...picture('ok'), response: { modelVersion: 'img-1', candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: png.toString('base64') } }] } }] } };
    const db = waiting();
    const { client } = batchClient({ state: 'JOB_STATE_SUCCEEDED', responses: [big, refused('bad')] });
    await collectBatches(db.supabase, { client });
    const ok = db.logs.find((l) => l.status === 'success');
    expect(ok?.output).toMatch(/^image\/png, \d+ KB \u2192 image\/jpeg, \d+ KB$/);
  });

  it('a batch picture of another variant of that style is still stored', async () => {
    const db = fakeDatabase({
      recipes: [{ ...recipe }], recipe_scenes: [{ ...sceneRow }],
      scene_pictures: [{ id: 'old', scene_id: 's1', style: 'pop', variant: 'frosting' }],
      picture_jobs: [job({ id: 'other', style: 'pop', variant: 'sculpture' })],
    });
    const { client } = batchClient({ state: 'JOB_STATE_SUCCEEDED', responses: [picture('other')] });
    expect(await collectBatches(db.supabase, { client })).toEqual({ done: 1, failed: 0, waiting: 0 });
    expect(db.tables.scene_pictures).toHaveLength(2);
  });

  it('before 0095 (check refuses discarded) the job stays done and nothing is stored', async () => {
    const db = fakeDatabase({
      recipes: [{ ...recipe }], recipe_scenes: [{ ...sceneRow }],
      scene_pictures: [{ id: 'old', scene_id: 's1', style: 'baroque', variant: null }],
      picture_jobs: [job({ id: 'late', style: 'baroque' })],
    });
    const real = db.supabase.from.bind(db.supabase);
    const old = {
      ...db.supabase,
      from: (t: string) => {
        const chain = real(t) as unknown as { update: (v: Row) => unknown };
        if (t !== 'picture_jobs') return chain;
        const update = chain.update.bind(chain);
        return { ...chain, update: (v: Row) => (v.status === 'discarded' ? { eq: async () => ({ data: null, error: { code: '23514', message: 'violates check constraint' } }) } : update(v)) };
      },
    } as unknown as SupabaseClient;
    const { client } = batchClient({ state: 'JOB_STATE_SUCCEEDED', responses: [picture('late')] });
    expect(await collectBatches(old, { client })).toEqual({ done: 0, failed: 0, waiting: 0 });
    expect(db.tables.picture_jobs[0]).toMatchObject({ status: 'done' });
    expect(db.tables.scene_pictures).toHaveLength(1);
  });

  it('sets a job failed when storing its picture fails', async () => {
    const db = waiting();
    const real = db.supabase.from.bind(db.supabase);
    const broken = { ...db.supabase, from: (t: string) => (t === 'scene_pictures' ? { select: () => ({ eq: () => ({ limit: async () => ({ data: null, error: new Error('disk full') }) }) }) } : real(t)) } as unknown as SupabaseClient;
    const { client } = batchClient({ state: 'JOB_STATE_SUCCEEDED', responses: [picture('ok'), refused('bad')] });
    expect(await collectBatches(broken, { client })).toEqual({ done: 0, failed: 2, waiting: 0 });
    expect(db.tables.picture_jobs.find((j) => j.id === 'ok')).toMatchObject({ status: 'failed', error: 'disk full' });
  });

  it('fails a job the batch gave no answer for, and an answer without a picture or a job id', async () => {
    const db = waiting();
    const { client } = batchClient({ state: 'JOB_STATE_SUCCEEDED', responses: [{ metadata: { job_id: 'ok' }, response: { candidates: [] } }, { response: {} }] });
    const out = await collectBatches(db.supabase, { client });
    expect(out).toEqual({ done: 0, failed: 2, waiting: 0 });
    expect(db.tables.picture_jobs.every((j) => j.status === 'failed' && typeof j.error === 'string')).toBe(true);
    expect(db.tables.scene_pictures).toHaveLength(0);
  });

  it.each(['JOB_STATE_EXPIRED', 'JOB_STATE_FAILED', 'JOB_STATE_CANCELLED'])('fails every job of a batch that is %s', async (state) => {
    const db = waiting();
    const { client } = batchClient({ state });
    const out = await collectBatches(db.supabase, { client });
    expect(out).toEqual({ done: 0, failed: 2, waiting: 0 });
    expect(db.tables.picture_jobs.every((j) => j.status === 'failed' && String(j.error).length > 0)).toBe(true);
    expect(db.logs).toHaveLength(2);
  });

  it('leaves a running batch waiting', async () => {
    const db = waiting();
    const { client } = batchClient({ state: 'JOB_STATE_RUNNING' });
    expect(await collectBatches(db.supabase, { client })).toEqual({ done: 0, failed: 0, waiting: 2 });
    expect(db.tables.picture_jobs.every((j) => j.status === 'waiting')).toBe(true);
  });

  it('reads only the batches of the given recipe', async () => {
    const db = fakeDatabase({
      recipes: [{ ...recipe }],
      recipe_scenes: [{ ...sceneRow }, { ...sceneRow, id: 's2', recipe_id: 'r2' }],
      picture_jobs: [job({ id: 'mine', batch_name: 'batches/a' }), job({ id: 'theirs', scene_id: 's2', batch_name: 'batches/b' })],
    });
    const { client, get } = batchClient({ state: 'JOB_STATE_RUNNING' });
    await collectBatches(db.supabase, { recipeId: 'r1', client });
    expect(get.mock.calls.map((c) => (c[0] as { name: string }).name)).toEqual(['batches/a']);
  });

  it('asks each batch once, however many jobs it holds', async () => {
    const db = waiting();
    const { client, get } = batchClient({ state: 'JOB_STATE_RUNNING' });
    await collectBatches(db.supabase, { client });
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('makes the choice for the job\'s person only while they can still read the recipe', async () => {
    const chosen = async (canRead: boolean) => {
      vi.mocked(userCanReadRecipe).mockResolvedValue(canRead);
      const db = fakeDatabase({
        recipes: [{ ...recipe }],
        recipe_scenes: [{ ...sceneRow }],
        scene_pictures: [],
        recipe_picture_choices: [],
        picture_jobs: [job({ id: 'ok', choose_for: 'u2' })],
      });
      const { client } = batchClient({ state: 'JOB_STATE_SUCCEEDED', responses: [picture('ok')] });
      // The fake has no upsert: record it.
      const upserts: Row[] = [];
      const real = db.supabase.from.bind(db.supabase);
      const wrapped = {
        ...db.supabase,
        from: (t: string) => (t === 'recipe_picture_choices'
          ? { upsert: async (row: Row) => { upserts.push(row); return { error: null }; } }
          : real(t)),
      } as unknown as SupabaseClient;
      const out = await collectBatches(wrapped, { client });
      expect(out.done).toBe(1);
      expect(db.tables.scene_pictures).toHaveLength(1);
      return upserts;
    };
    expect(await chosen(true)).toEqual([{ user_id: 'u2', recipe_id: 'r1', scene_id: 's1' }]);
    expect(vi.mocked(userCanReadRecipe)).toHaveBeenCalledWith(expect.anything(), 'r1', 'u2');
    expect(await chosen(false)).toEqual([]);
  });

  it('fails every job, with one log row each, when the batch no longer exists (404)', async () => {
    const db = waiting();
    const { client, get } = batchClient();
    get.mockRejectedValue(Object.assign(new Error('batch not here'), { status: 404 }));
    expect(await collectBatches(db.supabase, { client })).toEqual({ done: 0, failed: 2, waiting: 0 });
    expect(db.tables.picture_jobs.every((j) => j.status === 'failed' && j.error === 'The batch no longer exists.')).toBe(true);
    expect(db.logs.map((l) => [l.endpoint, l.status])).toEqual([['sketch-batch', 'error'], ['sketch-batch', 'error']]);
  });

  it('fails the jobs of a batch that has been unreadable for 72 hours, and leaves a recent one waiting', async () => {
    const make = (requested_at: string) => fakeDatabase({
      recipes: [{ ...recipe }], recipe_scenes: [{ ...sceneRow }],
      picture_jobs: [job({ id: 'a', requested_at })],
    });
    const { client, get } = batchClient();
    get.mockRejectedValue(new Error('network'));
    const recent = make(new Date().toISOString());
    expect(await collectBatches(recent.supabase, { client })).toEqual({ done: 0, failed: 0, waiting: 1 });
    const old = make(new Date(Date.now() - 73 * 3600_000).toISOString());
    expect(await collectBatches(old.supabase, { client })).toEqual({ done: 0, failed: 1, waiting: 0 });
    expect(old.logs).toHaveLength(1);
    expect(old.logs[0]).toMatchObject({ endpoint: 'sketch-batch', status: 'error', user_id: null });
  });

  it('stops claiming jobs once its time is spent, and leaves the rest waiting for the next collection', async () => {
    const db = fakeDatabase({
      recipes: [{ ...recipe }], recipe_scenes: [{ ...sceneRow }], scene_pictures: [],
      picture_jobs: [
        job({ id: 'j1', style: 'baroque' }), job({ id: 'j2', style: 'pop' }), job({ id: 'j3', style: 'cubism' }),
        job({ id: 'j4', style: 'modern', batch_name: 'batches/b' }),
      ],
    });
    // Storing a picture takes 60 of the 100 ms allowed: two are stored, then nothing more is started.
    let time = 0;
    const bucket = db.supabase.storage.from('recipe-images');
    const timed = {
      ...db.supabase,
      storage: { from: () => ({ ...bucket, upload: async () => { time += 60; return { error: null }; } }) },
    } as unknown as SupabaseClient;
    const { client, get } = batchClient({
      getBatches: {
        'batches/a': { state: 'JOB_STATE_SUCCEEDED', responses: [picture('j1'), picture('j2'), picture('j3')] },
        'batches/b': { state: 'JOB_STATE_SUCCEEDED', responses: [picture('j4')] },
      },
    });

    const out = await collectBatches(timed, { client, budgetMs: 100, now: () => time });
    expect(out).toEqual({ done: 2, failed: 0, waiting: 2 });
    expect(db.tables.scene_pictures).toHaveLength(2);
    expect(get.mock.calls.map((c) => (c[0] as { name: string }).name)).toEqual(['batches/a']);
    const status = Object.fromEntries(db.tables.picture_jobs.map((j) => [j.id, j.status]));
    expect(status).toEqual({ j1: 'done', j2: 'done', j3: 'waiting', j4: 'waiting' });
    expect(db.logs).toHaveLength(2);

    // The next collection takes them in.
    expect(await collectBatches(timed, { client, budgetMs: 1000, now: () => time })).toEqual({ done: 2, failed: 0, waiting: 0 });
    expect(db.tables.picture_jobs.every((j) => j.status === 'done')).toBe(true);
  });

  it('fails a waiting job that never got a batch once it is old', async () => {
    const old = new Date(Date.now() - 3 * 3600_000).toISOString();
    const db = fakeDatabase({
      recipes: [{ ...recipe }], recipe_scenes: [{ ...sceneRow }],
      picture_jobs: [job({ id: 'orphan', batch_name: null, requested_at: old })],
    });
    const { client } = batchClient();
    expect(await collectBatches(db.supabase, { client })).toEqual({ done: 0, failed: 1, waiting: 0 });
  });
});
