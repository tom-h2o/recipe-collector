import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { captureException } from './sentry.js';
import { keepCoverInGallery } from './sketch.js';

/**
 * A copy of a recipe (an accepted share, a collection share) takes the
 * original's scenes and pictures along (migration 0093).
 *
 * The files are not copied: a picture row of the copy names the same file as
 * the original's (`url`, `storage_path`), which is why deleting a file asks
 * whether any other row still names it (recipeFiles.ts).
 *
 * Scenes keep their `created_at`; `created_by` is null, as the server's, so a
 * scene a connected account made on the original becomes eligible as the
 * copy's default. To keep the copy's owner on what the original owner saw, the
 * original owner's effective scene (their choice, else picture_view()'s) is
 * written as the copy owner's scene choice. Pictures keep their `created_by`:
 * it says who painted them. The copy's owner starts with the original owner's
 * choices, mapped to the copy's rows, except the style: it is a taste, and
 * each person has their own. Jobs still waiting are not copied.
 */

type Row = Record<string, unknown>;

export interface CopyPicturesInput {
  fromRecipeId: string;
  toRecipeId: string;
  ownerOfCopy: string;
  originalOwner: string;
}

async function must<T>(query: PromiseLike<{ data: T | null; error: { message: string } | null }>): Promise<T | null> {
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data;
}

async function copyOrThrow(supabase: SupabaseClient, input: CopyPicturesInput): Promise<void> {
  const { fromRecipeId, toRecipeId } = input;
  const scenes = (await must<Row[]>(
    supabase.from('recipe_scenes').select('*').eq('recipe_id', fromRecipeId).order('created_at', { ascending: true }),
  )) ?? [];
  if (scenes.length === 0) return;

  const sceneIdFor = new Map<string, string>();
  const sceneRows = scenes.map((s) => {
    const id = randomUUID();
    sceneIdFor.set(s.id as string, id);
    return {
      id,
      recipe_id: toRecipeId,
      scene: s.scene,
      title_en: s.title_en,
      title_de: s.title_de,
      direction: s.direction,
      kind: s.kind,
      created_at: s.created_at,
      created_by: null,
    };
  });
  await must(supabase.from('recipe_scenes').insert(sceneRows));
  try {
    await copyPicturesOnto(supabase, input, scenes, sceneIdFor);
  } catch (err) {
    // Nothing half-copied: the copy goes without scenes, as before 0093.
    await supabase.from('recipe_scenes').delete().in('id', [...sceneIdFor.values()]);
    throw err;
  }
}

async function copyPicturesOnto(
  supabase: SupabaseClient,
  input: CopyPicturesInput,
  _scenes: Row[],
  sceneIdFor: Map<string, string>,
): Promise<void> {
  const { fromRecipeId, toRecipeId, ownerOfCopy, originalOwner } = input;
  const pictures = (await must<Row[]>(
    supabase.from('scene_pictures').select('*').in('scene_id', [...sceneIdFor.keys()]).order('created_at', { ascending: true }),
  )) ?? [];
  const pictureIdFor = new Map<string, string>();
  const pictureRows = pictures.map((p) => {
    const id = randomUUID();
    pictureIdFor.set(p.id as string, id);
    return {
      id,
      scene_id: sceneIdFor.get(p.scene_id as string),
      style: p.style,
      variant: p.variant,
      url: p.url,
      storage_path: p.storage_path,
      prompt: p.prompt,
      created_at: p.created_at,
      created_by: p.created_by,
    };
  });
  if (pictureRows.length > 0) await must(supabase.from('scene_pictures').insert(pictureRows));

  // Choices are a convenience: a failure here leaves the copy on the defaults.
  const recipeChoices = (await must<Row[]>(
    supabase.from('recipe_picture_choices').select('*').eq('user_id', originalOwner).eq('recipe_id', fromRecipeId),
  )) ?? [];
  const chosen = recipeChoices[0];
  let originalScene: string | null = (chosen?.scene_id as string | null) ?? null;
  if (!originalScene) {
    // No choice of their own: the scene they see by the rules. A failed read
    // leaves the copy on its defaults.
    const { data: view, error: viewError } = await supabase.rpc('picture_view', { p_recipe: fromRecipeId, p_viewer: originalOwner });
    if (!viewError) originalScene = ((view as Row | null)?.scene_id as string | null) ?? null;
  }
  const copiedScene = originalScene ? (sceneIdFor.get(originalScene) ?? null) : null;
  if (chosen || copiedScene) {
    await must(supabase.from('recipe_picture_choices').insert([{
      user_id: ownerOfCopy,
      recipe_id: toRecipeId,
      scene_id: copiedScene,
      painting_over_photo: chosen?.painting_over_photo ?? null,
    }]));
  }
  const pictureChoices = (await must<Row[]>(
    supabase.from('scene_picture_choices').select('*').eq('user_id', originalOwner).in('scene_id', [...sceneIdFor.keys()]),
  )) ?? [];
  const mapped = pictureChoices
    .filter((c) => sceneIdFor.has(c.scene_id as string) && pictureIdFor.has(c.picture_id as string))
    .map((c) => ({
      user_id: ownerOfCopy,
      scene_id: sceneIdFor.get(c.scene_id as string),
      style: c.style,
      picture_id: pictureIdFor.get(c.picture_id as string),
    }));
  if (mapped.length > 0) await must(supabase.from('scene_picture_choices').insert(mapped));
}

/** Never throws: a failure is reported, and the copy keeps its text and photos. */
export async function copyPictures(supabase: SupabaseClient, input: CopyPicturesInput): Promise<void> {
  try {
    await copyOrThrow(supabase, input);
  } catch (err) {
    captureException(err);
    console.error('Copying a recipe\'s pictures failed:', err instanceof Error ? err.message : err);
  }
}

export interface CopyGalleryInput {
  fromRecipeId: string;
  toRecipeId: string;
  ownerOfCopy: string;
}

/**
 * The original's gallery rows (`recipe_images`) for the copy: the same files
 * under rows of the copy's owner, in the original's order. A cover no copied
 * row names is added as a row too, so every cover is one of the photos (0096).
 * Never throws: a failure is reported, and the copy keeps its text and cover.
 */
export async function copyGallery(supabase: SupabaseClient, input: CopyGalleryInput): Promise<void> {
  try {
    const { fromRecipeId, toRecipeId, ownerOfCopy } = input;
    const rows = (await must<Row[]>(
      supabase
        .from('recipe_images')
        .select('url, storage_path, source, sort_order, created_at')
        .eq('recipe_id', fromRecipeId)
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: true }),
    )) ?? [];
    if (rows.length > 0) {
      await must(supabase.from('recipe_images').insert(rows.map((r) => ({
        recipe_id: toRecipeId,
        user_id: ownerOfCopy,
        url: r.url,
        storage_path: r.storage_path,
        source: r.source,
        sort_order: r.sort_order,
        // Kept, so rows tied on sort_order stay in the original's order.
        created_at: r.created_at,
      }))));
    }
    const copy = (await must<Row[]>(supabase.from('recipes').select('id, user_id, image_url').eq('id', toRecipeId))) ?? [];
    const cover = copy[0]?.image_url;
    if (typeof cover === 'string' && cover !== '' && !rows.some((r) => r.url === cover)) {
      await keepCoverInGallery(supabase, { id: toRecipeId, user_id: ownerOfCopy, image_url: cover });
    }
  } catch (err) {
    captureException(err);
    console.error('Copying a recipe\'s gallery failed:', err instanceof Error ? err.message : err);
  }
}
