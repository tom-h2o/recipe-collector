import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * What a recipe makes (migration 0088): the admin's backfill for recipes
 * saved before the unit existed, and the nutrition estimate, which is shown
 * "per piece" / "per loaf" and must be worked out for that.
 */
const h = vi.hoisted(() => ({
  generateJson: vi.fn(),
  checkRateLimit: vi.fn(),
  updates: [] as { payload: Record<string, unknown>; filters: [string, unknown][] }[],
  cacheKeys: [] as unknown[],
}));

vi.mock('./supabase.js', () => ({
  modelFor: (s: { gemini_model: string }) => s.gemini_model,
  thinkingFor: (task: string) => !['translate', 'tag', 'nutrition'].includes(task),
}));
vi.mock('./gemini.js', () => ({ generateJson: h.generateJson, EMBEDDING_MODEL: 'embedding' }));
vi.mock('./rateLimit.js', () => ({ checkRateLimit: h.checkRateLimit }));
vi.mock('./cache.js', () => ({
  getCached: vi.fn().mockResolvedValue(null),
  setCached: vi.fn(),
  makeCacheKey: (kind: string, parts: unknown) => { h.cacheKeys.push({ kind, parts }); return `${kind}-key`; },
}));

import { addYieldUnit, estimateNutrition, nutritionServings } from './enrich';
import { yieldPrompt } from './prompts';

const NUTRITION = { calories: 120, protein_g: 2, carbs_g: 15, fat_g: 6, fiber_g: 1 };

function ctx() {
  const from = () => ({
    update: (payload: Record<string, unknown>) => {
      const entry = { payload, filters: [] as [string, unknown][] };
      h.updates.push(entry);
      const chain = {
        eq: (column: string, value: unknown) => { entry.filters.push([column, value]); return chain; },
        then: (resolve: (v: unknown) => unknown) => Promise.resolve({ error: null }).then(resolve),
      };
      return chain;
    },
  });
  return { supabase: { from }, client: {}, settings: { gemini_model: 'model', temperature_unit: 'C' }, userId: 'admin' } as unknown as Parameters<typeof addYieldUnit>[0];
}

const recipe = (fields: Record<string, unknown>) => ({ id: 'r1', title: 'Plätzchen', description: '', ingredients: [{ amount: '500 g', name: 'Mehl' }], instructions: 'Backen.', ...fields });

beforeEach(() => {
  vi.clearAllMocks();
  h.updates.length = 0;
  h.cacheKeys.length = 0;
  h.checkRateLimit.mockResolvedValue({ allowed: true, limit: 100 });
});

describe('addYieldUnit', () => {
  it('keeps a number that already counts the unit, and leaves the nutrition alone', async () => {
    h.generateJson.mockResolvedValueOnce({ servings: 50, yield_unit: 'pieces' });
    const result = await addYieldUnit(ctx(), recipe({ servings: 50, original_servings: 50, nutrition: NUTRITION }));
    expect(result).toEqual({ servings: 50, yield_unit: 'pieces', nutritionRedone: false });
    expect(h.updates.map((u) => u.payload)).toEqual([{ yield_unit: 'pieces' }]);
    expect(h.generateJson).toHaveBeenCalledTimes(1);
    expect(h.generateJson.mock.calls[0][3]).toMatchObject({ endpoint: 'yield-unit', recipeId: 'r1' });
    // Maintenance: from no one's allowance.
    expect(h.checkRateLimit).not.toHaveBeenCalled();
  });

  it('replaces portions of something baked whole, and estimates the nutrition again for anyone\'s recipe', async () => {
    h.generateJson
      .mockResolvedValueOnce({ servings: 1, yield_unit: 'loaf' })
      .mockResolvedValueOnce(NUTRITION);
    const result = await addYieldUnit(ctx(), recipe({ title: 'Bananenbrot', servings: 10, original_servings: 10, nutrition: { calories: 250 } }));
    expect(result).toEqual({ servings: 1, yield_unit: 'loaf', nutritionRedone: true });
    // Both numbers: the recipe scales from original_servings.
    expect(h.updates[0].payload).toEqual({ yield_unit: 'loaf', servings: 1, original_servings: 1 });
    expect(h.updates[1].payload).toEqual({ nutrition: NUTRITION });
    // The admin is not the owner: no owner filter, or nothing would be stored.
    expect(h.updates[1].filters).toEqual([['id', 'r1']]);
    expect(h.generateJson.mock.calls[1][2]).toContain('Servings: 1 loaf (give the values per loaf');
    expect(h.checkRateLimit).not.toHaveBeenCalled();
  });

  it('keeps the owner\'s number for a recipe in servings, and takes the AI\'s only when there was none', async () => {
    h.generateJson.mockResolvedValueOnce({ servings: 4, yield_unit: 'servings' });
    await addYieldUnit(ctx(), recipe({ servings: 10, original_servings: 10, nutrition: NUTRITION }));
    expect(h.updates[0].payload).toEqual({ yield_unit: 'servings' });

    h.updates.length = 0;
    h.generateJson.mockResolvedValueOnce({ servings: 4, yield_unit: 'servings' }).mockResolvedValueOnce(NUTRITION);
    const result = await addYieldUnit(ctx(), recipe({ servings: null, original_servings: null, nutrition: NUTRITION }));
    expect(h.updates[0].payload).toEqual({ yield_unit: 'servings', servings: 4, original_servings: 4 });
    expect(result.nutritionRedone).toBe(true);
  });

  it('keeps the stored number when the AI gives none for another unit', async () => {
    h.generateJson.mockResolvedValueOnce({ servings: null, yield_unit: 'pieces' });
    const result = await addYieldUnit(ctx(), recipe({ servings: 24, original_servings: 24, nutrition: null }));
    expect(result.servings).toBe(24);
    expect(h.updates[0].payload).toEqual({ yield_unit: 'pieces' });
  });

  it('stores the unit even when the new estimate fails', async () => {
    h.generateJson
      .mockResolvedValueOnce({ servings: 1, yield_unit: 'cake' })
      .mockRejectedValueOnce(new Error('model unavailable'));
    const result = await addYieldUnit(ctx(), recipe({ servings: null, nutrition: NUTRITION }));
    expect(result).toEqual({ servings: 1, yield_unit: 'cake', nutritionRedone: false });
    expect(h.updates[0].payload).toEqual({ yield_unit: 'cake', servings: 1, original_servings: 1 });
  });

  it('refuses a unit outside the list', async () => {
    h.generateJson.mockResolvedValueOnce({ servings: 3, yield_unit: 'Stück' });
    await expect(addYieldUnit(ctx(), recipe({ servings: 3 }))).rejects.toThrow();
    expect(h.updates).toEqual([]);
  });
});

describe('the nutrition estimate', () => {
  it('asks per piece for a recipe that makes pieces, under a key of its own', async () => {
    h.generateJson.mockResolvedValueOnce(NUTRITION);
    await estimateNutrition(ctx(), recipe({ servings: 50, yield_unit: 'pieces' }));
    expect(h.generateJson.mock.calls[0][2]).toContain('Servings: 50 pieces (give the values per piece, so divide the whole recipe by 50)');
    expect(h.cacheKeys).toEqual([{ kind: 'nutrition', parts: expect.objectContaining({ servings: 50, yieldUnit: 'pieces' }) }]);
    // A person's own save is still charged, and stored for the owner only.
    expect(h.checkRateLimit).toHaveBeenCalledTimes(1);
    expect(h.updates[0].filters).toEqual([['id', 'r1'], ['user_id', 'admin']]);
  });

  it('is unchanged for a recipe in servings, so its cached answers still count', async () => {
    h.generateJson.mockResolvedValueOnce(NUTRITION);
    await estimateNutrition(ctx(), recipe({ servings: 4, yield_unit: 'servings' }));
    expect(h.generateJson.mock.calls[0][2]).toContain('Servings: 4\n');
    expect(h.cacheKeys).toEqual([{ kind: 'nutrition', parts: { ingredientText: '500 g Mehl', servings: 4 } }]);
  });

  it('says the number plainly for servings and an unknown count', () => {
    expect(nutritionServings(4, 'servings')).toBe(4);
    expect(nutritionServings(4, null)).toBe(4);
    expect(nutritionServings(null, 'pieces')).toBeNull();
    expect(nutritionServings(2, 'tray')).toBe('2 trays (give the values per tray, so divide the whole recipe by 2)');
  });
});

describe('the yield prompt', () => {
  it('names the stored number, or says there is none', () => {
    expect(yieldPrompt('Kuchen', '', 12, 'Mehl', 'Backen.')).toContain('The recipe is stored as making: 12.');
    expect(yieldPrompt('Kuchen', '', null, 'Mehl', 'Backen.')).toContain('The recipe is stored as making: no number.');
  });
});
