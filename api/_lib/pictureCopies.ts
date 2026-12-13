import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { captureException } from './sentry.js';

/**
 * A copy of a recipe (an accepted share, a collection share) takes the
 * original's scenes and pictures along (migration 0093).
 *
 * The files are not copied: a picture row of the copy names the same file as
 * the original's (`url`, `storage_path`), which is why deleting a file asks
 * whether any other row still names it (recipeFiles.ts).
 *
 * Scenes keep their `created_at`, so the copy's default scene (the newest the
 * owner made) is the same one; `created_by` is null, as the server's. Pictures
 * keep theirs: it says who painted them. The copy's owner starts with the
 * original owner's choices, mapped to the copy's rows, except the style: it is
 * a taste, and each person has their own. Jobs still waiting are not copied.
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
  const { fromRecipeId, toRecipeId, ownerOfCopy, originalOwner } = input;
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
  if (recipeChoices.length > 0) {
    await must(supabase.from('recipe_picture_choices').insert(recipeChoices.map((c) => ({
      user_id: ownerOfCopy,
      recipe_id: toRecipeId,
      scene_id: c.scene_id ? (sceneIdFor.get(c.scene_id as string) ?? null) : null,
      painting_over_photo: c.painting_over_photo ?? null,
    }))));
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
