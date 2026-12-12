import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';

/**
 * Admin → System → "Paint again in this style": recipes shown with a picture
 * the app made in another style get one in the chosen style, through
 * POST /api/account?action=restyle, a few per request, the old picture kept
 * among the photos. The drawings card's counts (GET ?tab=sketches) say how
 * many are waiting.
 */

const ADMIN = 'admin-id';
const ADMIN_EMAIL = 'admin@example.test';
const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const C = '33333333-3333-4333-8333-333333333333';

const h = vi.hoisted(() => {
  process.env.VITE_ADMIN_EMAIL = 'admin@example.test';
  return {
    userId: vi.fn<() => Promise<string | null>>(),
    model: vi.fn<() => Promise<string | null>>(),
    candidates: vi.fn<(supabase: unknown, style: string) => Promise<{ id: string; title: string }[]>>(),
    illustrate: vi.fn(),
  };
});

vi.mock('./_lib/supabase.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('./_lib/supabase.js')>();
  const head = { count: 0, error: null };
  const counting = { is: () => counting, not: () => counting, neq: () => counting, or: () => counting, then: (r: (v: unknown) => unknown) => Promise.resolve(head).then(r) };
  return {
    ...real,
    getUserId: () => h.userId(),
    getServerSupabase: () => ({
      auth: { admin: { getUserById: async (id: string) => ({ data: { user: { id, email: id === ADMIN ? ADMIN_EMAIL : 'someone@example.test', email_confirmed_at: '2026-01-01T00:00:00Z' } }, error: null }) } },
      from: () => ({ select: () => counting }),
    }),
  };
});
vi.mock('./_lib/sketch.js', () => ({
  readSketchModel: () => h.model(),
  saveSketchModel: vi.fn(),
  readSketchStyle: async () => 'cezanne',
  saveSketchStyle: vi.fn(),
  restyleCandidates: (supabase: unknown, style: string) => h.candidates(supabase, style),
  illustrateRecipe: (...args: unknown[]) => h.illustrate(...args),
}));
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

let waiting: { id: string; title: string }[];

beforeEach(() => {
  vi.clearAllMocks();
  delete process.env.ADMIN_USER_ID;
  h.userId.mockResolvedValue(ADMIN);
  h.model.mockResolvedValue('gemini-nano-banana-3');
  waiting = [{ id: A, title: 'Nussecken' }, { id: B, title: 'Bananenbrot' }, { id: C, title: 'Dan Dan' }];
  h.candidates.mockImplementation(async () => waiting);
  h.illustrate.mockImplementation(async (_supabase: unknown, id: string) => {
    waiting = waiting.filter((r) => r.id !== id);
    return { outcome: 'drawn', sketch_url: `https://x/sketches/${id}-cezanne-1.jpg`, image_url: null };
  });
});

describe('POST /api/account?action=restyle', () => {
  it('only counts with limit 0, in the chosen style', async () => {
    const res = await call('POST', { action: 'restyle' }, { limit: 0 });
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ model: 'gemini-nano-banana-3', style: 'cezanne', results: [], remaining: 3 });
    expect(h.candidates).toHaveBeenCalledWith(expect.anything(), 'cezanne');
    expect(h.illustrate).not.toHaveBeenCalled();
  });

  it('paints a few at a time in the chosen style, as a new picture, and says how many are left', async () => {
    const res = await call('POST', { action: 'restyle' }, { limit: 2 });
    expect(res.statusCode).toBe(200);
    expect(h.illustrate).toHaveBeenCalledTimes(2);
    expect(h.illustrate).toHaveBeenCalledWith(expect.anything(), A, { model: 'gemini-nano-banana-3', style: 'cezanne', force: true });
    expect(res.body).toMatchObject({ remaining: 1, results: [{ id: A, title: 'Nussecken', outcome: 'drawn' }, { id: B, title: 'Bananenbrot', outcome: 'drawn' }] });
  });

  it('leaves out what failed earlier in the run, and does not count a failure as waiting', async () => {
    h.illustrate.mockImplementation(async () => ({ outcome: 'failed', error: 'IMAGE_SAFETY' }));
    const res = await call('POST', { action: 'restyle' }, { limit: 1, skip: [A] });
    expect(h.illustrate).toHaveBeenCalledTimes(1);
    expect(h.illustrate).toHaveBeenCalledWith(expect.anything(), B, expect.anything());
    // C waits; A was skipped and B failed in this run.
    expect(res.body).toMatchObject({ remaining: 1, results: [{ id: B, outcome: 'failed', error: 'IMAGE_SAFETY' }] });
  });

  it('refuses while pictures are switched off', async () => {
    h.model.mockResolvedValue(null);
    const res = await call('POST', { action: 'restyle' }, { limit: 2 });
    expect(res.statusCode).toBe(409);
    expect(h.illustrate).not.toHaveBeenCalled();
  });

  it('is the admin\'s alone', async () => {
    h.userId.mockResolvedValue('someone-else');
    expect((await call('POST', { action: 'restyle' }, { limit: 2 })).statusCode).toBe(403);
    h.userId.mockResolvedValue(null);
    expect((await call('POST', { action: 'restyle' }, { limit: 2 })).statusCode).toBe(401);
    expect(h.illustrate).not.toHaveBeenCalled();
  });
});

describe('the drawings card\'s counts', () => {
  it('say how many recipes wait to be painted in the chosen style', async () => {
    const res = await call('GET', { tab: 'sketches' });
    expect(res.statusCode).toBe(200);
    expect(res.body).toMatchObject({ style: 'cezanne', restyle: 3 });
  });
});
