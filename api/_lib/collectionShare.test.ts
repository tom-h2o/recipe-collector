import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
const copyPicturesMock = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
const copyGalleryMock = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
vi.mock('./pictureCopies.js', () => ({ copyPictures: copyPicturesMock, copyGallery: copyGalleryMock }));

import {
  acceptCollectionShare,
  collectionNameFor,
  isSameRecipe,
  MAX_COLLECTION_SHARE,
  prepareCollectionShare,
} from './collectionShare';

type Row = Record<string, unknown>;

/**
 * Tables in memory, answering the queries collectionShare.ts makes the way
 * PostgREST would: filters, order, range, column lists, inserts that return
 * their rows, and recipe_collections' primary key. `failInsertInto` makes
 * every insert into that table fail, as a database refusal would.
 */
function memoryDb(tables: Record<string, Row[]>, options: { users?: Record<string, Row>; failInsertInto?: string } = {}) {
  const rowsOf = (table: string) => (tables[table] ??= []);
  const from = (table: string) => {
    let op: 'select' | 'insert' | 'delete' = 'select';
    let payload: Row | Row[] = [];
    let columns = '*';
    const filters: ((row: Row) => boolean)[] = [];
    let order: { column: string; ascending: boolean } | null = null;
    let range: [number, number] | null = null;

    const pick = (row: Row) =>
      columns === '*' ? { ...row } : Object.fromEntries(columns.split(',').map((c) => c.trim()).map((c) => [c, row[c]]));

    const run = async (): Promise<{ data: Row[] | null; error: { message: string } | null }> => {
      if (op === 'insert') {
        if (options.failInsertInto === table) return { data: null, error: { message: `insert into ${table} refused` } };
        const list = (Array.isArray(payload) ? payload : [payload]).map((r) => ({
          ...(table === 'recipe_collections' ? { added_at: new Date().toISOString() } : { id: randomUUID() }),
          ...r,
        }));
        if (table === 'recipe_collections') {
          const keys = new Set(rowsOf(table).map((r) => `${r.collection_id}/${r.recipe_id}`));
          for (const r of list) {
            const key = `${r.collection_id}/${r.recipe_id}`;
            if (keys.has(key)) return { data: null, error: { message: 'duplicate key value violates unique constraint' } };
            keys.add(key);
          }
        }
        rowsOf(table).push(...list);
        return { data: list.map(pick), error: null };
      }
      const matching = rowsOf(table).filter((row) => filters.every((f) => f(row)));
      if (op === 'delete') {
        tables[table] = rowsOf(table).filter((row) => !matching.includes(row));
        return { data: null, error: null };
      }
      let out = [...matching];
      if (order) {
        const { column, ascending } = order;
        out.sort((a, b) => (String(a[column]) < String(b[column]) ? -1 : String(a[column]) > String(b[column]) ? 1 : 0) * (ascending ? 1 : -1));
      }
      if (range) out = out.slice(range[0], range[1] + 1);
      return { data: out.map(pick), error: null };
    };

    const builder = {
      select(c = '*') { columns = c; return builder; },
      insert(p: Row | Row[]) { op = 'insert'; payload = p; return builder; },
      delete() { op = 'delete'; return builder; },
      eq(column: string, value: unknown) { filters.push((r) => r[column] === value); return builder; },
      in(column: string, values: unknown[]) { filters.push((r) => values.includes(r[column])); return builder; },
      order(column: string, opts: { ascending?: boolean } = {}) { order = { column, ascending: opts.ascending ?? true }; return builder; },
      range(a: number, b: number) { range = [a, b]; return builder; },
      async maybeSingle() { const { data, error } = await run(); return { data: data?.[0] ?? null, error }; },
      async single() {
        const { data, error } = await run();
        return data?.length === 1 ? { data: data[0], error } : { data: null, error: error ?? { message: 'not one row' } };
      },
      then(resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) { return run().then(resolve, reject); },
    };
    return builder;
  };
  const supabase = {
    from,
    auth: { admin: { getUserById: async (id: string) => ({ data: { user: options.users?.[id] ?? null }, error: null }) } },
  } as unknown as SupabaseClient;
  return { supabase, tables };
}

const URL = 'https://proj.supabase.co';
const OWN = (name: string) => `${URL}/storage/v1/object/public/recipe-images/${name}.jpg`;
const SENDER = 'sender-1';
const RECIPIENT = 'recipient-1';
const OTHER = 'linked-1';
const COLLECTION = 'col-1';

function recipe(id: string, user: string, extra: Row = {}): Row {
  return { id, user_id: user, title: `Recipe ${id}`, instructions: `Method of ${id}`, ingredients: [], tags: [], source_url: null, image_url: null, ...extra };
}

/** Anna's "Christmas baking": three of hers, added a day apart, and one of a connected account. */
function annasShelf(extra: Record<string, Row[]> = {}) {
  return {
    collections: [{ id: COLLECTION, user_id: SENDER, name: 'Christmas baking' }],
    recipe_collections: [
      { collection_id: COLLECTION, recipe_id: 'r1', added_at: '2026-12-01T10:00:00Z' },
      { collection_id: COLLECTION, recipe_id: 'r2', added_at: '2026-12-03T10:00:00Z' },
      { collection_id: COLLECTION, recipe_id: 'theirs', added_at: '2026-12-04T10:00:00Z' },
      { collection_id: COLLECTION, recipe_id: 'r3', added_at: '2026-12-02T10:00:00Z' },
    ],
    recipes: [
      recipe('r1', SENDER, { title: 'Vanillekipferl', image_url: OWN('kipferl') }),
      recipe('r2', SENDER, { title: 'Zimtsterne', image_url: 'https://tracker.example/pixel.gif' }),
      recipe('r3', SENDER, { title: 'Stollen', source_url: 'https://example.com/stollen', image_url: OWN('stollen') }),
      recipe('theirs', OTHER, { title: 'Lebkuchen', image_url: OWN('lebkuchen') }),
    ],
    recipe_translations: [
      { id: 't1', recipe_id: 'r1', language_code: 'en', title: 'Vanilla crescents', description: null, instructions: 'Shape', ingredients: [] },
      { id: 't2', recipe_id: 'theirs', language_code: 'en', title: 'Gingerbread', description: null, instructions: 'Bake', ingredients: [] },
    ],
    ...extra,
  };
}

const share = { collection_id: COLLECTION, sender_id: SENDER, sender_email: 'anna.schmidt@example.com' };

describe('prepareCollectionShare', () => {
  it('counts the sender\'s own recipes and takes only our own photos for the cover, newest added first', async () => {
    const { supabase } = memoryDb(annasShelf());
    const prepared = await prepareCollectionShare(supabase, SENDER, COLLECTION, URL);
    expect(prepared).toEqual({ kind: 'ok', name: 'Christmas baking', count: 3, pictures: [OWN('stollen'), OWN('kipferl')] });
  });

  it('keeps the cover to four pictures', async () => {
    const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
    const { supabase } = memoryDb({
      collections: [{ id: COLLECTION, user_id: SENDER, name: 'Many' }],
      recipe_collections: ids.map((id, i) => ({ collection_id: COLLECTION, recipe_id: id, added_at: `2026-12-0${i + 1}T00:00:00Z` })),
      recipes: ids.map((id) => recipe(id, SENDER, { image_url: OWN(id) })),
    });
    const prepared = await prepareCollectionShare(supabase, SENDER, COLLECTION, URL);
    expect(prepared.kind === 'ok' && prepared.pictures).toEqual([OWN('f'), OWN('e'), OWN('d'), OWN('c')]);
  });

  it('refuses a collection that is not there, someone else\'s, without own recipes, or too large', async () => {
    const shelf = annasShelf();
    expect(await prepareCollectionShare(memoryDb(shelf).supabase, SENDER, 'nope', URL)).toEqual({ kind: 'not-found' });
    expect(await prepareCollectionShare(memoryDb(annasShelf()).supabase, OTHER, COLLECTION, URL)).toEqual({ kind: 'not-owner' });

    const onlyTheirs = annasShelf({ recipe_collections: [{ collection_id: COLLECTION, recipe_id: 'theirs', added_at: null }] });
    expect(await prepareCollectionShare(memoryDb(onlyTheirs).supabase, SENDER, COLLECTION, URL)).toEqual({ kind: 'empty' });

    const ids = Array.from({ length: MAX_COLLECTION_SHARE + 1 }, (_, i) => `big-${i}`);
    const big = memoryDb({
      collections: [{ id: COLLECTION, user_id: SENDER, name: 'Everything' }],
      recipe_collections: ids.map((id) => ({ collection_id: COLLECTION, recipe_id: id, added_at: null })),
      recipes: ids.map((id) => recipe(id, SENDER)),
    });
    expect(await prepareCollectionShare(big.supabase, SENDER, COLLECTION, URL)).toEqual({ kind: 'too-large', count: MAX_COLLECTION_SHARE + 1 });
  });
});

describe('acceptCollectionShare', () => {
  beforeEach(() => { copyPicturesMock.mockClear(); copyGalleryMock.mockClear(); });

  it('copies the pictures of each recipe it copied, once, and of none it only linked', async () => {
    const { supabase, tables } = memoryDb(annasShelf());
    tables.recipes.push(recipe('had-stollen', RECIPIENT, { title: 'Stollen', source_url: 'https://example.com/stollen', instructions: 'edited' }));
    await acceptCollectionShare(supabase, share, RECIPIENT, 'en');

    const copies = tables.recipes.filter((r) => r.user_id === RECIPIENT && r.id !== 'had-stollen');
    expect(copies).toHaveLength(2);
    expect(copyPicturesMock).toHaveBeenCalledTimes(2);
    for (const [, args] of copyPicturesMock.mock.calls) {
      expect(args).toMatchObject({ ownerOfCopy: RECIPIENT, originalOwner: SENDER });
    }
    const pairs = copyPicturesMock.mock.calls.map(([, a]) => [a.fromRecipeId, a.toRecipeId]);
    expect(pairs.map(([from]) => from).sort()).toEqual(['r1', 'r2']);
    expect(pairs.map(([, to]) => to).sort()).toEqual(copies.map((c) => c.id as string).sort());
  });

  it('copies the gallery of each recipe it copied, and of none it only linked', async () => {
    const { supabase, tables } = memoryDb(annasShelf());
    tables.recipes.push(recipe('had-stollen', RECIPIENT, { title: 'Stollen', source_url: 'https://example.com/stollen', instructions: 'edited' }));
    await acceptCollectionShare(supabase, share, RECIPIENT, 'en');
    const copies = tables.recipes.filter((r) => r.user_id === RECIPIENT && r.id !== 'had-stollen');
    expect(copyGalleryMock).toHaveBeenCalledTimes(2);
    for (const [, args] of copyGalleryMock.mock.calls) expect(args.ownerOfCopy).toBe(RECIPIENT);
    expect(copyGalleryMock.mock.calls.map(([, a]) => a.fromRecipeId).sort()).toEqual(['r1', 'r2']);
    expect(copyGalleryMock.mock.calls.map(([, a]) => a.toRecipeId).sort()).toEqual(copies.map((c) => c.id as string).sort());
  });

  it('copies the sender\'s recipes into a new collection of the same name, in the sender\'s order', async () => {
    const { supabase, tables } = memoryDb(annasShelf());
    const result = await acceptCollectionShare(supabase, share, RECIPIENT, 'en');

    expect(result).toMatchObject({ kind: 'ok', collectionName: 'Christmas baking', copied: 3, alreadyHad: 0, skipped: 1 });
    const copies = tables.recipes.filter((r) => r.user_id === RECIPIENT);
    expect(copies.map((r) => r.title).sort()).toEqual(['Stollen', 'Vanillekipferl', 'Zimtsterne']);
    // The connected account's recipe stays where it was.
    expect(copies.some((r) => r.title === 'Lebkuchen')).toBe(false);

    const mine = tables.collections.filter((c) => c.user_id === RECIPIENT);
    expect(mine).toHaveLength(1);
    const links = tables.recipe_collections.filter((l) => l.collection_id === mine[0].id);
    const titleOf = (id: unknown) => copies.find((r) => r.id === id)?.title;
    const newestFirst = [...links].sort((a, b) => String(b.added_at).localeCompare(String(a.added_at)));
    expect(newestFirst.map((l) => titleOf(l.recipe_id))).toEqual(['Zimtsterne', 'Stollen', 'Vanillekipferl']);

    // The translation travels with its recipe, not with the one left behind.
    const kipferl = copies.find((r) => r.title === 'Vanillekipferl')!;
    expect(tables.recipe_translations.filter((t) => t.recipe_id === kipferl.id).map((t) => t.title)).toEqual(['Vanilla crescents']);
    expect(tables.recipe_translations.filter((t) => t.title === 'Gingerbread')).toHaveLength(1);
  });

  it('opens each copy in the language the sender reads it in, and leaves a recipe the recipient had as it was', async () => {
    const { supabase, tables } = memoryDb(annasShelf());
    const annas = (id: string) => tables.recipes.find((r) => r.id === id)!;
    annas('r1').preferred_language = 'en';
    annas('r3').preferred_language = 'en';
    tables.recipes.push(recipe('had-stollen', RECIPIENT, { title: 'Stollen', source_url: 'https://example.com/stollen', preferred_language: null }));
    await acceptCollectionShare(supabase, share, RECIPIENT, 'de');

    const languageOf = (title: string) => tables.recipes.find((r) => r.user_id === RECIPIENT && r.title === title)!.preferred_language ?? null;
    expect(languageOf('Vanillekipferl')).toBe('en');
    expect(languageOf('Zimtsterne')).toBeNull();
    expect(languageOf('Stollen')).toBeNull();
  });

  it('uses a recipe the recipient already has instead of copying it again', async () => {
    const { supabase, tables } = memoryDb(annasShelf());
    // The same Stollen from an earlier share, and a different Zimtsterne.
    tables.recipes.push(
      recipe('had-stollen', RECIPIENT, { title: 'Stollen', source_url: 'https://example.com/stollen', instructions: 'edited' }),
      recipe('own-zimtsterne', RECIPIENT, { title: 'Zimtsterne', instructions: 'Grandma\'s way' }),
    );
    const result = await acceptCollectionShare(supabase, share, RECIPIENT, 'en');

    expect(result).toMatchObject({ kind: 'ok', copied: 2, alreadyHad: 1 });
    const created = tables.collections.find((c) => c.user_id === RECIPIENT)!;
    const linked = tables.recipe_collections.filter((l) => l.collection_id === created.id).map((l) => l.recipe_id);
    expect(linked).toContain('had-stollen');
    expect(linked).not.toContain('own-zimtsterne');
    expect(tables.recipes.filter((r) => r.user_id === RECIPIENT && r.title === 'Stollen')).toHaveLength(1);
  });

  it('puts a recipe in the new collection once, though two of the sender\'s match it', async () => {
    const shelf = annasShelf();
    shelf.recipes.push(recipe('r4', SENDER, { title: 'Stollen', source_url: 'https://example.com/stollen' }));
    shelf.recipe_collections.push({ collection_id: COLLECTION, recipe_id: 'r4', added_at: '2026-12-05T10:00:00Z' });
    const { supabase, tables } = memoryDb(shelf);
    tables.recipes.push(recipe('had-stollen', RECIPIENT, { title: 'Stollen', source_url: 'https://example.com/stollen' }));

    const result = await acceptCollectionShare(supabase, share, RECIPIENT, 'en');
    expect(result).toMatchObject({ kind: 'ok', copied: 2, alreadyHad: 2 });
    const created = tables.collections.find((c) => c.user_id === RECIPIENT)!;
    expect(tables.recipe_collections.filter((l) => l.collection_id === created.id)).toHaveLength(3);
  });

  it('leaves no empty collection when the links fail, and a second try copies nothing twice', async () => {
    const failing = memoryDb(annasShelf(), { failInsertInto: 'recipe_collections' });
    await expect(acceptCollectionShare(failing.supabase, share, RECIPIENT, 'en')).rejects.toBeTruthy();
    expect(failing.tables.collections.filter((c) => c.user_id === RECIPIENT)).toEqual([]);
    expect(failing.tables.recipes.filter((r) => r.user_id === RECIPIENT)).toHaveLength(3);

    const retry = memoryDb(failing.tables);
    const result = await acceptCollectionShare(retry.supabase, share, RECIPIENT, 'en');
    expect(result).toMatchObject({ kind: 'ok', copied: 0, alreadyHad: 3 });
    expect(retry.tables.recipes.filter((r) => r.user_id === RECIPIENT)).toHaveLength(3);
    expect(retry.tables.collections.filter((c) => c.user_id === RECIPIENT)).toHaveLength(1);
  });

  it('names who it came from when the recipient has a collection of that name', async () => {
    const shelf = annasShelf();
    shelf.collections.push({ id: 'mine', user_id: RECIPIENT, name: 'christmas baking' });
    const withName = memoryDb(shelf, { users: { [SENDER]: { user_metadata: { full_name: 'Anna Schmidt' } } } });
    expect(await acceptCollectionShare(withName.supabase, share, RECIPIENT, 'de')).toMatchObject({ collectionName: 'Christmas baking (von Anna)' });

    const shelf2 = annasShelf();
    shelf2.collections.push({ id: 'mine', user_id: RECIPIENT, name: 'Christmas baking' });
    const withoutName = memoryDb(shelf2);
    expect(await acceptCollectionShare(withoutName.supabase, share, RECIPIENT, 'en')).toMatchObject({ collectionName: 'Christmas baking (from anna.schmidt)' });
  });

  it('is gone when the sender deleted the collection or it is no longer theirs', async () => {
    const deleted = memoryDb(annasShelf({ collections: [] }));
    expect(await acceptCollectionShare(deleted.supabase, share, RECIPIENT, 'en')).toEqual({ kind: 'gone' });
    const someoneElses = memoryDb(annasShelf({ collections: [{ id: COLLECTION, user_id: OTHER, name: 'Christmas baking' }] }));
    expect(await acceptCollectionShare(someoneElses.supabase, share, RECIPIENT, 'en')).toEqual({ kind: 'gone' });
    expect(someoneElses.tables.recipes.filter((r) => r.user_id === RECIPIENT)).toEqual([]);
  });

  it('arrives as an empty collection when the sender has taken their recipes out since', async () => {
    const { supabase, tables } = memoryDb(annasShelf({ recipe_collections: [] }));
    expect(await acceptCollectionShare(supabase, share, RECIPIENT, 'en')).toMatchObject({ kind: 'ok', copied: 0, alreadyHad: 0, skipped: 0 });
    expect(tables.collections.filter((c) => c.user_id === RECIPIENT)).toHaveLength(1);
  });
});

describe('isSameRecipe', () => {
  const base = { title: 'Stollen', source_url: 'https://example.com/a', instructions: 'Knead' };
  it.each([
    ['same title and source', { ...base, instructions: 'changed' }, true],
    ['same title, other source', { ...base, source_url: 'https://example.com/b' }, false],
    ['same title, no source on theirs', { ...base, source_url: null }, false],
    ['other title', { ...base, title: 'Christstollen' }, false],
  ])('%s', (_what, existing, same) => {
    expect(isSameRecipe(base, existing)).toBe(same);
  });

  it('without a source, only the same method word for word', () => {
    const noSource = { title: 'Stollen', source_url: null, instructions: 'Knead' };
    expect(isSameRecipe(noSource, { ...noSource })).toBe(true);
    expect(isSameRecipe(noSource, { ...noSource, instructions: 'Knead well' })).toBe(false);
    expect(isSameRecipe(noSource, { ...noSource, source_url: 'https://example.com' })).toBe(false);
  });
});

describe('collectionNameFor', () => {
  it('keeps the name, else adds who it came from, else a number', () => {
    expect(collectionNameFor('Soups', ['Bread'], 'Anna', 'en')).toBe('Soups');
    expect(collectionNameFor('Soups', [' soups '], 'Anna', 'en')).toBe('Soups (from Anna)');
    expect(collectionNameFor('Suppen', ['Suppen', 'Suppen (von Anna)'], 'Anna', 'de')).toBe('Suppen (von Anna) 2');
  });
});
