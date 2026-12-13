import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';

/**
 * "Create a drawing" / "Draw again" in a recipe's ⋯ menu
 * (POST /api/account?action=draw, migration 0085): own recipes only, only
 * while the admin has drawing on, one unit of the allowance taken first, and a
 * failure said in words, the recipe keeping its picture.
 */
const RECIPE = '11111111-1111-4111-8111-111111111111';

const h = vi.hoisted(() => ({
  userId: vi.fn<() => Promise<string | null>>(),
  canEdit: vi.fn<() => Promise<boolean>>(),
  model: vi.fn<() => Promise<string | null>>(),
  allowed: vi.fn<() => Promise<{ allowed: boolean; limit: number }>>(),
  illustrate: vi.fn<(supabase: unknown, id: string, options: unknown) => Promise<Record<string, unknown>>>(),
}));

vi.mock('./_lib/supabase.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./_lib/supabase.js')>()),
  getUserId: () => h.userId(),
  canEditRecipe: () => h.canEdit(),
  getServerSupabase: () => ({}),
}));
vi.mock('./_lib/sketch.js', () => ({
  readSketchModel: () => h.model(),
  saveSketchModel: vi.fn(),
}));
vi.mock('./_lib/painting.js', () => ({
  firstScene: (supabase: unknown, id: string, options: unknown) => h.illustrate(supabase, id, options),
}));
vi.mock('./_lib/rateLimit.js', () => ({ checkRateLimit: () => h.allowed() }));
vi.mock('./_lib/sentry.js', () => ({ captureException: vi.fn() }));

import handler from './account';

function draw(body: unknown = { recipeId: RECIPE }) {
  const res = {
    statusCode: 0,
    body: undefined as unknown,
    setHeader: vi.fn(),
    status(code: number) { this.statusCode = code; return this; },
    json(payload: unknown) { this.body = payload; return this; },
    end() { return this; },
  };
  const req = { method: 'POST', query: { action: 'draw' }, headers: { authorization: 'Bearer t' }, body };
  return handler(req as unknown as VercelRequest, res as unknown as VercelResponse).then(() => res);
}

beforeEach(() => {
  vi.clearAllMocks();
  h.userId.mockResolvedValue('me');
  h.canEdit.mockResolvedValue(true);
  h.model.mockResolvedValue('gemini-nano-banana-3');
  h.allowed.mockResolvedValue({ allowed: true, limit: 100 });
  h.illustrate.mockResolvedValue({ outcome: 'painted', url: 'https://x/s.png', image_url: null });
});

describe('POST /api/account?action=draw', () => {
  it('draws the person\'s own recipe, and answers with the new picture', async () => {
    const res = await draw();
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ sketch_url: 'https://x/s.png', image_url: null });
    expect(h.illustrate).toHaveBeenCalledWith(expect.anything(), RECIPE, { model: 'gemini-nano-banana-3' });
  });

  it('answers with the recipe\'s own cover, so writing it back never erases a cover that is not the dish', async () => {
    h.illustrate.mockResolvedValueOnce({ outcome: 'painted', url: 'https://x/s.png', image_url: 'https://x/card.jpg' });
    const res = await draw();
    expect(res.body).toEqual({ sketch_url: 'https://x/s.png', image_url: 'https://x/card.jpg' });
  });

  it('refuses someone who is not signed in, or a recipe that is not theirs, before anything is spent', async () => {
    h.userId.mockResolvedValueOnce(null);
    expect((await draw()).statusCode).toBe(401);
    h.canEdit.mockResolvedValueOnce(false);
    expect((await draw()).statusCode).toBe(403);
    expect(h.allowed).not.toHaveBeenCalled();
    expect(h.illustrate).not.toHaveBeenCalled();
  });

  it('does nothing while drawing is off', async () => {
    h.model.mockResolvedValueOnce(null);
    const res = await draw();
    expect(res.statusCode).toBe(409);
    expect(res.body).toEqual({ error: 'Pictures are not switched on.' });
    expect(h.allowed).not.toHaveBeenCalled();
  });

  it('takes from the allowance first, and stops when it is used up', async () => {
    h.allowed.mockResolvedValueOnce({ allowed: false, limit: 100 });
    const res = await draw();
    expect(res.statusCode).toBe(429);
    expect(h.illustrate).not.toHaveBeenCalled();
  });

  it('says in words when the picture could not be drawn (no billing), and what is missing', async () => {
    h.illustrate.mockResolvedValueOnce({ outcome: 'failed', error: '{"error":{"code":403}}' });
    const failed = await draw();
    expect(failed.statusCode).toBe(502);
    expect(failed.body).toEqual({ error: 'The picture could not be created. The recipe stays as it was.' });
    h.illustrate.mockResolvedValueOnce({ outcome: 'no-look' });
    expect((await draw()).statusCode).toBe(422);
  });

  it('accepts only a recipe id', async () => {
    expect((await draw({ recipeId: 'nope' })).statusCode).toBe(400);
  });
});
