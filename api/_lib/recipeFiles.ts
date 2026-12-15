import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * A recipe's files in our bucket, and removing the ones nothing shows any more
 * once the recipe is deleted.
 *
 * The browser used to delete a recipe by its row alone, and every file stayed
 * in the public bucket. It could not have removed the server's files anyway: a
 * drawing, a picture from the iPhone Shortcut or a copied Instagram picture is
 * stored with the service key, so the object has no owner and the delete
 * policy (owner = the person) matches nothing. On 2026-12-13 that was 40 of 117
 * files, removed by hand.
 *
 * A file is kept while anything still names it: copies point at the same file
 * (a recipe someone accepted, with its gallery rows), a share still waiting
 * shows its picture in the inbox, and a cached reading of a page hands its
 * picture to the next person who pastes the same link.
 */

const BUCKET = 'recipe-images';
const MARKER = `/storage/v1/object/public/${BUCKET}/`;
const CHUNK = 100;

function chunks<T>(items: T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += CHUNK) out.push(items.slice(i, i + CHUNK));
  return out;
}

/** The file in our bucket a public address names, or null for any other address. */
export function ourFilePath(url: unknown): string | null {
  if (typeof url !== 'string') return null;
  const path = url.split(MARKER)[1]?.split(/[?#]/)[0];
  if (!path) return null;
  try {
    return decodeURIComponent(path);
  } catch {
    return null;
  }
}

/** Every file of ours the recipe shows or keeps among its photos. */
export async function filesOfRecipe(supabase: SupabaseClient, recipeId: string): Promise<string[]> {
  const [recipe, gallery, scenes] = await Promise.all([
    supabase.from('recipes').select('image_url, sketch_url').eq('id', recipeId).maybeSingle(),
    supabase.from('recipe_images').select('url, storage_path').eq('recipe_id', recipeId),
    supabase.from('recipe_scenes').select('id').eq('recipe_id', recipeId),
  ]);
  if (recipe.error) throw recipe.error;
  if (gallery.error) throw gallery.error;
  const paths = new Set<string>();
  const add = (path: string | null) => { if (path) paths.add(path); };
  add(ourFilePath(recipe.data?.image_url));
  add(ourFilePath(recipe.data?.sketch_url));
  for (const row of gallery.data ?? []) add((row.storage_path as string | null) || ourFilePath(row.url));
  // The pictures of its scenes (0093); a legacy picture may have no path.
  // A file missed here is only left behind, and the recipe must always be
  // deleted (the tables are missing before the migration job): a read error
  // means no scene files.
  if (scenes.error) console.warn('Reading a recipe\'s scenes failed:', scenes.error.message);
  const sceneIds = (scenes.data ?? []).map((s) => s.id as string);
  for (const group of chunks(sceneIds)) {
    const pictures = await supabase.from('scene_pictures').select('url, storage_path').in('scene_id', group);
    if (pictures.error) {
      console.warn('Reading a recipe\'s scene pictures failed:', pictures.error.message);
      continue;
    }
    for (const row of pictures.data ?? []) add((row.storage_path as string | null) || ourFilePath(row.url));
  }
  return [...paths];
}

/**
 * The files among these that something still names: a recipe's cover or
 * drawing, a gallery row, a share still waiting, or a cached page reading
 * that has not expired.
 */
export async function filesStillUsed(supabase: SupabaseClient, paths: string[]): Promise<Set<string>> {
  const used = new Set<string>();
  const now = new Date().toISOString();
  for (const group of chunks(paths)) {
    // Stored as the public address the app made for the file, so the same
    // address finds every row that shows it.
    const byUrl = new Map(group.map((path) => [supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl, path]));
    const urls = [...byUrl.keys()];
    const [galleryByPath, galleryByUrl, covers, drawings, shares, previews, cached, scenesByPath, scenesByUrl] = await Promise.all([
      supabase.from('recipe_images').select('storage_path').in('storage_path', group),
      supabase.from('recipe_images').select('url').in('url', urls),
      supabase.from('recipes').select('image_url').in('image_url', urls),
      supabase.from('recipes').select('sketch_url').in('sketch_url', urls),
      supabase.from('recipe_shares').select('recipe_image_url').eq('status', 'pending').in('recipe_image_url', urls),
      supabase.from('recipe_shares').select('preview_images').eq('status', 'pending').overlaps('preview_images', urls),
      supabase.from('ai_cache').select('image_url:result->>image_url').gt('expires_at', now).in('result->>image_url', urls),
      // A scene's picture (0093); copies of a recipe name the same files. The
      // rows of a recipe being deleted are already gone (cascade) by now.
      supabase.from('scene_pictures').select('storage_path').in('storage_path', group),
      supabase.from('scene_pictures').select('url').in('url', urls),
    ]);
    for (const result of [galleryByPath, galleryByUrl, covers, drawings, shares, previews, cached, scenesByPath, scenesByUrl]) {
      if (result.error) throw result.error;
    }
    for (const row of galleryByPath.data ?? []) used.add(row.storage_path as string);
    const named = (url: unknown) => {
      const path = typeof url === 'string' ? byUrl.get(url) : undefined;
      if (path) used.add(path);
    };
    for (const row of scenesByPath.data ?? []) used.add(row.storage_path as string);
    for (const row of scenesByUrl.data ?? []) named(row.url);
    for (const row of galleryByUrl.data ?? []) named(row.url);
    for (const row of covers.data ?? []) named(row.image_url);
    for (const row of drawings.data ?? []) named(row.sketch_url);
    for (const row of shares.data ?? []) named(row.recipe_image_url);
    for (const row of previews.data ?? []) for (const url of (row.preview_images as string[] | null) ?? []) named(url);
    for (const row of cached.data ?? []) named((row as { image_url?: unknown }).image_url);
  }
  return used;
}

/**
 * Removes the files among these that nothing names any more, and says which.
 * Never throws: it runs after the recipe is gone, and a file left behind costs
 * space, not correctness. If the check itself fails, nothing is removed.
 */
export async function removeUnusedFiles(supabase: SupabaseClient, paths: string[]): Promise<string[]> {
  if (paths.length === 0) return [];
  try {
    const used = await filesStillUsed(supabase, paths);
    const unused = paths.filter((path) => !used.has(path));
    const removed: string[] = [];
    for (const group of chunks(unused)) {
      const { error } = await supabase.storage.from(BUCKET).remove(group);
      if (error) {
        console.error('Removing a deleted recipe\'s files failed:', error.message);
        continue;
      }
      removed.push(...group);
    }
    return removed;
  } catch (err) {
    console.error('Checking a deleted recipe\'s files failed:', err instanceof Error ? err.message : err);
    return [];
  }
}

/**
 * Deletes a recipe (its gallery, translations, ratings and plan entries go
 * with it by cascade) and then its files that nothing else shows.
 */
export async function deleteRecipeAndFiles(supabase: SupabaseClient, recipeId: string): Promise<{ removedFiles: number }> {
  const files = await filesOfRecipe(supabase, recipeId);
  const { error } = await supabase.from('recipes').delete().eq('id', recipeId);
  if (error) throw error;
  const removed = await removeUnusedFiles(supabase, files);
  return { removedFiles: removed.length };
}

/**
 * Deletes one gallery photo of the person's own, and its file when nothing
 * else names it. Copies of a recipe point at the same file, and the recipe's
 * cover may too, so the browser must never remove the file itself.
 */
export async function deletePhotoAndFile(
  supabase: SupabaseClient,
  imageId: string,
  userId: string,
): Promise<{ removedFile: boolean } | 'not-found' | 'forbidden'> {
  const { data: row, error: readError } = await supabase
    .from('recipe_images').select('id, user_id, url, storage_path').eq('id', imageId).maybeSingle();
  if (readError) throw readError;
  if (!row) return 'not-found';
  if (row.user_id !== userId) return 'forbidden';
  const { error } = await supabase.from('recipe_images').delete().eq('id', imageId);
  if (error) throw error;
  const path = (row.storage_path as string | null) || ourFilePath(row.url);
  if (!path) return { removedFile: false };
  const removed = await removeUnusedFiles(supabase, [path]);
  return { removedFile: removed.length > 0 };
}
