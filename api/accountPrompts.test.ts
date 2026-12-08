import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';

/**
 * Admin → Prompts: GET /api/account?tab=prompts lists every prompt with the
 * model the admin's settings give its task. Only the admin gets it.
 */
const ADMIN = 'admin-id';

const h = vi.hoisted(() => {
  process.env.VITE_ADMIN_EMAIL = 'admin@example.test';
  return { userId: vi.fn<() => Promise<string | null>>(), getSettings: vi.fn() };
});

vi.mock('./_lib/supabase.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('./_lib/supabase.js')>();
  return {
    ...real,
    getUserId: () => h.userId(),
    getSettings: (...args: unknown[]) => h.getSettings(...args),
    getServerSupabase: () => ({
      auth: { admin: { getUserById: async (id: string) => ({ data: { user: { id, email: id === ADMIN ? 'admin@example.test' : `${id}@example.test`, email_confirmed_at: '2026-01-01T00:00:00Z' } }, error: null }) } },
      from: () => { throw new Error('no table is read for the prompt list'); },
    }),
  };
});

import handler from './account';

function call(query: Record<string, string>) {
  const res = {
    statusCode: 0,
    body: undefined as unknown,
    setHeader: vi.fn(),
    status(code: number) { this.statusCode = code; return this; },
    json(payload: unknown) { this.body = payload; return this; },
    end() { return this; },
  };
  const req = { method: 'GET', query, headers: { authorization: 'Bearer t' } };
  return handler(req as unknown as VercelRequest, res as unknown as VercelResponse).then(() => res);
}

type Body = { prompts: { id: string; runs: { task: string; model: string; reasoning: string }[]; text: string }[] };

beforeEach(() => {
  vi.clearAllMocks();
  delete process.env.ADMIN_USER_ID;
  h.userId.mockResolvedValue(ADMIN);
  h.getSettings.mockResolvedValue({ gemini_model: 'claude-sonnet-5-5', task_models: { photo: 'claude-opus-5-5', tag: 'claude-haiku-5-5' }, temperature_unit: 'C' });
});

describe('GET /api/account?tab=prompts', () => {
  it('gives the admin every prompt, with the model each task runs on', async () => {
    const res = await call({ tab: 'prompts' });
    expect(res.statusCode).toBe(200);
    const { prompts } = res.body as Body;
    const byId = Object.fromEntries(prompts.map((p) => [p.id, p]));
    expect(byId.photo.runs).toEqual([
      { task: 'photo', model: 'claude-opus-5-5', reasoning: 'on' },
      { task: 'extract', model: 'claude-sonnet-5-5', reasoning: 'on' },
    ]);
    expect(byId.tag.runs).toEqual([{ task: 'tag', model: 'claude-haiku-5-5', reasoning: 'lowered' }]);
    expect(byId.page.text).toMatch(/^You are a culinary assistant that extracts recipes/);
  });

  it('refuses everyone else', async () => {
    h.userId.mockResolvedValue('someone');
    const res = await call({ tab: 'prompts' });
    expect(res.statusCode).toBe(403);
    expect(h.getSettings).not.toHaveBeenCalled();
  });
});
