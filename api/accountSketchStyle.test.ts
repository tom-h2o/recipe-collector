import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';

/**
 * The style of new pictures of dishes (migration 0092): chosen by the admin in
 * Admin → System, for everyone, through POST /api/account?action=sketch-style.
 * The drawings card reads it back with its counts (GET ?tab=sketches), and
 * Admin → Prompts shows the prompt in it.
 */

const ADMIN = 'admin-id';
const ADMIN_EMAIL = 'admin@example.test';

const h = vi.hoisted(() => {
  process.env.VITE_ADMIN_EMAIL = 'admin@example.test';
  return {
    userId: vi.fn<() => Promise<string | null>>(),
    readStyle: vi.fn<() => Promise<string>>(),
    saveStyle: vi.fn(),
  };
});

vi.mock('./_lib/supabase.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('./_lib/supabase.js')>();
  const head = { count: 0, error: null };
  const counting = { is: () => counting, not: () => counting, neq: () => counting, or: () => counting, then: (r: (v: unknown) => unknown) => Promise.resolve(head).then(r) };
  return {
    ...real,
    getUserId: () => h.userId(),
    getSettings: async () => ({ gemini_model: real.DEFAULT_MODEL, task_models: {}, temperature_unit: 'C' as const }),
    getServerSupabase: () => ({
      auth: { admin: { getUserById: async (id: string) => ({ data: { user: { id, email: id === ADMIN ? ADMIN_EMAIL : 'someone@example.test', email_confirmed_at: '2026-01-01T00:00:00Z' } }, error: null }) } },
      from: () => ({ select: () => counting }),
    }),
  };
});
vi.mock('./_lib/sketch.js', () => ({
  readSketchModel: async () => 'gemini-nano-banana-3',
  saveSketchModel: vi.fn(),
  readSketchStyle: () => h.readStyle(),
  saveSketchStyle: (...args: unknown[]) => h.saveStyle(...args),
  restyleCandidates: async () => [],
  illustrateRecipe: vi.fn(),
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

beforeEach(() => {
  vi.clearAllMocks();
  delete process.env.ADMIN_USER_ID;
  h.userId.mockResolvedValue(ADMIN);
  h.readStyle.mockResolvedValue('cezanne');
  h.saveStyle.mockResolvedValue(undefined);
});

describe('POST /api/account?action=sketch-style', () => {
  it('saves a style the app offers', async () => {
    const res = await call('POST', { action: 'sketch-style' }, { style: 'baroque' });
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ style: 'baroque' });
    expect(h.saveStyle).toHaveBeenCalledWith(expect.anything(), 'baroque');
  });

  it('refuses a style it does not offer, and anything else in the request', async () => {
    for (const body of [{ style: 'watercolour' }, { style: 'marker' }, { style: 'surprise' }, { style: null }, {}, { style: 'baroque', model: 'x' }]) {
      const res = await call('POST', { action: 'sketch-style' }, body);
      expect(res.statusCode, JSON.stringify(body)).toBe(400);
    }
    expect(h.saveStyle).not.toHaveBeenCalled();
  });

  it('is the admin\'s alone', async () => {
    h.userId.mockResolvedValue('someone-else');
    expect((await call('POST', { action: 'sketch-style' }, { style: 'baroque' })).statusCode).toBe(403);
    h.userId.mockResolvedValue(null);
    expect((await call('POST', { action: 'sketch-style' }, { style: 'baroque' })).statusCode).toBe(401);
    expect(h.saveStyle).not.toHaveBeenCalled();
  });
});

describe('the chosen style, read back', () => {
  it('comes with the drawings card\'s counts', async () => {
    const res = await call('GET', { tab: 'sketches' });
    expect(res.statusCode).toBe(200);
    expect(res.body).toMatchObject({ model: 'gemini-nano-banana-3', style: 'cezanne', remaining: 0 });
  });

  it('is the style Admin → Prompts shows the drawing prompt in', async () => {
    const painted = (await call('GET', { tab: 'prompts' })).body as { prompts: { id: string; text: string }[] };
    expect(painted.prompts.find((p) => p.id === 'sketch')?.text).toMatch(/^An oil painting in the manner of Paul Cézanne's still lifes\./);
    expect(painted.prompts.find((p) => p.id === 'sketch')?.text).toContain('«');
    h.readStyle.mockResolvedValue('baroque');
    const drawn = (await call('GET', { tab: 'prompts' })).body as { prompts: { id: string; text: string }[] };
    expect(drawn.prompts.find((p) => p.id === 'sketch')?.text).toMatch(/^An oil painting in the manner of Willem Claesz\. Heda/);
  });
});
