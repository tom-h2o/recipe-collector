import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';

vi.mock('./_lib/sentry.js', () => ({ captureException: vi.fn() }));

import { deleteUserData } from './account';

const URL_OF = (path: string) => `https://proj.supabase.co/storage/v1/object/public/recipe-images/${path}`;
type Row = Record<string, unknown>;

/**
 * A small in-memory stand-in for the tables account deletion touches, enough
 * to see what is deleted and what is left. It understands the filters the
 * code uses, and nothing else.
 */
function fakeDatabase(tables: Record<string, Row[]>, { failOn, failSelect }: { failOn?: string; failSelect?: { table: string; call: number } } = {}) {
  const removed: string[] = [];
  const deletedUsers: string[] = [];
  const selects: Record<string, number> = {};
  const query = (table: string, verb: 'select' | 'delete') => {
    const nth = verb === 'select' ? (selects[table] = (selects[table] ?? 0) + 1) : 0;
    const filters: ((row: Row) => boolean)[] = [];
    const chain = {
      eq: (col: string, v: unknown) => { filters.push((r) => r[col] === v); return chain; },
      neq: (col: string, v: unknown) => { filters.push((r) => r[col] !== v); return chain; },
      in: (col: string, vs: unknown[]) => { filters.push((r) => vs.includes(r[col])); return chain; },
      // Only ever used as .not(col, 'is', null).
      not: (col: string) => { filters.push((r) => r[col] != null); return chain; },
      like: (col: string, pattern: string) => {
        const needle = pattern.replace(/%/g, '');
        filters.push((r) => String(r[col] ?? '').includes(needle));
        return chain;
      },
      limit: () => chain,
      then: (resolve: (v: unknown) => unknown) => {
        if (failOn === table && verb === 'delete') return Promise.resolve({ error: { message: 'permission denied' } }).then(resolve);
        if (failSelect && verb === 'select' && failSelect.table === table && failSelect.call === nth) {
          return Promise.resolve({ data: null, error: { message: 'temporarily unavailable' } }).then(resolve);
        }
        const rows = tables[table] ?? [];
        const hit = rows.filter((r) => filters.every((f) => f(r)));
        if (verb === 'delete') tables[table] = rows.filter((r) => !hit.includes(r));
        return Promise.resolve({ data: hit, error: null }).then(resolve);
      },
    };
    return chain;
  };
  const supabase = {
    from: (table: string) => ({ select: () => query(table, 'select'), delete: () => query(table, 'delete') }),
    storage: {
      from: () => ({
        getPublicUrl: (path: string) => ({ data: { publicUrl: URL_OF(path) } }),
        remove: async (paths: string[]) => { removed.push(...paths); return { error: null }; },
      }),
    },
    auth: {
      admin: {
        getUserById: async (id: string) => ({ data: { user: { id, email: 'Leaving@Example.com' } }, error: null }),
        deleteUser: async (id: string) => { deletedUsers.push(id); return { error: null }; },
      },
    },
  };
  return { supabase: supabase as unknown as SupabaseClient, tables, removed, deletedUsers };
}

const ME = 'user-leaving';
const OTHER = 'user-staying';

function world() {
  return {
    recipes: [
      { id: 'r1', user_id: ME, image_url: URL_OF('mine-only.jpg') },
      { id: 'r2', user_id: ME, image_url: URL_OF('copied.jpg') },
      // Someone accepted r2 from me: their copy shows my file.
      { id: 'r3', user_id: OTHER, image_url: URL_OF('copied.jpg') },
      // Drawings (0085): one only mine, one on a copy someone accepted.
      { id: 'r4', user_id: ME, image_url: null, sketch_url: URL_OF('sketches/r4-a.png') },
      { id: 'r5', user_id: ME, image_url: null, sketch_url: URL_OF('sketches/r5-b.png') },
      { id: 'r6', user_id: OTHER, image_url: null, sketch_url: URL_OF('sketches/r5-b.png') },
    ],
    recipe_images: [
      { id: 'i1', user_id: ME, recipe_id: 'r1', storage_path: 'mine-only.jpg' },
      { id: 'i2', user_id: ME, recipe_id: 'r1', storage_path: 'gallery-only.jpg' },
      { id: 'i3', user_id: ME, recipe_id: 'r2', storage_path: 'copied.jpg' },
      { id: 'i4', user_id: ME, recipe_id: 'r2', storage_path: 'adopted.jpg' },
      // A linked account adopted my recipe, gallery and all.
      { id: 'i5', user_id: OTHER, recipe_id: 'r3', storage_path: 'adopted.jpg' },
      { id: 'i6', user_id: ME, recipe_id: 'r1', storage_path: null, url: 'https://example.com/x.jpg' },
    ],
    // Pictures of scenes (0093): a file only mine, one a copy's scene names
    // too, and a legacy picture known only by its address.
    recipe_scenes: [
      { id: 's1', recipe_id: 'r1' },
      { id: 's2', recipe_id: 'r2' },
      { id: 's3', recipe_id: 'r3' },
      { id: 's4', recipe_id: 'r1' },
      { id: 's5', recipe_id: 'r6' },
    ],
    scene_pictures: [
      { scene_id: 's1', storage_path: 'scenes/mine-only.png', url: URL_OF('scenes/mine-only.png') },
      { scene_id: 's2', storage_path: 'scenes/shown-by-copy.png', url: URL_OF('scenes/shown-by-copy.png') },
      { scene_id: 's3', storage_path: 'scenes/shown-by-copy.png', url: URL_OF('scenes/shown-by-copy.png') },
      { scene_id: 's4', storage_path: null, url: URL_OF('scenes/legacy-mine.png') },
      { scene_id: 's2', storage_path: null, url: URL_OF('scenes/legacy-shown.png') },
      { scene_id: 's5', storage_path: null, url: URL_OF('scenes/legacy-shown.png') },
    ],
    meal_plan: [{ user_id: ME }, { user_id: OTHER }],
    shopping_list: [{ user_id: ME }],
    settings: [{ user_id: ME }, { id: 1, user_id: null }],
    gemini_logs: [{ user_id: ME, input: 'my recipe text' }, { user_id: OTHER }],
    recipe_shares: [
      { recipient_email: 'leaving@example.com', status: 'pending' },
      { recipient_email: 'leaving@example.com', status: 'accepted' },
      { recipient_email: 'someone@example.com', status: 'pending' },
    ],
    account_links: [
      { addressee_email: 'leaving@example.com', status: 'pending' },
      { addressee_email: 'someone@example.com', status: 'pending' },
    ],
    contacts: [
      { user_id: OTHER, contact_email: 'leaving@example.com', name: 'Lea Leaving', confirmed: true },
      { user_id: OTHER, contact_email: 'someone@example.com', name: 'Sam', confirmed: true },
    ],
  } as Record<string, Row[]>;
}

describe('deleting an account', () => {
  it('removes the photo files only this account used, and keeps those others still show', async () => {
    const db = fakeDatabase(world());
    await deleteUserData(db.supabase, ME);
    expect(db.removed.filter((p) => !p.startsWith('scenes/')).sort()).toEqual(['gallery-only.jpg', 'mine-only.jpg', 'sketches/r4-a.png']);
  });

  it('removes a drawing only this account shows, and keeps one a shared copy still shows', async () => {
    const db = fakeDatabase(world());
    await deleteUserData(db.supabase, ME);
    expect(db.removed).toContain('sketches/r4-a.png');
    expect(db.removed).not.toContain('sketches/r5-b.png');
  });

  it('removes the scene pictures only this account shows, and keeps one a copy\'s scene still shows', async () => {
    const db = fakeDatabase(world());
    await deleteUserData(db.supabase, ME);
    expect(db.removed).toContain('scenes/mine-only.png');
    expect(db.removed).toContain('scenes/legacy-mine.png');
    expect(db.removed).not.toContain('scenes/shown-by-copy.png');
    expect(db.removed).not.toContain('scenes/legacy-shown.png');
  });

  it.each([
    ['recipe_scenes', 2],
    ['recipes', 4],
    ['scene_pictures', 3],
  ])('stops, removing nothing, when the check that a copy still shows a file fails (%s)', async (table, call) => {
    const db = fakeDatabase(world(), { failSelect: { table, call } });
    await expect(deleteUserData(db.supabase, ME)).rejects.toMatchObject({ message: 'temporarily unavailable' });
    expect(db.removed).toEqual([]);
    expect(db.deletedUsers).toEqual([]);
  });

  it('deletes the AI log, which holds the full text of what was sent', async () => {
    const db = fakeDatabase(world());
    await deleteUserData(db.supabase, ME);
    expect(db.tables.gemini_logs).toEqual([{ user_id: OTHER }]);
  });

  it('withdraws what is still waiting for the address, so the next owner of it does not get it', async () => {
    const db = fakeDatabase(world());
    await deleteUserData(db.supabase, ME);
    expect(db.tables.recipe_shares).toEqual([
      { recipient_email: 'leaving@example.com', status: 'accepted' },
      { recipient_email: 'someone@example.com', status: 'pending' },
    ]);
    expect(db.tables.account_links).toEqual([{ addressee_email: 'someone@example.com', status: 'pending' }]);
  });

  it('takes the person out of the send form of everyone they shared with, name and all (0090)', async () => {
    const db = fakeDatabase(world());
    await deleteUserData(db.supabase, ME);
    expect(db.tables.contacts).toEqual([{ user_id: OTHER, contact_email: 'someone@example.com', name: 'Sam', confirmed: true }]);
  });

  it('deletes the rows that do not cascade, and then the account', async () => {
    const db = fakeDatabase(world());
    await deleteUserData(db.supabase, ME);
    expect(db.tables.recipes.map((r) => r.id)).toEqual(['r3', 'r6']);
    expect(db.tables.meal_plan).toEqual([{ user_id: OTHER }]);
    expect(db.tables.shopping_list).toEqual([]);
    expect(db.tables.settings).toEqual([{ id: 1, user_id: null }]);
    expect(db.deletedUsers).toEqual([ME]);
  });

  it('stops, and keeps the account, when a step fails', async () => {
    const db = fakeDatabase(world(), { failOn: 'recipes' });
    await expect(deleteUserData(db.supabase, ME)).rejects.toThrow(/Deleting recipes failed/);
    expect(db.deletedUsers).toEqual([]);
    expect(db.removed).toEqual([]);
  });
});
