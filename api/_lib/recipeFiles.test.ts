import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { deletePhotoAndFile, deleteRecipeAndFiles, filesOfRecipe, ourFilePath, removeUnusedFiles } from './recipeFiles';

/**
 * Deleting a recipe removes its files in our bucket that nothing else names
 * (POST /api/account?action=delete-recipe). The browser deleted the row
 * alone, and could not have removed the server's files anyway: they have no
 * owner. 40 of 117 files were left over on 2026-12-13.
 */

type Row = Record<string, unknown>;

const BASE = 'https://proj.supabase.co';
const OWN = (path: string) => `${BASE}/storage/v1/object/public/recipe-images/${path}`;
const FUTURE = '2999-01-01T00:00:00Z';
const PAST = '2000-01-01T00:00:00Z';

/**
 * Tables in memory, answering what recipeFiles.ts asks the way PostgREST
 * would, with recipe_images cascading from recipes, and the bucket as a set
 * of paths. `fail` makes the named table's reads fail, `failRemove` the
 * bucket's removal.
 */
function memoryDb(tables: Record<string, Row[]>, files: string[], options: { fail?: string; failRemove?: boolean } = {}) {
  const bucket = new Set(files);
  const removeCalls: string[][] = [];
  const rowsOf = (table: string) => (tables[table] ??= []);
  const value = (row: Row, column: string) => {
    const [col, key] = column.split('->>');
    return key ? (row[col] as Row | undefined)?.[key] : row[col];
  };
  const from = (table: string) => {
    let op: 'select' | 'delete' = 'select';
    let columns = '*';
    const filters: ((row: Row) => boolean)[] = [];
    const pick = (row: Row) => columns === '*'
      ? { ...row }
      : Object.fromEntries(columns.split(',').map((c) => c.trim()).map((c) => {
        const [alias, source] = c.includes(':') ? c.split(':') : [c, c];
        return [alias, value(row, source)];
      }));
    const run = async (): Promise<{ data: Row[] | null; error: { message: string } | null }> => {
      if (options.fail === table) return { data: null, error: { message: `${table} unavailable` } };
      const matching = rowsOf(table).filter((row) => filters.every((f) => f(row)));
      if (op === 'delete') {
        tables[table] = rowsOf(table).filter((row) => !matching.includes(row));
        if (table === 'recipes') {
          const gone = new Set(matching.map((r) => r.id));
          tables.recipe_images = rowsOf('recipe_images').filter((r) => !gone.has(r.recipe_id));
          // Scenes cascade from the recipe, and their pictures from the scenes.
          const goneScenes = new Set(rowsOf('recipe_scenes').filter((s) => gone.has(s.recipe_id)).map((s) => s.id));
          tables.recipe_scenes = rowsOf('recipe_scenes').filter((s) => !gone.has(s.recipe_id));
          tables.scene_pictures = rowsOf('scene_pictures').filter((p) => !goneScenes.has(p.scene_id));
        }
        return { data: null, error: null };
      }
      return { data: matching.map(pick), error: null };
    };
    const builder = {
      select(c = '*') { columns = c; return builder; },
      delete() { op = 'delete'; return builder; },
      eq(column: string, v: unknown) { filters.push((r) => value(r, column) === v); return builder; },
      gt(column: string, v: string) { filters.push((r) => String(value(r, column)) > v); return builder; },
      in(column: string, values: unknown[]) { filters.push((r) => values.includes(value(r, column))); return builder; },
      overlaps(column: string, values: unknown[]) {
        filters.push((r) => ((value(r, column) as unknown[] | null) ?? []).some((v) => values.includes(v)));
        return builder;
      },
      async maybeSingle() { const { data, error } = await run(); return { data: data?.[0] ?? null, error }; },
      then(resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) { return run().then(resolve, reject); },
    };
    return builder;
  };
  const storage = {
    from: () => ({
      getPublicUrl: (path: string) => ({ data: { publicUrl: OWN(path) } }),
      async remove(paths: string[]) {
        removeCalls.push(paths);
        if (options.failRemove) return { data: null, error: { message: 'storage unavailable' } };
        for (const p of paths) bucket.delete(p);
        return { data: paths.map((name) => ({ name })), error: null };
      },
    }),
  };
  return { supabase: { from, storage } as unknown as SupabaseClient, tables, bucket, removeCalls };
}

describe('ourFilePath', () => {
  it('reads the path from one of our public addresses, and nothing from anyone else\'s', () => {
    expect(ourFilePath(OWN('sketches/r1-cezanne-ab12cd34.jpg'))).toBe('sketches/r1-cezanne-ab12cd34.jpg');
    expect(ourFilePath(`${OWN('a%20b.jpg')}?v=2`)).toBe('a b.jpg');
    expect(ourFilePath('https://images.unsplash.com/photo-1.jpg')).toBeNull();
    expect(ourFilePath('')).toBeNull();
    expect(ourFilePath(null)).toBeNull();
  });
});

describe('filesOfRecipe', () => {
  it('collects the cover, the drawing and the gallery, once each, and no other site\'s pictures', async () => {
    const { supabase } = memoryDb({
      recipes: [{ id: 'r1', image_url: OWN('cover.jpg'), sketch_url: OWN('sketches/r1-marker-1.png') }],
      recipe_images: [
        { recipe_id: 'r1', url: OWN('cover.jpg'), storage_path: 'cover.jpg' },
        { recipe_id: 'r1', url: OWN('sketches/r1-marker-1.png'), storage_path: 'sketches/r1-marker-1.png' },
        // A gallery row from before storage_path was kept.
        { recipe_id: 'r1', url: OWN('older.jpg'), storage_path: null },
        { recipe_id: 'r1', url: 'https://cdn.example.com/dish.jpg', storage_path: null },
        { recipe_id: 'r2', url: OWN('not-this-one.jpg'), storage_path: 'not-this-one.jpg' },
      ],
    }, []);
    expect((await filesOfRecipe(supabase, 'r1')).sort()).toEqual(['cover.jpg', 'older.jpg', 'sketches/r1-marker-1.png']);
  });

  it('a page\'s picture elsewhere is no file of ours', async () => {
    const { supabase } = memoryDb({ recipes: [{ id: 'r1', image_url: 'https://example.com/a.jpg', sketch_url: null }], recipe_images: [] }, []);
    expect(await filesOfRecipe(supabase, 'r1')).toEqual([]);
  });
});

describe('filesOfRecipe: scenes', () => {
  it('adds the files of every picture of the recipe\'s scenes, by path or by our address', async () => {
    const { supabase } = memoryDb({
      recipes: [{ id: 'r1', image_url: null, sketch_url: null }],
      recipe_images: [],
      recipe_scenes: [{ id: 's1', recipe_id: 'r1' }, { id: 's2', recipe_id: 'r1' }, { id: 'sx', recipe_id: 'r2' }],
      scene_pictures: [
        { scene_id: 's1', url: OWN('scenes/a.png'), storage_path: 'scenes/a.png' },
        { scene_id: 's2', url: OWN('scenes/old.png'), storage_path: null },
        { scene_id: 's2', url: 'https://cdn.example.com/legacy.jpg', storage_path: null },
        { scene_id: 'sx', url: OWN('scenes/not-this.png'), storage_path: 'scenes/not-this.png' },
      ],
    }, []);
    expect((await filesOfRecipe(supabase, 'r1')).sort()).toEqual(['scenes/a.png', 'scenes/old.png']);
  });
});

describe('removeUnusedFiles', () => {
  it('keeps every file something still names, and removes the rest', async () => {
    const { supabase, bucket } = memoryDb({
      recipes: [
        { id: 'copy', image_url: OWN('cover-of-a-copy.jpg'), sketch_url: OWN('sketches/drawing-of-a-copy.png') },
      ],
      recipe_images: [
        { recipe_id: 'copy', url: OWN('gallery-of-a-copy.jpg'), storage_path: 'gallery-of-a-copy.jpg' },
        { recipe_id: 'copy', url: OWN('named-by-address.jpg'), storage_path: null },
      ],
      recipe_shares: [
        { status: 'pending', recipe_image_url: OWN('waiting-share.jpg'), preview_images: null },
        { status: 'pending', recipe_image_url: null, preview_images: [OWN('collection-preview.jpg')] },
        { status: 'accepted', recipe_image_url: OWN('accepted-share.jpg'), preview_images: [OWN('accepted-preview.jpg')] },
      ],
      ai_cache: [
        { endpoint: 'extract', expires_at: FUTURE, result: { title: 'x', image_url: OWN('cached.jpg') } },
        { endpoint: 'extract', expires_at: PAST, result: { title: 'y', image_url: OWN('cache-expired.jpg') } },
      ],
    }, []);
    const paths = [
      'cover-of-a-copy.jpg', 'sketches/drawing-of-a-copy.png', 'gallery-of-a-copy.jpg', 'named-by-address.jpg',
      'waiting-share.jpg', 'collection-preview.jpg', 'cached.jpg',
      'accepted-share.jpg', 'accepted-preview.jpg', 'cache-expired.jpg', 'sketches/nobody.png',
    ];
    for (const p of paths) bucket.add(p);
    const removed = await removeUnusedFiles(supabase, paths);
    expect(removed.sort()).toEqual(['accepted-preview.jpg', 'accepted-share.jpg', 'cache-expired.jpg', 'sketches/nobody.png']);
    expect([...bucket].sort()).toEqual([
      'cached.jpg', 'collection-preview.jpg', 'cover-of-a-copy.jpg', 'gallery-of-a-copy.jpg',
      'named-by-address.jpg', 'sketches/drawing-of-a-copy.png', 'waiting-share.jpg',
    ]);
  });

  it('keeps a file any scene picture still names, by path or by address', async () => {
    const { supabase, bucket } = memoryDb({
      recipe_scenes: [{ id: 's1', recipe_id: 'copy' }],
      scene_pictures: [
        { scene_id: 's1', url: OWN('scenes/by-path.png'), storage_path: 'scenes/by-path.png' },
        { scene_id: 's1', url: OWN('scenes/by-url.png'), storage_path: null },
      ],
    }, []);
    const paths = ['scenes/by-path.png', 'scenes/by-url.png', 'scenes/nobody.png'];
    for (const p of paths) bucket.add(p);
    expect(await removeUnusedFiles(supabase, paths)).toEqual(['scenes/nobody.png']);
  });

  it('removes nothing when it cannot tell what is still used, and does not throw', async () => {
    const { supabase, bucket, removeCalls } = memoryDb({}, ['a.jpg'], { fail: 'recipe_shares' });
    expect(await removeUnusedFiles(supabase, ['a.jpg'])).toEqual([]);
    expect(removeCalls).toEqual([]);
    expect(bucket.has('a.jpg')).toBe(true);
  });

  it('a removal the bucket refuses is reported as nothing removed, not thrown', async () => {
    const { supabase } = memoryDb({}, ['a.jpg'], { failRemove: true });
    expect(await removeUnusedFiles(supabase, ['a.jpg'])).toEqual([]);
  });

  it('asks nothing for no files', async () => {
    const { supabase, removeCalls } = memoryDb({}, [], { fail: 'recipes' });
    expect(await removeUnusedFiles(supabase, [])).toEqual([]);
    expect(removeCalls).toEqual([]);
  });
});

describe('deleteRecipeAndFiles', () => {
  it('deletes the recipe and its files, keeping one a shared copy still shows', async () => {
    const { supabase, tables, bucket } = memoryDb({
      recipes: [
        { id: 'r1', image_url: OWN('photo.jpg'), sketch_url: OWN('sketches/r1-cezanne-1.jpg') },
        { id: 'copy', image_url: OWN('photo.jpg'), sketch_url: null },
      ],
      recipe_images: [
        { recipe_id: 'r1', url: OWN('photo.jpg'), storage_path: 'photo.jpg' },
        { recipe_id: 'r1', url: OWN('sketches/r1-cezanne-1.jpg'), storage_path: 'sketches/r1-cezanne-1.jpg' },
        { recipe_id: 'r1', url: OWN('sketches/r1-marker-0.png'), storage_path: 'sketches/r1-marker-0.png' },
        { recipe_id: 'copy', url: OWN('photo.jpg'), storage_path: 'photo.jpg' },
      ],
    }, ['photo.jpg', 'sketches/r1-cezanne-1.jpg', 'sketches/r1-marker-0.png', 'unrelated.jpg']);
    expect(await deleteRecipeAndFiles(supabase, 'r1')).toEqual({ removedFiles: 2 });
    expect(tables.recipes.map((r) => r.id)).toEqual(['copy']);
    expect([...bucket].sort()).toEqual(['photo.jpg', 'unrelated.jpg']);
  });

  it('a recipe that cannot be deleted keeps its files', async () => {
    const { supabase, removeCalls } = memoryDb({ recipe_images: [] }, ['x.jpg'], { fail: 'recipes' });
    await expect(deleteRecipeAndFiles(supabase, 'r1')).rejects.toThrow('recipes unavailable');
    expect(removeCalls).toEqual([]);
  });
});

describe('deleteRecipeAndFiles: scenes', () => {
  it('removes the scene picture files of the deleted recipe, but not one a copy\'s scene names too', async () => {
    const { supabase, tables, bucket } = memoryDb({
      recipes: [{ id: 'r1', image_url: null, sketch_url: null }, { id: 'copy', image_url: null, sketch_url: null }],
      recipe_images: [],
      recipe_scenes: [{ id: 's1', recipe_id: 'r1' }, { id: 's-copy', recipe_id: 'copy' }],
      scene_pictures: [
        { scene_id: 's1', url: OWN('scenes/mine.png'), storage_path: 'scenes/mine.png' },
        { scene_id: 's1', url: OWN('scenes/shared.png'), storage_path: 'scenes/shared.png' },
        { scene_id: 's-copy', url: OWN('scenes/shared.png'), storage_path: 'scenes/shared.png' },
      ],
    }, ['scenes/mine.png', 'scenes/shared.png']);
    expect(await deleteRecipeAndFiles(supabase, 'r1')).toEqual({ removedFiles: 1 });
    expect([...bucket]).toEqual(['scenes/shared.png']);
    expect(tables.scene_pictures).toHaveLength(1);
  });
});

describe('deleteRecipeAndFiles: before the scene tables exist', () => {
  it('still deletes the recipe, and its other files, when the scenes cannot be read', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { supabase, tables, bucket } = memoryDb({
      recipes: [{ id: 'r1', image_url: OWN('photo.jpg'), sketch_url: null }],
      recipe_images: [{ recipe_id: 'r1', url: OWN('photo.jpg'), storage_path: 'photo.jpg' }],
    }, ['photo.jpg'], { fail: 'recipe_scenes' });
    expect(await deleteRecipeAndFiles(supabase, 'r1')).toEqual({ removedFiles: 1 });
    expect(tables.recipes).toEqual([]);
    expect(warn).toHaveBeenCalled();
    expect(bucket.has('photo.jpg')).toBe(false);
    warn.mockRestore();
  });
});

describe('deletePhotoAndFile', () => {
  const gallery = (extra: Row[] = []) => ({
    recipes: [
      { id: 'r1', image_url: null, sketch_url: null },
      { id: 'copy', image_url: null, sketch_url: null },
    ],
    recipe_images: [
      { id: 'i1', recipe_id: 'r1', user_id: 'me', url: OWN('a.jpg'), storage_path: 'a.jpg' },
      ...extra,
    ],
  });

  it('removes the row and its unused file', async () => {
    const { supabase, tables, bucket } = memoryDb(gallery(), ['a.jpg']);
    expect(await deletePhotoAndFile(supabase, 'i1', 'me')).toEqual({ removedFile: true });
    expect(tables.recipe_images).toEqual([]);
    expect([...bucket]).toEqual([]);
  });

  it('keeps the file while another recipe\'s gallery row names it', async () => {
    const { supabase, tables, bucket } = memoryDb(
      gallery([{ id: 'i2', recipe_id: 'copy', user_id: 'you', url: OWN('a.jpg'), storage_path: 'a.jpg' }]), ['a.jpg']);
    expect(await deletePhotoAndFile(supabase, 'i1', 'me')).toEqual({ removedFile: false });
    expect(tables.recipe_images.map((r) => r.id)).toEqual(['i2']);
    expect([...bucket]).toEqual(['a.jpg']);
  });

  it('keeps the file while a recipe\'s cover names it', async () => {
    const db = gallery();
    db.recipes[0].image_url = OWN('a.jpg');
    const { supabase, bucket } = memoryDb(db, ['a.jpg']);
    expect(await deletePhotoAndFile(supabase, 'i1', 'me')).toEqual({ removedFile: false });
    expect([...bucket]).toEqual(['a.jpg']);
  });

  it('an outside address removes the row and asks the bucket for nothing', async () => {
    const { supabase, tables, removeCalls } = memoryDb({
      recipes: [], recipe_images: [{ id: 'i1', recipe_id: 'r1', user_id: 'me', url: 'https://x.test/p.jpg', storage_path: null }],
    }, []);
    expect(await deletePhotoAndFile(supabase, 'i1', 'me')).toEqual({ removedFile: false });
    expect(tables.recipe_images).toEqual([]);
    expect(removeCalls).toEqual([]);
  });

  it('finds the file of a row without a path from its address', async () => {
    const { supabase, bucket } = memoryDb({
      recipes: [], recipe_images: [{ id: 'i1', recipe_id: 'r1', user_id: 'me', url: OWN('link/b.jpg'), storage_path: null }],
    }, ['link/b.jpg']);
    expect(await deletePhotoAndFile(supabase, 'i1', 'me')).toEqual({ removedFile: true });
    expect([...bucket]).toEqual([]);
  });

  it('refuses another person\'s photo and says when there is none', async () => {
    const { supabase, tables, bucket, removeCalls } = memoryDb(gallery(), ['a.jpg']);
    expect(await deletePhotoAndFile(supabase, 'i1', 'someone')).toBe('forbidden');
    expect(tables.recipe_images).toHaveLength(1);
    expect(removeCalls).toEqual([]);
    expect([...bucket]).toEqual(['a.jpg']);
    expect(await deletePhotoAndFile(supabase, 'nope', 'me')).toBe('not-found');
  });
});
