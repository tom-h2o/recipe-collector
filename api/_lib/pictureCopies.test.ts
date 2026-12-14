import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';

const captured = vi.hoisted(() => vi.fn());
vi.mock('./sentry.js', () => ({ captureException: captured }));

const keepCover = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
vi.mock('./sketch.js', () => ({ keepCoverInGallery: keepCover }));

import { copyGallery, copyPictures } from './pictureCopies';

type Row = Record<string, unknown>;

/** Tables in memory: filters, inserts (ids made when missing) and column lists. */
function memoryDb(tables: Record<string, Row[]>, options: { failInsertInto?: string; failSelectFrom?: string; view?: Row | null; viewFails?: boolean } = {}) {
  let n = 0;
  const rowsOf = (table: string) => (tables[table] ??= []);
  const from = (table: string) => {
    let op: 'select' | 'insert' | 'delete' = 'select';
    let payload: Row | Row[] = [];
    const filters: ((row: Row) => boolean)[] = [];
    let order: { column: string; ascending: boolean } | null = null;
    const run = async (): Promise<{ data: Row[] | null; error: { message: string } | null }> => {
      if (op === 'insert') {
        if (options.failInsertInto === table) return { data: null, error: { message: `insert into ${table} refused` } };
        const list = (Array.isArray(payload) ? payload : [payload]).map((r) => ({ id: `gen-${++n}`, ...r }));
        rowsOf(table).push(...list);
        return { data: list, error: null };
      }
      if (op === 'delete') {
        const hit = rowsOf(table).filter((row) => filters.every((f) => f(row)));
        tables[table] = rowsOf(table).filter((row) => !hit.includes(row));
        return { data: null, error: null };
      }
      if (options.failSelectFrom === table) return { data: null, error: { message: `read of ${table} refused` } };
      let out = rowsOf(table).filter((row) => filters.every((f) => f(row)));
      if (order) {
        const { column, ascending } = order;
        out = [...out].sort((a, b) => (String(a[column]) < String(b[column]) ? -1 : String(a[column]) > String(b[column]) ? 1 : 0) * (ascending ? 1 : -1));
      }
      return { data: out.map((r) => ({ ...r })), error: null };
    };
    const builder = {
      select() { return builder; },
      insert(p: Row | Row[]) { op = 'insert'; payload = p; return builder; },
      delete() { op = 'delete'; return builder; },
      eq(column: string, value: unknown) { filters.push((r) => r[column] === value); return builder; },
      in(column: string, values: unknown[]) { filters.push((r) => values.includes(r[column])); return builder; },
      order(column: string, opts: { ascending?: boolean } = {}) { order = { column, ascending: opts.ascending ?? true }; return builder; },
      then(resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) { return run().then(resolve, reject); },
    };
    return builder;
  };
  const rpc = async () => options.viewFails
    ? { data: null, error: { message: 'picture_view failed' } }
    : { data: options.view ?? null, error: null };
  return { supabase: { from, rpc } as unknown as SupabaseClient, tables };
}

const OWNER = 'anna';
const COPIER = 'ben';
const URL_OF = (p: string) => `https://proj.supabase.co/storage/v1/object/public/recipe-images/${p}`;

function original() {
  return {
    recipe_scenes: [
      { id: 's2', recipe_id: 'orig', scene: 'Later scene', title_en: 'Later', title_de: 'Spaeter', direction: 'close', kind: 'scene', created_at: '2026-12-05T10:00:00Z', created_by: 'carol' },
      { id: 's1', recipe_id: 'orig', scene: '', title_en: 'First', title_de: 'Erste', direction: null, kind: 'legacy', created_at: '2026-12-01T10:00:00Z', created_by: null },
      { id: 'other', recipe_id: 'someone-else', scene: 'x', title_en: 'x', title_de: 'x', direction: null, kind: 'scene', created_at: '2026-12-01T10:00:00Z', created_by: null },
    ],
    scene_pictures: [
      { id: 'p1', scene_id: 's1', style: 'marker', variant: null, url: URL_OF('sketches/a.png'), storage_path: 'sketches/a.png', prompt: 'p-a', created_at: '2026-12-01T10:00:00Z', created_by: null },
      { id: 'p2', scene_id: 's1', style: 'cezanne', variant: null, url: 'https://legacy.example/b.jpg', storage_path: null, prompt: null, created_at: '2026-12-02T10:00:00Z', created_by: OWNER },
      { id: 'p3', scene_id: 's2', style: 'cezanne', variant: null, url: URL_OF('sketches/c.png'), storage_path: 'sketches/c.png', prompt: 'p-c', created_at: '2026-12-05T10:00:00Z', created_by: 'carol' },
      { id: 'pother', scene_id: 'other', style: 'cezanne', variant: null, url: URL_OF('x.png'), storage_path: 'x.png', prompt: null, created_at: '2026-12-05T10:00:00Z', created_by: null },
    ],
    recipe_picture_choices: [
      { user_id: OWNER, recipe_id: 'orig', scene_id: 's2', style: 'pop', painting_over_photo: true },
      { user_id: 'carol', recipe_id: 'orig', scene_id: 's1', style: null, painting_over_photo: false },
    ],
    scene_picture_choices: [
      { user_id: OWNER, scene_id: 's1', style: 'cezanne', picture_id: 'p2' },
      { user_id: 'carol', scene_id: 's1', style: 'marker', picture_id: 'p1' },
    ],
    picture_jobs: [{ id: 'j1', scene_id: 's2', style: 'baroque', status: 'waiting' }],
  } as Record<string, Row[]>;
}

const input = { fromRecipeId: 'orig', toRecipeId: 'copy', ownerOfCopy: COPIER, originalOwner: OWNER };

describe('copyPictures', () => {
  beforeEach(() => {
    captured.mockClear();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('copies two scenes and three pictures with the same files, scenes in their order', async () => {
    const { supabase, tables } = memoryDb(original());
    await copyPictures(supabase, input);

    const scenes = tables.recipe_scenes.filter((s) => s.recipe_id === 'copy');
    expect(scenes).toHaveLength(2);
    // created_at kept, so the copy's default scene is the same one.
    expect(scenes.map((s) => s.created_at).sort()).toEqual(['2026-12-01T10:00:00Z', '2026-12-05T10:00:00Z']);
    expect(scenes.every((s) => s.created_by === null)).toBe(true);
    const later = scenes.find((s) => s.title_en === 'Later')!;
    expect(later).toMatchObject({ scene: 'Later scene', title_de: 'Spaeter', direction: 'close', kind: 'scene' });
    expect(scenes.find((s) => s.title_en === 'First')).toMatchObject({ kind: 'legacy', scene: '' });
    expect(scenes.map((s) => s.id)).not.toContain('s1');

    const sceneIds = new Set(scenes.map((s) => s.id));
    const pictures = tables.scene_pictures.filter((p) => sceneIds.has(p.scene_id));
    expect(pictures).toHaveLength(3);
    expect(pictures.map((p) => p.url).sort()).toEqual(['https://legacy.example/b.jpg', URL_OF('sketches/a.png'), URL_OF('sketches/c.png')].sort());
    // A legacy picture without a path keeps it null; the file stays one file.
    expect(pictures.find((p) => p.url === 'https://legacy.example/b.jpg')!.storage_path).toBeNull();
    expect(pictures.find((p) => p.url === URL_OF('sketches/a.png'))).toMatchObject({ storage_path: 'sketches/a.png', style: 'marker', prompt: 'p-a', created_at: '2026-12-01T10:00:00Z' });
    // Who painted it stays as on the original.
    expect(pictures.find((p) => p.url === URL_OF('sketches/c.png'))!.created_by).toBe('carol');
    // A picture sits in the copy's own scene of the same title.
    const firstCopy = scenes.find((s) => s.title_en === 'First')!;
    expect(pictures.filter((p) => p.scene_id === firstCopy.id)).toHaveLength(2);
    // The original is untouched.
    expect(tables.scene_pictures.filter((p) => p.scene_id === 's1')).toHaveLength(2);
  });

  it('maps the original owner\'s choices to the copy owner, without the style', async () => {
    const { supabase, tables } = memoryDb(original());
    await copyPictures(supabase, input);

    const scenes = tables.recipe_scenes.filter((s) => s.recipe_id === 'copy');
    const later = scenes.find((s) => s.title_en === 'Later')!;
    const first = scenes.find((s) => s.title_en === 'First')!;

    const recipeChoices = tables.recipe_picture_choices.filter((c) => c.user_id === COPIER);
    expect(recipeChoices).toHaveLength(1);
    expect(recipeChoices[0]).toMatchObject({ recipe_id: 'copy', scene_id: later.id, painting_over_photo: true });
    expect(recipeChoices[0]).not.toHaveProperty('style');

    const pictureChoices = tables.scene_picture_choices.filter((c) => c.user_id === COPIER);
    expect(pictureChoices).toHaveLength(1);
    const chosen = tables.scene_pictures.find((p) => p.id === pictureChoices[0].picture_id)!;
    expect(chosen.scene_id).toBe(first.id);
    expect(chosen.url).toBe('https://legacy.example/b.jpg');
    expect(pictureChoices[0]).toMatchObject({ scene_id: first.id, style: 'cezanne' });
    // Other people's choices do not travel.
    expect(tables.recipe_picture_choices.filter((c) => c.user_id === 'carol')).toHaveLength(1);
    expect(tables.recipe_picture_choices).toHaveLength(3);
  });

  it('does not copy jobs that are waiting', async () => {
    const { supabase, tables } = memoryDb(original());
    await copyPictures(supabase, input);
    expect(tables.picture_jobs).toHaveLength(1);
  });

  it('a recipe with no scenes copies nothing and writes nothing', async () => {
    const { supabase, tables } = memoryDb({ recipe_scenes: [] });
    await copyPictures(supabase, input);
    expect(tables.recipe_scenes).toEqual([]);
    expect(captured).not.toHaveBeenCalled();
  });

  it('never throws: a refusal is reported and the copy keeps its text', async () => {
    const { supabase, tables } = memoryDb(original(), { failInsertInto: 'scene_pictures' });
    tables.recipes = [{ id: 'copy', user_id: COPIER, title: 'Soup' }];
    await expect(copyPictures(supabase, input)).resolves.toBeUndefined();
    expect(captured).toHaveBeenCalledTimes(1);
    // Nothing half-copied: no scenes of the copy, the original's scenes and
    // the copy's own row untouched.
    expect(tables.recipe_scenes.filter((s) => s.recipe_id === 'copy')).toEqual([]);
    expect(tables.recipe_scenes.filter((s) => s.recipe_id === 'orig')).toHaveLength(2);
    expect(tables.recipes).toEqual([{ id: 'copy', user_id: COPIER, title: 'Soup' }]);
    expect(tables.recipe_picture_choices.filter((c) => c.user_id === COPIER)).toEqual([]);
  });

  it('with no choice of their own, the copy owner starts on the scene the original owner sees, not a newer one by someone else', async () => {
    const data = original();
    data.recipe_picture_choices = [];
    data.recipe_scenes.push({ id: 's3', recipe_id: 'orig', scene: 'Newest', title_en: 'Newest', title_de: 'Neueste', direction: null, kind: 'scene', created_at: '2026-12-09T10:00:00Z', created_by: 'carol' });
    const { supabase, tables } = memoryDb(data, { view: { scene_id: 's1' } });
    await copyPictures(supabase, input);
    const first = tables.recipe_scenes.find((s) => s.recipe_id === 'copy' && s.title_en === 'First')!;
    const choices = tables.recipe_picture_choices.filter((c) => c.user_id === COPIER);
    expect(choices).toHaveLength(1);
    expect(choices[0]).toMatchObject({ recipe_id: 'copy', scene_id: first.id });
  });

  it('a failed read of what they see leaves the copy on its defaults', async () => {
    const data = original();
    data.recipe_picture_choices = [];
    const { supabase, tables } = memoryDb(data, { viewFails: true });
    await copyPictures(supabase, input);
    expect(tables.recipe_scenes.filter((s) => s.recipe_id === 'copy')).toHaveLength(2);
    expect(tables.recipe_picture_choices).toEqual([]);
  });
});

describe('copyGallery', () => {
  const galleryInput = { fromRecipeId: 'orig', toRecipeId: 'copy', ownerOfCopy: COPIER };
  const gallery = () => ({
    recipes: [{ id: 'copy', user_id: COPIER, image_url: URL_OF('a.jpg') }],
    recipe_images: [
      { id: 'i2', recipe_id: 'orig', user_id: OWNER, url: URL_OF('b.jpg'), storage_path: 'b.jpg', source: 'upload', sort_order: 1, created_at: '2026-12-02T10:00:00Z' },
      { id: 'i1', recipe_id: 'orig', user_id: OWNER, url: URL_OF('a.jpg'), storage_path: 'a.jpg', source: 'upload', sort_order: 0, created_at: '2026-12-01T10:00:00Z' },
      { id: 'i3', recipe_id: 'orig', user_id: OWNER, url: 'https://site.example/c.jpg', storage_path: null, source: 'website', sort_order: 1, created_at: '2026-12-03T10:00:00Z' },
      { id: 'x', recipe_id: 'other', user_id: OWNER, url: URL_OF('z.jpg'), storage_path: 'z.jpg', source: 'upload', sort_order: 0, created_at: '2026-12-01T10:00:00Z' },
    ],
  } as Record<string, Row[]>);

  beforeEach(() => {
    captured.mockClear();
    keepCover.mockClear();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('writes one row per original row for the copy and its owner, same files, in order', async () => {
    const { supabase, tables } = memoryDb(gallery());
    await copyGallery(supabase, galleryInput);
    const rows = tables.recipe_images.filter((r) => r.recipe_id === 'copy');
    expect(rows.map((r) => r.url)).toEqual([URL_OF('a.jpg'), URL_OF('b.jpg'), 'https://site.example/c.jpg']);
    expect(rows.every((r) => r.user_id === COPIER)).toBe(true);
    expect(rows[1]).toMatchObject({ storage_path: 'b.jpg', source: 'upload', sort_order: 1 });
    expect(rows[2]).toMatchObject({ storage_path: null, source: 'website' });
    // The original's created_at, so rows tied on sort_order keep their order.
    expect(rows.map((r) => r.created_at)).toEqual(['2026-12-01T10:00:00Z', '2026-12-02T10:00:00Z', '2026-12-03T10:00:00Z']);
    expect(keepCover).not.toHaveBeenCalled();
  });

  it('writes nothing when the original has none', async () => {
    const t = gallery();
    t.recipe_images = [];
    t.recipes = [{ id: 'copy', user_id: COPIER, image_url: '' }];
    const { supabase, tables } = memoryDb(t);
    await copyGallery(supabase, galleryInput);
    expect(tables.recipe_images).toHaveLength(0);
  });

  it('adds the copy\'s cover as a row when no copied row names it', async () => {
    const t = gallery();
    t.recipes = [{ id: 'copy', user_id: COPIER, image_url: URL_OF('cover.jpg') }];
    const { supabase } = memoryDb(t);
    await copyGallery(supabase, galleryInput);
    expect(keepCover).toHaveBeenCalledWith(supabase, { id: 'copy', user_id: COPIER, image_url: URL_OF('cover.jpg') });
  });

  it('resolves and logs when the read or the insert fails', async () => {
    await expect(copyGallery(memoryDb(gallery(), { failSelectFrom: 'recipe_images' }).supabase, galleryInput)).resolves.toBeUndefined();
    await expect(copyGallery(memoryDb(gallery(), { failInsertInto: 'recipe_images' }).supabase, galleryInput)).resolves.toBeUndefined();
    expect(captured).toHaveBeenCalledTimes(2);
    expect(console.error).toHaveBeenCalled();
  });
});
