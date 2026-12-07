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

async function loadHandler(rateAllowed = true, generated: unknown = { list: [{ category: 'Produce', items: ['2 onions'] }], in_pantry: [] }) {
  vi.resetModules();
  const generateJson = vi.fn().mockResolvedValue(generated);
  vi.doMock('./_lib/supabase.js', () => ({
    getServerSupabase: () => ({}),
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
  }));
  const makeCacheKey = vi.fn(() => 'shopping-key');
  vi.doMock('./_lib/cache.js', () => ({
    getCached: vi.fn().mockResolvedValue(null),
    makeCacheKey,
    setCached: vi.fn(),
  }));
  vi.doMock('./_lib/rateLimit.js', () => ({
    checkRateLimit: vi.fn().mockResolvedValue({ allowed: rateAllowed, used: 100, limit: 100, remaining: 0 }),
  }));
  vi.doMock('./_lib/gemini.js', () => ({
    getGeminiClient: () => ({}),
    // Mirrors the real describeGeminiError closely enough for these tests:
    // our own error wording is preserved, a provider envelope is not.
    describeGeminiError: (err: unknown, fallback: string) => {
      const raw = err instanceof Error ? err.message : '';
      return raw && !raw.trimStart().startsWith('{')
        ? { status: 500, message: raw, retryable: true }
        : { status: 500, message: fallback, retryable: true };
    },
    generateJson,
  }));
  const mod = await import('./shopping');
  return { handler: mod.default, generateJson, makeCacheKey };
}

describe('/api/shopping', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('returns 400 for invalid request bodies', async () => {
    const { handler } = await loadHandler();
    const res = createResponse();

    await handler({ method: 'POST', headers: {}, body: { ingredients: [] } } as VercelRequest, res);

    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({ error: 'At least one ingredient is required' });
  });

  it('returns 429 before calling Gemini when the daily limit is exhausted', async () => {
    const { handler, generateJson } = await loadHandler(false);
    const res = createResponse();

    await handler({ method: 'POST', headers: {}, body: { ingredients: ['2 onions'] } } as VercelRequest, res);

    expect(res.statusCode).toBe(429);
    expect(generateJson).not.toHaveBeenCalled();
  });

  it('leaves out an aisle the model listed with nothing in it, instead of failing the list', async () => {
    // As answered in production on 2026-12-07: one empty group failed the
    // whole list with "Too small: expected array to have >=1 items".
    const { handler } = await loadHandler(true, {
      list: [
        { category: 'Produce', items: ['1 Zwiebel', '  '] },
        { category: 'Meat & Fish', items: [] },
        { category: ' ', items: ['1 Brot'] },
      ],
      in_pantry: [{ category: 'Baking', items: [] }],
    });
    const res = createResponse();

    await handler({ method: 'POST', headers: {}, body: { ingredients: ['1 Zwiebel', '1 Brot'] } } as VercelRequest, res);

    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({
      list: [{ category: 'Produce', items: ['1 Zwiebel'] }, { category: 'Other', items: ['1 Brot'] }],
      in_pantry: [],
    });
  });

  it('rejects output that is not a list of groups', async () => {
    const { handler } = await loadHandler(true, { list: [{ category: 'Produce', items: 'onions' }], in_pantry: [] });
    const res = createResponse();

    await handler({ method: 'POST', headers: {}, body: { ingredients: ['2 onions'] } } as VercelRequest, res);

    expect(res.statusCode).toBe(500);
    expect((res.body as { error: string }).error).toContain('Invalid AI shopping output');
  });

  it('rejects an answer in the old shape, a bare list', async () => {
    const { handler } = await loadHandler(true, [{ category: 'Produce', items: ['2 onions'] }]);
    const res = createResponse();

    await handler({ method: 'POST', headers: {}, body: { ingredients: ['2 onions'] } } as VercelRequest, res);

    expect(res.statusCode).toBe(500);
  });
});

describe('/api/shopping and the pantry (migration 0081)', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('sends the pantry with the ingredients and returns what it covers apart', async () => {
    const answer = {
      list: [{ category: 'Produce', items: ['3 onions'] }],
      in_pantry: [{ category: 'Baking', items: ['500 g Mehl'] }],
    };
    const { handler, generateJson } = await loadHandler(true, answer);
    const res = createResponse();

    await handler({ method: 'POST', headers: {}, body: { ingredients: ['3 onions', '500 g Mehl'], pantry: ['Mehl', '  ', 'Salz'] } } as VercelRequest, res);

    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual(answer);
    const prompt = generateJson.mock.calls[0][2] as string;
    expect(prompt).toContain('PANTRY');
    expect(prompt).toContain('Mehl\nSalz');
  });

  it('says nothing of a pantry when there is none, and an answer without in_pantry still reads', async () => {
    const { handler, generateJson } = await loadHandler(true, { list: [{ category: 'Produce', items: ['3 onions'] }] });
    const res = createResponse();

    await handler({ method: 'POST', headers: {}, body: { ingredients: ['3 onions'] } } as VercelRequest, res);

    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ list: [{ category: 'Produce', items: ['3 onions'] }], in_pantry: [] });
    expect(generateJson.mock.calls[0][2] as string).not.toContain('PANTRY (');
  });

  it('caches by pantry too, in any order', async () => {
    const { handler, makeCacheKey } = await loadHandler();
    await handler({ method: 'POST', headers: {}, body: { ingredients: ['3 onions'], pantry: ['Salz', 'Mehl'] } } as VercelRequest, createResponse());

    expect(makeCacheKey).toHaveBeenCalledWith('shopping-v3', { ingredients: ['3 onions'], pantry: ['Mehl', 'Salz'], language: 'en' });
  });
});

/**
 * The list is written in the app's language. The prompt named none, so a
 * German app with English recipes got an English list (reported 2026-12-07).
 */
describe('/api/shopping and the app language', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('asks for the list in the app\'s language, whatever the recipes are in', async () => {
    const { handler, generateJson } = await loadHandler();
    await handler({ method: 'POST', headers: {}, body: { ingredients: ['3 onions', '200 g cherry tomatoes'], language: 'de' } } as VercelRequest, createResponse());

    const prompt = generateJson.mock.calls[0][2] as string;
    expect(prompt).toContain('LANGUAGE: German');
    expect(prompt).toContain('whatever language each recipe is written in');
    // The aisles stay keys, shown translated by the app.
    expect(prompt).toContain('category names stay exactly as listed in Step 2, in English');
  });

  it('is English for a client that sends none', async () => {
    const { handler, generateJson } = await loadHandler();
    await handler({ method: 'POST', headers: {}, body: { ingredients: ['3 onions'] } } as VercelRequest, createResponse());
    expect(generateJson.mock.calls[0][2] as string).toContain('LANGUAGE: English');
  });

  it('keeps a list in one language apart from the same list in another in the cache', async () => {
    const { handler, makeCacheKey } = await loadHandler();
    await handler({ method: 'POST', headers: {}, body: { ingredients: ['3 onions'], language: 'de' } } as VercelRequest, createResponse());
    await handler({ method: 'POST', headers: {}, body: { ingredients: ['3 onions'], language: 'fr' } } as VercelRequest, createResponse());
    expect(makeCacheKey).toHaveBeenCalledWith('shopping-v3', { ingredients: ['3 onions'], pantry: [], language: 'de' });
    expect(makeCacheKey).toHaveBeenCalledWith('shopping-v3', { ingredients: ['3 onions'], pantry: [], language: 'fr' });
  });

  it('refuses a language the app does not speak', async () => {
    const { handler } = await loadHandler();
    const res = createResponse();
    await handler({ method: 'POST', headers: {}, body: { ingredients: ['3 onions'], language: 'pl' } } as VercelRequest, res);
    expect(res.statusCode).toBe(400);
  });
});
