import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';

/**
 * Admin → System → "Estimate missing weights": recipes read before the AI was
 * asked what a cup weighs (`cup_grams`) are asked about now, a few per
 * request. Only what the app's own list does not know costs a call; a recipe
 * edited while the AI answers keeps its edit.
 */
const ADMIN = 'admin-id';
const id = (n: number) => `${String(n).padStart(8, '0')}-1111-4111-8111-111111111111`;

interface Row { id: string; title: string; ingredients: Record<string, unknown>[]; instructions: string }

const h = vi.hoisted(() => {
  process.env.VITE_ADMIN_EMAIL = 'admin@example.test';
  process.env.GEMINI_API_KEY_1 = 'key';
  return {
    userId: vi.fn<() => Promise<string | null>>(),
    generateJson: vi.fn(),
    rows: [] as unknown[],
    updates: [] as { id: unknown; payload: Record<string, unknown> }[],
    failUpdate: null as unknown,
  };
});

vi.mock('./_lib/supabase.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('./_lib/supabase.js')>();
  // The recipes table, as far as this backfill uses it.
  const from = () => {
    let head = false; let after = ''; let limit = Infinity; let only: unknown; let payload: Record<string, unknown> | null = null; let single = false;
    const run = () => {
      const all = h.rows as Row[];
      if (head) return { count: all.length, error: null };
      if (payload) {
        if (h.failUpdate) return { error: h.failUpdate };
        h.updates.push({ id: only, payload });
        Object.assign(all.find((r) => r.id === only) ?? {}, structuredClone(payload));
        return { error: null };
      }
      if (single) return { data: structuredClone(all.find((r) => r.id === only) ?? null), error: null };
      return { data: structuredClone(all.filter((r) => r.id > after).sort((a, b) => (a.id < b.id ? -1 : 1)).slice(0, limit)), error: null };
    };
    const b = {
      select: (_c: string, o?: { head?: boolean }) => { head = !!o?.head; return b; },
      order: () => b,
      gt: (_c: string, v: string) => { after = v; return b; },
      limit: (n: number) => { limit = n; return b; },
      eq: (_c: string, v: unknown) => { only = v; return b; },
      update: (p: Record<string, unknown>) => { payload = p; return b; },
      maybeSingle: () => { single = true; return b; },
      then: (resolve: (v: unknown) => unknown) => Promise.resolve(run()).then(resolve),
    };
    return b;
  };
  return {
    ...real,
    getUserId: () => h.userId(),
    getSettings: async () => ({ gemini_model: 'gemini-test', temperature_unit: 'C', task_models: { tag: 'claude-tag' } }),
    getServerSupabase: () => ({
      auth: { admin: { getUserById: async (uid: string) => ({ data: { user: { id: uid, email: uid === ADMIN ? 'admin@example.test' : `${uid}@example.test`, email_confirmed_at: '2026-01-01T00:00:00Z' } }, error: null }) } },
      from,
    }),
  };
});
vi.mock('./_lib/gemini.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./_lib/gemini.js')>()),
  getGeminiClient: () => ({}),
  generateJson: h.generateJson,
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
  const req = { method: 'POST', query: { action: 'cup-weights' }, headers: { authorization: 'Bearer t' }, body };
  return handler(req as unknown as VercelRequest, res as unknown as VercelResponse).then(() => res);
}

const recipe = (n: number, ...ingredients: Record<string, unknown>[]): Row => ({ id: id(n), title: `Recipe ${n}`, ingredients, instructions: 'Dice the pepper.\nCook.' });
const PEPPER = { amount: '1 cup', name: 'red pepper', details: 'diced', group: 'Sauce' };
const FLOUR = { amount: '2 cups', name: 'flour', details: '' };
const stored = (n: number) => (h.rows as Row[]).find((r) => r.id === id(n))!.ingredients;

beforeEach(() => {
  vi.clearAllMocks();
  h.updates.length = 0;
  h.failUpdate = null;
  h.userId.mockResolvedValue(ADMIN);
  delete process.env.ADMIN_USER_ID;
  h.generateJson.mockResolvedValue({ weights: [{ n: 1, cup_grams: 150 }] });
});

describe('POST /api/account?action=cup-weights', () => {
  it('is the admin\'s alone', async () => {
    h.rows = [recipe(1, PEPPER)];
    h.userId.mockResolvedValue('someone-else');
    expect((await call({})).statusCode).toBe(403);
    expect(h.generateJson).not.toHaveBeenCalled();
  });

  it('asks only about what the list does not know, and keeps the answer with the ingredient', async () => {
    h.rows = [recipe(1, FLOUR, PEPPER, { amount: '1 cup', name: 'milk' }, { amount: '200 g', name: 'spinach' })];
    const res = await call({});
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ total: 1, checked: 1, done: 1, estimates: [{ name: 'red pepper', details: 'diced', grams: 150 }], updated: [{ id: id(1), ingredients: stored(1) }], failed: 0, next: null });
    expect(stored(1)).toEqual([FLOUR, { ...PEPPER, cup_grams: 150 }, { amount: '1 cup', name: 'milk' }, { amount: '200 g', name: 'spinach' }]);

    const [, model, prompt, log] = h.generateJson.mock.calls[0];
    expect(model).toBe('claude-tag');
    expect(log).toMatchObject({ endpoint: 'cup-weights', recipeId: id(1), userId: ADMIN });
    expect(prompt).toContain('1. 1 cup | red pepper | diced');
    expect(prompt).not.toMatch(/\| (flour|spinach|milk)/);
  });

  it('costs nothing where nothing is missing', async () => {
    h.rows = [recipe(1, FLOUR), recipe(2, { ...PEPPER, cup_grams: 150 }), recipe(3, { ...PEPPER, cup_grams: null })];
    expect((await call({})).body).toEqual({ total: 3, checked: 3, done: 0, estimates: [], updated: [], failed: 0, next: null });
    expect(h.generateJson).not.toHaveBeenCalled();
    expect(h.updates).toEqual([]);
  });

  it('remembers that the AI had no weight for something, so it is not asked again', async () => {
    h.rows = [recipe(1, { amount: '1 cup', name: 'egg whites' }, PEPPER)];
    h.generateJson.mockResolvedValue({ weights: [{ n: 1, cup_grams: null }, { n: 2, cup_grams: 150 }] });
    expect((await call({})).body).toMatchObject({ done: 1, estimates: [{ name: 'red pepper', details: 'diced', grams: 150 }] });
    expect(stored(1)[0]).toEqual({ amount: '1 cup', name: 'egg whites', cup_grams: null });
    await call({});
    expect(h.generateJson).toHaveBeenCalledTimes(1);
  });

  it('does not keep a weight no cup of food can have, or a number for a row that was not asked about', async () => {
    h.rows = [recipe(1, PEPPER)];
    h.generateJson.mockResolvedValue({ weights: [{ n: 1, cup_grams: 2400 }, { n: 7, cup_grams: 90 }] });
    expect((await call({})).body).toMatchObject({ done: 1, estimates: [] });
    expect(stored(1)).toEqual([PEPPER]);
    expect(h.updates).toEqual([]);
  });

  it('works through the recipes a few per request, from where the last one stopped', async () => {
    h.rows = [recipe(1, PEPPER), recipe(2, FLOUR), recipe(3, PEPPER), recipe(4, PEPPER), recipe(5, FLOUR), recipe(6, PEPPER)];
    const first = await call({});
    expect(first.body).toMatchObject({ total: 6, checked: 4, done: 3, next: id(4) });
    const second = await call({ after: id(4) });
    expect(second.body).toMatchObject({ checked: 2, done: 1, next: null });
    expect(h.generateJson).toHaveBeenCalledTimes(4);
    expect([1, 3, 4, 6].every((n) => stored(n)[0].cup_grams === 150)).toBe(true);
  });

  it('keeps an edit made while the AI was answering', async () => {
    h.rows = [recipe(1, PEPPER, { amount: '1 cup', name: 'onion', details: 'sliced' })];
    h.generateJson.mockImplementation(async () => {
      (h.rows as Row[])[0].ingredients = [{ amount: '1', name: 'egg' }, { ...PEPPER, amount: '3 cups' }, { amount: '1 cup', name: 'leek', details: 'sliced' }];
      return { weights: [{ n: 1, cup_grams: 150 }, { n: 2, cup_grams: 115 }] };
    });
    await call({});
    expect(stored(1)).toEqual([{ amount: '1', name: 'egg' }, { ...PEPPER, amount: '3 cups', cup_grams: 150 }, { amount: '1 cup', name: 'leek', details: 'sliced' }]);
  });

  it('goes on past a recipe that failed, and says how many did', async () => {
    h.rows = [recipe(1, PEPPER), recipe(2, PEPPER)];
    vi.spyOn(console, 'error').mockImplementation(() => {});
    h.generateJson.mockRejectedValueOnce(new Error('model unavailable'));
    expect((await call({})).body).toMatchObject({ checked: 2, done: 1, failed: 1, next: null });
    expect(stored(1)).toEqual([PEPPER]);
  });

  it('refuses a place to go on from that is not an id', async () => {
    expect((await call({ after: 'x) or (1=1' })).statusCode).toBe(400);
    expect((await call({ after: null, limit: 500 })).statusCode).toBe(400);
  });
});
