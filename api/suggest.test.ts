import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';

function createResponse() {
  const res = {
    statusCode: 200,
    body: undefined as unknown,
    headers: {} as Record<string, string>,
    setHeader: vi.fn((key: string, value: string) => { res.headers[key] = value; }),
    status: vi.fn((code: number) => { res.statusCode = code; return res; }),
    json: vi.fn((body: unknown) => { res.body = body; return res; }),
    end: vi.fn(() => res),
  };
  return res as unknown as VercelResponse & typeof res;
}

const recipeId = '550e8400-e29b-41d4-a716-446655440000';
const otherId = '550e8400-e29b-41d4-a716-446655440001';

async function loadHandler(generated: unknown) {
  vi.resetModules();
  const finalIdIn = vi.fn().mockResolvedValue({ data: [{ id: recipeId, title: 'Cake' }] });
  const finalUsersIn = vi.fn(() => ({ in: finalIdIn }));
  const fallbackLimit = vi.fn().mockResolvedValue({
    data: [{ id: recipeId, title: 'Cake', ingredients: [{ name: 'cream' }] }],
  });
  const fallbackOrder = vi.fn(() => ({ limit: fallbackLimit }));
  const fallbackUsersIn = vi.fn(() => ({ order: fallbackOrder }));
  const supabase = {
    rpc: vi.fn().mockResolvedValue({ data: [] }),
    from: vi.fn((table: string) => {
      if (table !== 'recipes') return {};
      return {
        select: vi.fn((columns?: string) => {
          if (columns?.startsWith('*')) {
            return {
              in: finalUsersIn,
            };
          }
          return {
            in: fallbackUsersIn,
          };
        }),
      };
    }),
  };
  vi.doMock('./_lib/supabase.js', () => ({
    getServerSupabase: () => supabase,
    // Mirrors the real modelFor: per-task override, else the single model.
    // Kept in the mock rather than importOriginal so these stay unit tests.
    modelFor: (s: { task_models?: Record<string, string>; gemini_model: string }, task: string) =>
      s.task_models?.[task] || s.gemini_model,
    // Mirrors REASONING_OFF_TASKS.
    thinkingFor: (task: string) => !['translate', 'tag', 'nutrition'].includes(task),
    getSettings: vi.fn().mockResolvedValue({
      gemini_model: 'gemini-test',
      temperature_unit: 'C',
    }),
    resolveApiKey: () => 'key',
    getUserId: vi.fn().mockResolvedValue('user-1'),
    // Suggestions cover the caller plus anyone they are linked to.
    getVisibleUserIds: vi.fn().mockResolvedValue(['user-1']),
  }));
  vi.doMock('./_lib/cache.js', () => ({
    getCached: vi.fn().mockResolvedValue(null),
    makeCacheKey: vi.fn(() => 'suggest-key'),
    setCached: vi.fn(),
  }));
  vi.doMock('./_lib/rateLimit.js', () => ({
    checkRateLimit: vi.fn().mockResolvedValue({ allowed: true, used: 0, limit: 100, remaining: 100 }),
  }));
  vi.doMock('./_lib/gemini.js', () => ({
    EMBEDDING_MODEL: 'gemini-embedding-2',
    getGeminiClient: () => ({ models: { embedContent: vi.fn().mockResolvedValue({ embeddings: [] }) } }),
    // Mirrors the real describeGeminiError closely enough for these tests:
    // our own error wording is preserved, a provider envelope is not.
    describeGeminiError: (err: unknown, fallback: string) => {
      const raw = err instanceof Error ? err.message : '';
      return raw && !raw.trimStart().startsWith('{')
        ? { status: 500, message: raw, retryable: true }
        : { status: 500, message: fallback, retryable: true };
    },
    generateJson: vi.fn().mockResolvedValue(generated),
  }));
  const mod = await import('./suggest');
  return { handler: mod.default, fallbackUsersIn, finalUsersIn, finalIdIn, fallbackLimit };
}

describe('/api/suggest', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('validates and filters suggested ids to current candidates', async () => {
    const { handler, fallbackUsersIn, finalUsersIn } = await loadHandler([recipeId, otherId]);
    const res = createResponse();

    await handler({ method: 'POST', headers: {}, body: { ingredients: ['cream'] } } as VercelRequest, res);

    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ suggestions: [{ id: recipeId, title: 'Cake' }] });
    // scoped to the visible set — the caller plus any linked accounts
    expect(fallbackUsersIn).toHaveBeenCalledWith('user_id', ['user-1']);
    expect(finalUsersIn).toHaveBeenCalledWith('user_id', ['user-1']);
  });

  it('keeps the order the AI put them in, best first', async () => {
    const { handler, finalIdIn, fallbackLimit } = await loadHandler([otherId, recipeId]);
    fallbackLimit.mockResolvedValue({ data: [{ id: recipeId, title: 'Cake', ingredients: [] }, { id: otherId, title: 'Soup', ingredients: [] }] });
    finalIdIn.mockResolvedValue({ data: [{ id: recipeId, title: 'Cake' }, { id: otherId, title: 'Soup' }] });
    const res = createResponse();
    await handler({ method: 'POST', headers: {}, body: { ingredients: ['cream'] } } as VercelRequest, res);
    expect((res.body as { suggestions: { id: string }[] }).suggestions.map((r) => r.id)).toEqual([otherId, recipeId]);
  });

  it('says it failed when the recipes could not be read, not that nothing fits', async () => {
    const { handler, finalIdIn } = await loadHandler([recipeId]);
    finalIdIn.mockResolvedValue({ data: null, error: { message: 'connection lost' } });
    const res = createResponse();
    await handler({ method: 'POST', headers: {}, body: { ingredients: ['cream'] } } as VercelRequest, res);
    expect(res.statusCode).toBe(500);
  });

  it('rejects non-uuid suggested ids', async () => {
    const { handler } = await loadHandler(['not-a-uuid']);
    const res = createResponse();

    await handler({ method: 'POST', headers: {}, body: { ingredients: ['cream'] } } as VercelRequest, res);

    expect(res.statusCode).toBe(500);
  });
});

describe('/api/suggest and the daily allowance', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('refuses before making the embedding, which is a paid call too', async () => {
    vi.resetModules();
    const embedContent = vi.fn();
    const checkRateLimit = vi.fn().mockResolvedValue({ allowed: false, used: 100, limit: 100, remaining: 0 });
    const makeCacheKey = vi.fn(() => 'k');
    vi.doMock('./_lib/supabase.js', () => ({
      getServerSupabase: () => ({ rpc: vi.fn(), from: vi.fn() }),
      modelFor: () => 'm',
      thinkingFor: () => true,
      getSettings: vi.fn().mockResolvedValue({ gemini_model: 'm', temperature_unit: 'C' }),
      resolveApiKey: () => 'key',
      getUserId: vi.fn().mockResolvedValue('user-1'),
      getVisibleUserIds: vi.fn().mockResolvedValue(['user-1']),
    }));
    vi.doMock('./_lib/cache.js', () => ({ getCached: vi.fn().mockResolvedValue(null), makeCacheKey, setCached: vi.fn() }));
    vi.doMock('./_lib/rateLimit.js', () => ({ checkRateLimit }));
    vi.doMock('./_lib/gemini.js', () => ({
      EMBEDDING_MODEL: 'e',
      getGeminiClient: () => ({ models: { embedContent } }),
      describeGeminiError: (_e: unknown, fallback: string) => ({ status: 500, message: fallback, retryable: true }),
      generateJson: vi.fn(),
    }));
    const { default: handler } = await import('./suggest');
    const res = createResponse();

    await handler({ method: 'POST', headers: {}, body: { ingredients: ['leek', 'cream'] } } as VercelRequest, res);

    expect(res.statusCode).toBe(429);
    expect(embedContent).not.toHaveBeenCalled();
    // One person's suggestions are not another's: the cache key names them.
    expect(makeCacheKey).toHaveBeenCalledWith('suggest', { userId: 'user-1', ingredients: ['cream', 'leek'] });
  });
});
