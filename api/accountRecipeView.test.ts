import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';

/**
 * The admin's view of someone's recipe (GET and PATCH /api/account?recipeId=)
 * never carries the owner's notes. It used to send the whole row, which is why
 * a recipe said its notes were "visible to an app administrator", although
 * the admin view never showed them.
 */
const ADMIN = 'admin-id';
const ROW = { id: 'r1', user_id: 'owner', title: 'Marmorkuchen', notes: 'Für Oma: weniger Zucker', ingredients: [], instructions: '' };

const h = vi.hoisted(() => {
  process.env.VITE_ADMIN_EMAIL = 'admin@example.test';
  return { userId: vi.fn<() => Promise<string | null>>() };
});

vi.mock('./_lib/supabase.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('./_lib/supabase.js')>();
  const chain = {
    select: () => chain,
    update: () => chain,
    eq: () => chain,
    // The recipe's scenes (0093): none here.
    order: async () => ({ data: [], error: null }),
    single: async () => ({ data: { ...ROW }, error: null }),
  };
  return {
    ...real,
    getUserId: () => h.userId(),
    getServerSupabase: () => ({
      auth: { admin: { getUserById: async (id: string) => ({ data: { user: { id, email: id === ADMIN ? 'admin@example.test' : `${id}@example.test`, email_confirmed_at: '2026-01-01T00:00:00Z' } }, error: null }) } },
      from: () => chain,
    }),
  };
});

import handler, { withoutNotes } from './account';

function call(method: 'GET' | 'PATCH', body?: unknown) {
  const res = {
    statusCode: 0,
    body: undefined as unknown,
    setHeader: vi.fn(),
    status(code: number) { this.statusCode = code; return this; },
    json(payload: unknown) { this.body = payload; return this; },
    end() { return this; },
  };
  const req = { method, query: { recipeId: 'r1' }, headers: { authorization: 'Bearer t' }, body };
  return handler(req as unknown as VercelRequest, res as unknown as VercelResponse).then(() => res);
}

beforeEach(() => {
  vi.clearAllMocks();
  delete process.env.ADMIN_USER_ID;
  h.userId.mockResolvedValue(ADMIN);
});

describe("the admin's view of a recipe", () => {
  it('opens the recipe without its notes', async () => {
    const res = await call('GET');
    expect(res.statusCode).toBe(200);
    const { recipe } = res.body as { recipe: Record<string, unknown> };
    expect(recipe.title).toBe('Marmorkuchen');
    expect(recipe).not.toHaveProperty('notes');
    expect((res.body as { scenes: unknown[] }).scenes).toEqual([]);
  });

  it('answers an edit without the notes too', async () => {
    const res = await call('PATCH', { title: 'Marmorkuchen' });
    expect(res.statusCode).toBe(200);
    expect((res.body as { recipe: Record<string, unknown> }).recipe).not.toHaveProperty('notes');
  });

  it('withoutNotes leaves everything else as it is', () => {
    expect(withoutNotes(ROW)).toEqual({ id: 'r1', user_id: 'owner', title: 'Marmorkuchen', ingredients: [], instructions: '' });
  });
});
