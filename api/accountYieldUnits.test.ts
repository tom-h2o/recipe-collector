import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';

/**
 * Admin → System → "Check what recipes make" (migration 0088): recipes saved
 * before the unit existed are read again, a few per request. Only the likely
 * ones (baked, no number, more than 8) and only the admin; a recipe that fails
 * does not stall the run, and counting costs nothing.
 */
const ADMIN = 'admin-id';
const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';

const h = vi.hoisted(() => {
  process.env.VITE_ADMIN_EMAIL = 'admin@example.test';
  process.env.GEMINI_API_KEY_1 = 'key';
  return {
    userId: vi.fn<() => Promise<string | null>>(),
    ops: [] as { table: string; op: string; args: unknown[] }[],
    result: vi.fn<(table: string, ops: string[], args: unknown[][]) => unknown>(),
    addYieldUnit: vi.fn<(ctx: unknown, recipe: { id: string }) => Promise<{ servings: number | null; yield_unit: string; nutritionRedone: boolean }>>(),
  };
});

vi.mock('./_lib/supabase.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('./_lib/supabase.js')>();
  const from = (table: string) => {
    const seen: string[] = [];
    const args: unknown[][] = [];
    const builder: Record<string, unknown> = {};
    for (const op of ['select', 'order', 'limit', 'is', 'or', 'not', 'eq', 'maybeSingle']) {
      builder[op] = (...a: unknown[]) => { h.ops.push({ table, op, args: a }); seen.push(op); args.push(a); return builder; };
    }
    builder.then = (resolve: (v: unknown) => unknown) => Promise.resolve(h.result(table, seen, args)).then(resolve);
    return builder;
  };
  return {
    ...real,
    getUserId: () => h.userId(),
    getSettings: async () => ({ gemini_model: 'gemini-test', temperature_unit: 'C' }),
    getServerSupabase: () => ({
      auth: { admin: { getUserById: async (id: string) => ({ data: { user: { id, email: id === ADMIN ? 'admin@example.test' : `${id}@example.test`, email_confirmed_at: '2026-01-01T00:00:00Z' } }, error: null }) } },
      from,
    }),
  };
});
vi.mock('./_lib/enrich.js', () => ({ addSearchWordsAndQuestions: vi.fn(), addYieldUnit: h.addYieldUnit }));
vi.mock('./_lib/gemini.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./_lib/gemini.js')>()),
  getGeminiClient: () => ({}),
}));

import handler from './account';

function call(body?: unknown) {
  const res = {
    statusCode: 0,
    body: undefined as unknown,
    setHeader: vi.fn(),
    status(code: number) { this.statusCode = code; return this; },
    json(payload: unknown) { this.body = payload; return this; },
    end() { return this; },
  };
  const req = { method: 'POST', query: { action: 'yield-units' }, headers: { authorization: 'Bearer t' }, body };
  return handler(req as unknown as VercelRequest, res as unknown as VercelResponse).then(() => res);
}

/** The table as the handler sees it: a count of recipes without a unit, and a batch of them. */
function recipesMissing(counts: number[], batch: { id: string }[]) {
  h.result.mockImplementation((_table, ops, args) => {
    const head = (args[ops.indexOf('select')]?.[1] as { head?: boolean } | undefined)?.head;
    if (head) return { count: counts.shift() ?? 0, error: null };
    return { data: batch.map((r) => ({ ...r, title: 'T', description: null, ingredients: [], instructions: '', servings: null, original_servings: null, nutrition: null })), error: null };
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  h.ops.length = 0;
  h.userId.mockResolvedValue(ADMIN);
  delete process.env.ADMIN_USER_ID;
  h.addYieldUnit.mockResolvedValue({ servings: 1, yield_unit: 'loaf', nutritionRedone: false });
});

describe('POST /api/account?action=yield-units', () => {
  it('is the admin\'s alone', async () => {
    h.userId.mockResolvedValue('someone-else');
    recipesMissing([5], [{ id: A }]);
    const res = await call({});
    expect(res.statusCode).toBe(403);
    expect(h.addYieldUnit).not.toHaveBeenCalled();
  });

  it('reads a batch of likely recipes and says how many changed and how many are left', async () => {
    recipesMissing([5, 3], [{ id: A }, { id: B }]);
    h.addYieldUnit.mockImplementation(async (_ctx, r) => (r.id === A
      ? { servings: 50, yield_unit: 'pieces', nutritionRedone: false }
      : { servings: 4, yield_unit: 'servings', nutritionRedone: false }));
    const res = await call({ limit: 2 });
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ done: 2, changed: 1, failed: [], remaining: 3 });
    // Only recipes without a unit that are baked, have no number or more than 8.
    expect(h.ops.filter((o) => o.op === 'is').every((o) => o.args[0] === 'yield_unit' && o.args[1] === null)).toBe(true);
    const filters = h.ops.filter((o) => o.op === 'or');
    expect(filters.length).toBe(3);
    expect(filters.every((o) => o.args[0] === 'tags.cs.{Baking},servings.is.null,servings.gt.8')).toBe(true);
    expect(h.ops.find((o) => o.op === 'limit')?.args).toEqual([2]);
    // Writing is addYieldUnit's; the endpoint never updates a row itself.
    expect(h.ops.some((o) => o.op === 'update')).toBe(false);
  });

  it('only counts when asked for none', async () => {
    recipesMissing([7], [{ id: A }]);
    const res = await call({ limit: 0 });
    expect(res.body).toEqual({ done: 0, changed: 0, failed: [], remaining: 7 });
    expect(h.addYieldUnit).not.toHaveBeenCalled();
  });

  it('reports a recipe that failed, so the run can leave it out', async () => {
    recipesMissing([2, 1], [{ id: A }, { id: B }]);
    h.addYieldUnit.mockImplementation(async (_ctx, r) => {
      if (r.id === B) throw new Error('model unavailable');
      return { servings: 1, yield_unit: 'cake', nutritionRedone: true };
    });
    const res = await call({});
    expect(res.body).toEqual({ done: 1, changed: 1, failed: [B], remaining: 0 });
  });

  it('leaves out the recipes it is told to skip, and refuses ids that are not ids', async () => {
    recipesMissing([1, 0], [{ id: A }]);
    await call({ skip: [B] });
    expect(h.ops.filter((o) => o.op === 'not').map((o) => o.args)).toContainEqual(['id', 'in', `(${B})`]);
    expect((await call({ skip: ['x) or (1=1'] })).statusCode).toBe(400);
    expect((await call({ limit: 50 })).statusCode).toBe(400);
  });

  it('says so when the migration has not run yet', async () => {
    h.result.mockReturnValue({ count: null, error: { code: '42703', message: 'column recipes.yield_unit does not exist' } });
    const res = await call({});
    expect(res.statusCode).toBe(503);
    expect(res.body).toEqual({ error: 'What recipes make needs the latest database migration. Try again in a few minutes.' });
  });
});
