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

async function loadHandler(generated: unknown, updateErrors: Array<{ code: string; message: string } | null> = []) {
  vi.resetModules();
  // One answer per update, in order; null (stored) once the list runs out.
  const secondEq = vi.fn();
  const firstEq = vi.fn(() => Object.assign(Promise.resolve({ error: updateErrors.shift() ?? null }), { eq: secondEq }));
  const update = vi.fn(() => ({ eq: firstEq }));
  const canEditRecipe = vi.fn().mockResolvedValue(true);
  vi.doMock('./_lib/supabase.js', () => ({
    getServerSupabase: () => ({ from: () => ({ update }) }),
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
    canEditRecipe,
  }));
  vi.doMock('./_lib/cache.js', () => ({
    getCached: vi.fn().mockResolvedValue(null),
    makeCacheKey: vi.fn(() => 'tag-key'),
    setCached: vi.fn(),
  }));
  vi.doMock('./_lib/rateLimit.js', () => ({
    checkRateLimit: vi.fn().mockResolvedValue({ allowed: true, used: 0, limit: 100, remaining: 100 }),
  }));
  const generateJson = vi.fn().mockResolvedValue(generated);
  vi.doMock('./_lib/gemini.js', () => ({
    EMBEDDING_MODEL: 'gemini-embedding-2',
    getGeminiClient: () => ({ models: { embedContent: vi.fn().mockResolvedValue({ embeddings: [{ values: [0.1] }] }) } }),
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
  const mod = await import('./tag');
  const enrich = await import('./_lib/enrich');
  return { handler: mod.default, enrich, update, firstEq, secondEq, canEditRecipe, generateJson };
}

describe('/api/tag', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('filters Gemini tags to supported tags', async () => {
    const { handler } = await loadHandler({ tags: ['Dessert', 'Unsupported'], search_words: [] });
    const res = createResponse();

    await handler({ method: 'POST', headers: {}, body: { recipeId: '550e8400-e29b-41d4-a716-446655440000', title: 'Cake', ingredients: ['cream'] } } as VercelRequest, res);

    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ tags: ['Dessert'] });
  });

  // canEditRecipe has decided. The caller's own id used to be asked for again
  // in the write, so the admin's Regenerate stored nothing and said it had.
  it('stores it on the recipe itself, whoever may edit it', async () => {
    const { handler, firstEq, secondEq } = await loadHandler({ tags: ['Dessert'], search_words: [] });
    const res = createResponse();
    await handler({ method: 'POST', headers: {}, body: { recipeId: '550e8400-e29b-41d4-a716-446655440000', title: 'Cake', ingredients: ['cream'] } } as VercelRequest, res);
    expect(res.statusCode).toBe(200);
    expect(firstEq).toHaveBeenCalledWith('id', '550e8400-e29b-41d4-a716-446655440000');
    expect(secondEq).not.toHaveBeenCalled();
  });

  it('rejects recipes the user may not edit', async () => {
    const { handler, canEditRecipe } = await loadHandler({ tags: ['Dessert'], search_words: [] });
    canEditRecipe.mockResolvedValue(false);
    const res = createResponse();

    await handler({ method: 'POST', headers: {}, body: { recipeId: '550e8400-e29b-41d4-a716-446655440000', title: 'Cake', ingredients: ['cream'] } } as VercelRequest, res);

    expect(res.statusCode).toBe(403);
    expect(res.body).toEqual({ error: 'Forbidden' });
  });

  it('rejects Gemini output with no supported tags', async () => {
    const { handler } = await loadHandler({ tags: ['Unsupported'], search_words: ['kuchen'] });
    const res = createResponse();

    await handler({ method: 'POST', headers: {}, body: { recipeId: '550e8400-e29b-41d4-a716-446655440000', title: 'Cake', ingredients: ['cream'] } } as VercelRequest, res);

    expect(res.statusCode).toBe(500);
    expect(res.body).toEqual({ error: 'The AI returned no supported tags.' });
  });

  it('asks the model not to spend time reasoning', async () => {
    // Choosing from a fixed list is classification, and this runs after every
    // save: it is half of what the spinner on a new card waits for.
    const { handler, generateJson } = await loadHandler({ tags: ['Dessert'], search_words: [] });
    const res = createResponse();

    await handler({ method: 'POST', headers: {}, body: { recipeId: '550e8400-e29b-41d4-a716-446655440000', title: 'Cake', ingredients: ['cream'] } } as VercelRequest, res);

    expect(res.statusCode).toBe(200);
    expect(generateJson.mock.calls[0][4]).toMatchObject({ thinking: false });
  });

  // Migration 0080: the same call writes the words the vault search finds the
  // recipe by in German and English.
  const REQUEST = { method: 'POST', headers: {}, body: { recipeId: '550e8400-e29b-41d4-a716-446655440000', title: 'Rührei', ingredients: ['Eier'] } } as VercelRequest;

  it('stores the search words with the tags, cleaned', async () => {
    const { handler, update } = await loadHandler({
      tags: ['Breakfast'],
      search_words: ['Eier', 'eggs', '  Rührei ', 'scrambled eggs', 'eggs', '%_*', 'x'.repeat(60)],
    });
    const res = createResponse();
    await handler(REQUEST, res);

    expect(res.body).toEqual({ tags: ['Breakfast'] });
    expect(update).toHaveBeenCalledTimes(1);
    expect((update.mock.calls[0] as unknown[])[0]).toMatchObject({
      tags: ['Breakfast'],
      // Lower case, no duplicates, no wildcard characters, nothing overlong.
      search_keywords: 'eier eggs rührei scrambled eggs',
    });
  });

  it('still tags a recipe when the model leaves the search words out', async () => {
    const { handler, update } = await loadHandler({ tags: ['Breakfast'] });
    const res = createResponse();
    await handler(REQUEST, res);

    expect(res.statusCode).toBe(200);
    expect((update.mock.calls[0] as unknown[])[0]).not.toHaveProperty('search_keywords');
  });

  it('stores the tags without the words until the migration has added the column', async () => {
    const { handler, update } = await loadHandler(
      { tags: ['Breakfast'], search_words: ['eier', 'eggs'] },
      [{ code: 'PGRST204', message: "Could not find the 'search_keywords' column of 'recipes' in the schema cache" }],
    );
    const res = createResponse();
    await handler(REQUEST, res);

    expect(res.statusCode).toBe(200);
    expect(update).toHaveBeenCalledTimes(2);
    expect((update.mock.calls[1] as unknown[])[0]).toEqual({ tags: ['Breakfast'], embedding: [0.1], ask_questions: [], dish_look: '', sketch_ingredients: [] });
  });

  // Migration 0083: the same call writes questions for "Ask about this recipe".
  const PIZZA_QUESTION = {
    label_en: 'No pizza stone?', question_en: 'Can I bake this on a tray instead of a stone?',
    label_de: 'Kein Pizzastein?', question_de: 'Kann ich das auf einem Blech statt auf einem Stein backen?',
  };

  it('stores the questions with the tags, in both languages, cleaned', async () => {
    const { handler, update } = await loadHandler({
      tags: ['Italian'],
      search_words: [],
      ask_questions: [
        { ...PIZZA_QUESTION, label_en: '  No pizza\nstone? ' },
        PIZZA_QUESTION, // the same question again
        { ...PIZZA_QUESTION, question_en: 'Overnight dough?', label_de: '' }, // a part missing
        { ...PIZZA_QUESTION, question_en: 'Too long?', label_en: 'x'.repeat(40) }, // a chip text too long to show
        { ...PIZZA_QUESTION, question_en: 'Two?' },
        { ...PIZZA_QUESTION, question_en: 'Three?' },
        { ...PIZZA_QUESTION, question_en: 'Four?' },
      ],
    });
    const res = createResponse();
    await handler(REQUEST, res);

    expect(res.statusCode).toBe(200);
    const stored = ((update.mock.calls[0] as unknown[])[0] as { ask_questions: unknown[] }).ask_questions;
    expect(stored).toEqual([
      { en: { label: 'No pizza stone?', question: 'Can I bake this on a tray instead of a stone?' }, de: { label: 'Kein Pizzastein?', question: 'Kann ich das auf einem Blech statt auf einem Stein backen?' } },
      { en: { label: 'No pizza stone?', question: 'Two?' }, de: { label: 'Kein Pizzastein?', question: 'Kann ich das auf einem Blech statt auf einem Stein backen?' } },
      { en: { label: 'No pizza stone?', question: 'Three?' }, de: { label: 'Kein Pizzastein?', question: 'Kann ich das auf einem Blech statt auf einem Stein backen?' } },
    ]);
  });

  it('stores an empty list when the model gives no questions, so the backfill does not ask again', async () => {
    const { handler, update } = await loadHandler({ tags: ['Breakfast'], search_words: ['eier'] });
    await handler(REQUEST, createResponse());
    expect((update.mock.calls[0] as unknown[])[0]).toMatchObject({ ask_questions: [] });
  });

  it('stores the tags and words without the questions until migration 0083 has run', async () => {
    const { handler, update } = await loadHandler(
      { tags: ['Italian'], search_words: ['pizza'], ask_questions: [PIZZA_QUESTION] },
      [{ code: 'PGRST204', message: "Could not find the 'ask_questions' column of 'recipes' in the schema cache" }],
    );
    const res = createResponse();
    await handler(REQUEST, res);

    expect(res.statusCode).toBe(200);
    expect((update.mock.calls[1] as unknown[])[0]).toEqual({ tags: ['Italian'], embedding: [0.1], search_keywords: 'pizza', dish_look: '', sketch_ingredients: [] });
  });

  it('keeps at most 60 search words', async () => {
    const { enrich } = await loadHandler(null);
    const words = Array.from({ length: 90 }, (_, i) => `wort${i}`);
    expect(enrich.cleanSearchWords(words).split(' ')).toHaveLength(60);
  });

  it('adds search words and questions to an older recipe without touching its tags or the allowance', async () => {
    // The admin's backfill: the owner may have edited the tags since.
    const { enrich, update, generateJson } = await loadHandler({ tags: ['Breakfast'], search_words: ['eier', 'eggs'], ask_questions: [PIZZA_QUESTION], dish_look: 'Soft yellow scrambled eggs on a plate.' });
    const rateLimit = await import('./_lib/rateLimit.js');
    const ctx = {
      supabase: { from: () => ({ update }) },
      client: {},
      settings: { gemini_model: 'gemini-test', temperature_unit: 'C' },
      userId: 'admin',
    } as unknown as Parameters<typeof enrich.addSearchWordsAndQuestions>[0];

    expect(await enrich.addSearchWordsAndQuestions(ctx, { id: 'r1', title: 'Rührei', ingredients: ['Eier'], search_keywords: null, ask_questions: null, dish_look: null })).toBe(true);
    expect(update.mock.calls.map((c) => (c as unknown[])[0])).toEqual([{
      search_keywords: 'eier eggs',
      ask_questions: [{ en: { label: 'No pizza stone?', question: 'Can I bake this on a tray instead of a stone?' }, de: { label: 'Kein Pizzastein?', question: 'Kann ich das auf einem Blech statt auf einem Stein backen?' } }],
      dish_look: 'Soft yellow scrambled eggs on a plate.',
      sketch_ingredients: [],
    }]);
    expect(rateLimit.checkRateLimit).not.toHaveBeenCalled();
    expect(generateJson.mock.calls[0][3]).toMatchObject({ endpoint: 'search-words' });
  });

  it('keeps the search words an older recipe already has, and adds only its questions', async () => {
    const { enrich, update } = await loadHandler({ tags: ['Breakfast'], search_words: [], ask_questions: [] });
    const ctx = {
      supabase: { from: () => ({ update }) },
      client: {},
      settings: { gemini_model: 'gemini-test', temperature_unit: 'C' },
      userId: 'admin',
    } as unknown as Parameters<typeof enrich.addSearchWordsAndQuestions>[0];

    expect(await enrich.addSearchWordsAndQuestions(ctx, { id: 'r1', title: 'Rührei', ingredients: ['Eier'], search_keywords: 'eier eggs', ask_questions: null, dish_look: 'Scrambled eggs.', sketch_ingredients: [] })).toBe(false);
    // An empty list, so the recipe is not read again on the next run.
    expect(update.mock.calls.map((c) => (c as unknown[])[0])).toEqual([{ ask_questions: [] }]);
  });

  // Migration 0084: the same call describes how the dish looks, for its drawing.
  it('stores how the dish looks on one line', async () => {
    const { handler, update } = await loadHandler({ tags: ['Baking'], search_words: [], ask_questions: [], dish_look: '  Triangular shortbread pastries\n topped with hazelnuts. ' });
    await handler(REQUEST, createResponse());
    expect((update.mock.calls[0] as unknown[])[0]).toMatchObject({ dish_look: 'Triangular shortbread pastries topped with hazelnuts.' });
  });

  it('drops a description too long to draw from rather than cutting it', async () => {
    const { enrich } = await loadHandler(null);
    expect(enrich.cleanDishLook('x'.repeat(401))).toBe('');
    expect(enrich.cleanDishLook('A bowl of soup.')).toBe('A bowl of soup.');
  });

  it('stores tags, words and questions without the look until migration 0084 has run', async () => {
    const { handler, update } = await loadHandler(
      { tags: ['Italian'], search_words: ['pizza'], ask_questions: [], dish_look: 'A round pizza.' },
      [{ code: 'PGRST204', message: "Could not find the 'dish_look' column of 'recipes' in the schema cache" }],
    );
    const res = createResponse();
    await handler(REQUEST, res);
    expect(res.statusCode).toBe(200);
    expect((update.mock.calls[1] as unknown[])[0]).toEqual({ tags: ['Italian'], embedding: [0.1], search_keywords: 'pizza', ask_questions: [], sketch_ingredients: [] });
  });

  // Migration 0091: and what to draw beside the dish.
  it('stores the ingredients to draw beside the dish, cleaned and at most three', async () => {
    const { handler, update } = await loadHandler({
      tags: ['Baking'], search_words: [], ask_questions: [], dish_look: 'Spiral cookies.',
      sketch_ingredients: ['  two cinnamon\n sticks. ', 'Two cinnamon sticks', '', 'x'.repeat(61), 'a star anise', 'a vanilla pod', 'half a lemon'],
    });
    await handler(REQUEST, createResponse());
    expect((update.mock.calls[0] as unknown[])[0]).toMatchObject({ sketch_ingredients: ['two cinnamon sticks', 'a star anise', 'a vanilla pod'] });
  });

  it('stores an empty list when nothing fits, so the backfill does not ask again', async () => {
    const { handler, update } = await loadHandler({ tags: ['Baking'], search_words: [], ask_questions: [], dish_look: 'A loaf of bread.' });
    await handler(REQUEST, createResponse());
    expect((update.mock.calls[0] as unknown[])[0]).toMatchObject({ dish_look: 'A loaf of bread.', sketch_ingredients: [] });
  });

  it('stores everything else until migration 0091 has run', async () => {
    const { handler, update } = await loadHandler(
      { tags: ['Dessert'], search_words: ['mousse'], ask_questions: [], dish_look: 'A glass of chocolate mousse.', sketch_ingredients: ['a broken bar of dark chocolate'] },
      [{ code: 'PGRST204', message: "Could not find the 'sketch_ingredients' column of 'recipes' in the schema cache" }],
    );
    const res = createResponse();
    await handler(REQUEST, res);
    expect(res.statusCode).toBe(200);
    expect((update.mock.calls[1] as unknown[])[0]).toEqual({ tags: ['Dessert'], embedding: [0.1], search_keywords: 'mousse', ask_questions: [], dish_look: 'A glass of chocolate mousse.' });
  });

  it('adds only what to draw beside the dish to a recipe that has everything else', async () => {
    const { enrich, update } = await loadHandler({ tags: ['Dessert'], search_words: ['mousse'], ask_questions: [], dish_look: 'A glass of mousse.', sketch_ingredients: ['a broken bar of dark chocolate'] });
    const ctx = {
      supabase: { from: () => ({ update }) },
      client: {},
      settings: { gemini_model: 'gemini-test', temperature_unit: 'C' },
      userId: 'admin',
    } as unknown as Parameters<typeof enrich.addSearchWordsAndQuestions>[0];

    expect(await enrich.addSearchWordsAndQuestions(ctx, { id: 'r1', title: 'Mousse', ingredients: ['Schokolade'], search_keywords: 'mousse', ask_questions: [], dish_look: 'A glass of mousse with cream.', sketch_ingredients: null })).toBe(true);
    // The look it already has is kept.
    expect(update.mock.calls.map((c) => (c as unknown[])[0])).toEqual([{ sketch_ingredients: ['a broken bar of dark chocolate'] }]);
  });

  it('asks the model again rather than serving a look written before the rule on near relatives', async () => {
    const { handler } = await loadHandler({ tags: ['Breakfast'], search_words: [] });
    const cache = await import('./_lib/cache.js');
    await handler(REQUEST, createResponse());
    expect(vi.mocked(cache.makeCacheKey).mock.calls[0][0]).toBe('tag-v5');
  });

  it('asks for what sets the dish apart from the familiar one an image model would paint instead', async () => {
    const { TAG_TEMPLATE } = await import('./_lib/prompts.js');
    expect(TAG_TEMPLATE).toContain('nearest familiar relative');
    // The example that showed it: Franzbrötchen came out as cinnamon rolls.
    expect(TAG_TEMPLATE).toMatch(/Franzbrötchen[\s\S]*not round cinnamon rolls/);
  });
});
