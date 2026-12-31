import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Record<string, unknown>;

const state = vi.hoisted(() => ({
  tables: {} as Record<string, Row[]>,
  failSelectFrom: null as string | null,
  failInsertInto: null as string | null,
}));
const addCover = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));

vi.mock('@/hooks/useRecipeImages', () => ({ addCoverToGallery: addCover }));
vi.mock('@/lib/supabase', () => {
  const from = (table: string) => {
    let op: 'select' | 'insert' = 'select';
    let payload: Row[] = [];
    const filters: ((r: Row) => boolean)[] = [];
    const orders: string[] = [];
    let one: 'single' | 'maybe' | null = null;
    const run = async () => {
      const rows = (state.tables[table] ??= []);
      if (op === 'insert') {
        if (state.failInsertInto === table) return { data: null, error: { message: 'refused' } };
        const made = payload.map((r, i) => ({ id: `${table}-${rows.length + i}`, ...r }));
        rows.push(...made);
        return { data: one ? made[0] : made, error: null };
      }
      if (state.failSelectFrom === table) return { data: null, error: { message: 'refused' } };
      let out = rows.filter((r) => filters.every((f) => f(r)));
      for (const col of [...orders].reverse()) out = [...out].sort((a, b) => (a[col] as number | string) < (b[col] as number | string) ? -1 : (a[col] as number | string) > (b[col] as number | string) ? 1 : 0);
      return { data: one ? (out[0] ?? null) : out, error: null };
    };
    const b = {
      select() { return b; },
      insert(p: Row | Row[]) { op = 'insert'; payload = Array.isArray(p) ? p : [p]; return b; },
      eq(c: string, v: unknown) { filters.push((r) => r[c] === v); return b; },
      order(c: string) { orders.push(c); return b; },
      single() { one = 'single'; return b; },
      maybeSingle() { one = 'maybe'; return b; },
      then(res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) { return run().then(res, rej); },
    };
    return b;
  };
  return { supabase: { from } };
});

import { adoptRecipe } from './adoptRecipe';

const ME = 'me';
const ORIGINAL = { id: 'orig', title: 'Soup', image_url: 'https://proj.supabase.co/storage/v1/object/public/recipe-images/a.jpg', ingredients: [], instructions: 'stir' };

beforeEach(() => {
  state.failSelectFrom = null;
  state.failInsertInto = null;
  addCover.mockClear();
  state.tables = {
    recipes: [],
    recipe_translations: [],
    recipe_images: [
      { id: 'i2', recipe_id: 'orig', user_id: 'anna', url: 'https://proj.supabase.co/b.jpg', storage_path: 'b.jpg', source: 'upload', sort_order: 1, created_at: '2' },
      { id: 'i1', recipe_id: 'orig', user_id: 'anna', url: 'https://site.example/a.jpg', storage_path: null, source: 'website', sort_order: 0, created_at: '1' },
      { id: 'x', recipe_id: 'other', user_id: 'anna', url: 'https://x', storage_path: null, source: 'website', sort_order: 0, created_at: '1' },
    ],
  };
  vi.stubEnv('VITE_SUPABASE_URL', 'https://proj.supabase.co');
});

describe('adoptRecipe', () => {
  it('copies the original\'s gallery rows onto the new recipe for the adopter, same files, in order', async () => {
    const id = await adoptRecipe(ORIGINAL, ME);
    const rows = state.tables.recipe_images.filter((r) => r.recipe_id === id);
    expect(rows.map((r) => r.url)).toEqual(['https://site.example/a.jpg', 'https://proj.supabase.co/b.jpg']);
    expect(rows.every((r) => r.user_id === ME)).toBe(true);
    expect(rows[1]).toMatchObject({ storage_path: 'b.jpg', source: 'upload', sort_order: 1 });
    // The original's created_at, so rows tied on sort_order keep their order.
    expect(rows.map((r) => r.created_at)).toEqual(['1', '2']);
  });

  it('takes everything the recipe knows about itself, and nothing that is its owner\'s', async () => {
    const id = await adoptRecipe({
      ...ORIGINAL, yield_unit: 'pieces', servings: 50, original_servings: 50, embedding: '[0.1,0.2]', search_keywords: 'suppe soup',
      ask_questions: [{ en: {}, de: {} }], dish_look: 'A red soup.', sketch_ingredients: ['a carrot'], cover_shows_dish: true, preferred_language: 'de',
      notes: 'private', rating: 5, is_favourite: true, public_share_token: 'secret',
    }, ME);
    const copy = state.tables.recipes.find((r) => r.id === id)!;
    expect(copy).toMatchObject({
      user_id: ME, copied_from_recipe_id: 'orig', yield_unit: 'pieces', servings: 50, embedding: '[0.1,0.2]', search_keywords: 'suppe soup',
      ask_questions: [{ en: {}, de: {} }], dish_look: 'A red soup.', sketch_ingredients: ['a carrot'], cover_shows_dish: true, preferred_language: 'de',
    });
    for (const own of ['notes', 'rating', 'is_favourite', 'public_share_token']) expect(copy).not.toHaveProperty(own);
  });

  it('adds the copy\'s cover as a row when no copied row names it, as website for another site', async () => {
    const id = await adoptRecipe({ ...ORIGINAL, image_url: 'https://site.example/cover.jpg' }, ME);
    expect(addCover).toHaveBeenCalledWith(id, ME, 'https://site.example/cover.jpg', 'website');
  });

  it('does not add the cover again when a copied row names it', async () => {
    await adoptRecipe({ ...ORIGINAL, image_url: 'https://site.example/a.jpg' }, ME);
    expect(addCover).not.toHaveBeenCalled();
  });

  it('still returns the new id when the gallery read or insert fails', async () => {
    state.failSelectFrom = 'recipe_images';
    await expect(adoptRecipe(ORIGINAL, ME)).resolves.toMatch(/^recipes-/);
    state.failSelectFrom = null;
    state.failInsertInto = 'recipe_images';
    state.tables.recipes = [];
    await expect(adoptRecipe(ORIGINAL, ME)).resolves.toMatch(/^recipes-/);
  });
});
