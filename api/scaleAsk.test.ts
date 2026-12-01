import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';

/** "Ask about this recipe": the `action: 'ask'` branch of /api/scale. */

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

const storedRecipe = {
  title: 'Spinatlasagne',
  description: 'Mit Ricotta.',
  ingredients: [
    { amount: '500 g', name: 'Blattspinat', details: 'frisch' },
    { amount: '250 g', name: 'Ricotta', details: '' },
  ],
  instructions: 'Spinat waschen und dünsten.\nSchichten und 40 Minuten backen.',
  servings: 4,
  original_servings: 4,
  prep_time_mins: 20,
  cook_time_mins: 40,
};

async function loadHandler({
  generated = { answer: 'Ja, nimm 400 g TK-Spinat und drück ihn gut aus.' } as unknown,
  canRead = true,
  userId = 'user-1' as string | null,
  recipe = storedRecipe as unknown,
  allowed = true,
} = {}) {
  vi.resetModules();
  const userCanReadRecipe = vi.fn().mockResolvedValue(canRead);
  const checkRateLimit = vi.fn().mockResolvedValue({ allowed, used: 0, limit: 100, remaining: allowed ? 100 : 0 });
  const generateJson = vi.fn().mockResolvedValue(generated);
  const select = vi.fn();
  const eq = vi.fn();
  const from = vi.fn(() => ({
    select: (cols: string) => {
      select(cols);
      return { eq: (col: string, val: string) => { eq(col, val); return { maybeSingle: async () => ({ data: recipe, error: null }) }; } };
    },
  }));
  vi.doMock('./_lib/supabase.js', () => ({
    getServerSupabase: () => ({ from }),
    modelFor: (s: { task_models?: Record<string, string>; gemini_model: string }, task: string) =>
      s.task_models?.[task] || s.gemini_model,
    thinkingFor: (task: string) => !['translate', 'tag', 'nutrition'].includes(task),
    getSettings: vi.fn().mockResolvedValue({ gemini_model: 'main-model', task_models: { ask: 'ask-model' }, temperature_unit: 'C' }),
    resolveApiKey: () => 'key',
    getUserId: vi.fn().mockResolvedValue(userId),
    userCanReadRecipe,
  }));
  vi.doMock('./_lib/cache.js', () => ({ getCached: vi.fn(), makeCacheKey: vi.fn(), setCached: vi.fn() }));
  vi.doMock('./_lib/rateLimit.js', () => ({ checkRateLimit }));
  vi.doMock('./_lib/sentry.js', () => ({ captureException: vi.fn() }));
  vi.doMock('./_lib/gemini.js', () => ({
    getGeminiClient: () => ({}),
    describeGeminiError: (err: unknown, fallback: string) => {
      const raw = err instanceof Error ? err.message : '';
      return raw && !raw.trimStart().startsWith('{')
        ? { status: 500, message: raw, retryable: true }
        : { status: 500, message: fallback, retryable: true };
    },
    generateJson,
  }));
  const mod = await import('./scale');
  return { handler: mod.default, userCanReadRecipe, checkRateLimit, generateJson, from, select, eq };
}

function ask(body: Record<string, unknown>) {
  return { method: 'POST', headers: { authorization: 'Bearer t' }, body: { action: 'ask', recipeId, ...body } } as unknown as VercelRequest;
}

describe('/api/scale, action ask', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('answers a question about the recipe', async () => {
    const { handler, generateJson } = await loadHandler();
    const res = createResponse();

    await handler(ask({ question: 'Geht auch TK-Spinat?', language: 'de' }), res);

    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ answer: 'Ja, nimm 400 g TK-Spinat und drück ihn gut aus.' });
    const [, model, prompt, log, options] = generateJson.mock.calls[0];
    expect(model).toBe('ask-model');
    expect(log).toMatchObject({ endpoint: 'ask', userId: 'user-1' });
    expect(options.responseSchema).toBeDefined();
    // A judgement, not a rewrite: reasoning stays on.
    expect(options.thinking).toBe(true);
    expect(prompt).toContain('Geht auch TK-Spinat?');
    expect(prompt).toContain('German');
  });

  it('reads the recipe from the database, not from the request', async () => {
    const { handler, generateJson, from, eq } = await loadHandler();
    const res = createResponse();

    await handler(ask({ question: 'Was kann ich statt Ricotta nehmen?', title: 'Something else entirely', ingredients: [{ name: 'poison' }] }), res);

    expect(res.statusCode).toBe(200);
    expect(from).toHaveBeenCalledWith('recipes');
    expect(eq).toHaveBeenCalledWith('id', recipeId);
    const prompt = generateJson.mock.calls[0][2] as string;
    expect(prompt).toContain('Spinatlasagne');
    expect(prompt).toContain('500 g Blattspinat, frisch');
    expect(prompt).not.toContain('Something else entirely');
    expect(prompt).not.toContain('poison');
  });

  it('refuses without sign-in, before any work', async () => {
    const { handler, generateJson, checkRateLimit } = await loadHandler({ userId: null });
    const res = createResponse();

    await handler(ask({ question: 'Geht das?' }), res);

    expect(res.statusCode).toBe(401);
    expect(checkRateLimit).not.toHaveBeenCalled();
    expect(generateJson).not.toHaveBeenCalled();
  });

  it('refuses a recipe the caller cannot read, without spending the allowance', async () => {
    const { handler, generateJson, checkRateLimit, userCanReadRecipe } = await loadHandler({ canRead: false });
    const res = createResponse();

    await handler(ask({ question: 'Geht das?' }), res);

    expect(userCanReadRecipe).toHaveBeenCalledWith(expect.anything(), recipeId, 'user-1');
    expect(res.statusCode).toBe(403);
    expect(checkRateLimit).not.toHaveBeenCalled();
    expect(generateJson).not.toHaveBeenCalled();
  });

  it('says so when the recipe is gone', async () => {
    const { handler, generateJson } = await loadHandler({ recipe: null });
    const res = createResponse();

    await handler(ask({ question: 'Geht das?' }), res);

    expect(res.statusCode).toBe(404);
    expect(generateJson).not.toHaveBeenCalled();
  });

  it('stops at the daily allowance', async () => {
    const { handler, generateJson } = await loadHandler({ allowed: false });
    const res = createResponse();

    await handler(ask({ question: 'Geht das?' }), res);

    expect(res.statusCode).toBe(429);
    expect(generateJson).not.toHaveBeenCalled();
  });

  it('sends the conversation so far with a follow-up', async () => {
    const { handler, generateJson } = await loadHandler();
    const res = createResponse();

    await handler(ask({
      question: 'Und wie lange auftauen?',
      history: [{ question: 'Geht TK-Spinat?', answer: 'Ja, 400 g, gut ausgedrückt.' }],
    }), res);

    expect(res.statusCode).toBe(200);
    const prompt = generateJson.mock.calls[0][2] as string;
    expect(prompt).toContain('Geht TK-Spinat?');
    expect(prompt).toContain('Ja, 400 g, gut ausgedrückt.');
    expect(prompt.indexOf('Ja, 400 g')).toBeLessThan(prompt.indexOf('Und wie lange auftauen?'));
  });

  it('refuses a conversation longer than the form allows', async () => {
    const { handler, generateJson } = await loadHandler();
    const res = createResponse();
    const turn = { question: 'q', answer: 'a' };

    await handler(ask({ question: 'Noch eine?', history: Array(6).fill(turn) }), res);

    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({ error: 'Too many follow-up questions. Start a new conversation.' });
    expect(generateJson).not.toHaveBeenCalled();
  });

  it('refuses an empty or overlong question in words of its own', async () => {
    const empty = await loadHandler();
    const res1 = createResponse();
    await empty.handler(ask({ question: '   ' }), res1);
    expect(res1.statusCode).toBe(400);
    expect(res1.body).toEqual({ error: 'Please type a question.' });

    const long = await loadHandler();
    const res2 = createResponse();
    await long.handler(ask({ question: 'x'.repeat(501) }), res2);
    expect(res2.statusCode).toBe(400);
    expect(res2.body).toEqual({ error: 'That question is too long.' });
  });

  it('answers an unusable model reply with a 500 in our words, not a 400 in Zod’s', async () => {
    const { handler } = await loadHandler({ generated: { answer: '' } });
    const res = createResponse();

    await handler(ask({ question: 'Geht das?' }), res);

    expect(res.statusCode).toBe(500);
    expect(res.body).toEqual({ error: 'The AI gave no usable answer. Please try again.' });
  });

  it('leaves scaling as it was for a request without an action', async () => {
    const { handler, generateJson } = await loadHandler({ generated: [{ amount: '400g', name: 'flour', details: '' }] });
    const res = createResponse();

    await handler({ method: 'POST', headers: {}, body: { ingredients: [{ amount: '200g', name: 'flour', details: '' }], currentServings: 2, targetServings: 4 } } as VercelRequest, res);

    expect(res.statusCode).toBe(200);
    expect(generateJson.mock.calls[0][3]).toMatchObject({ endpoint: 'scale' });
  });
});
