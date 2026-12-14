import { supabase } from '@/lib/supabase';
import { addCoverToGallery } from '@/hooks/useRecipeImages';
import { isOwnPhotoUrl } from '../../shared/photoUrl';

/**
 * Copies a linked account's recipe into your own vault, recording where it came
 * from so the original drops out of your linked list rather than appearing twice.
 * Translations come along, matching what accepting a shared recipe already does.
 */
export async function adoptRecipe(recipe: Record<string, unknown>, userId: string): Promise<string> {
  const originalId = recipe.id as string;

  const { data: existing } = await supabase
    .from('recipes')
    .select('id')
    .eq('user_id', userId)
    .eq('copied_from_recipe_id', originalId)
    .maybeSingle();
  if (existing) return existing.id as string;

  const { data: copy, error } = await supabase
    .from('recipes')
    .insert({
      title: recipe.title,
      description: recipe.description,
      ingredients: recipe.ingredients,
      instructions: recipe.instructions,
      image_url: recipe.image_url,
      servings: recipe.servings,
      original_servings: recipe.original_servings,
      prep_time_mins: recipe.prep_time_mins,
      cook_time_mins: recipe.cook_time_mins,
      tags: recipe.tags,
      nutrition: recipe.nutrition,
      source_url: recipe.source_url,
      source_name: recipe.source_name,
      original_language: recipe.original_language,
      user_id: userId,
      copied_from_recipe_id: originalId,
    })
    .select('id')
    .single();
  if (error || !copy) throw new Error(error?.message ?? 'Could not save the recipe.');

  const { data: translations } = await supabase.from('recipe_translations').select('*').eq('recipe_id', originalId);
  if (translations && translations.length > 0) {
    await supabase.from('recipe_translations').insert(
      translations.map((t: Record<string, unknown>) => ({
        recipe_id: copy.id,
        language_code: t.language_code,
        title: t.title,
        description: t.description,
        ingredients: t.ingredients,
        instructions: t.instructions,
      })),
    );
  }

  await copyGallery(originalId, copy.id as string, userId, recipe.image_url);

  return copy.id as string;
}

/**
 * The original's gallery rows (the same files) for the copy, then its cover as
 * a row when none names it. Under RLS, and best effort: the copy stands
 * without them, so a failure is ignored.
 */
async function copyGallery(originalId: string, copyId: string, userId: string, cover: unknown): Promise<void> {
  try {
    const { data, error } = await supabase
      .from('recipe_images')
      .select('url, storage_path, source, sort_order, created_at')
      .eq('recipe_id', originalId)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true });
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as Record<string, unknown>[];
    if (rows.length > 0) {
      const { error: insertError } = await supabase.from('recipe_images').insert(
        rows.map((r) => ({
          recipe_id: copyId,
          user_id: userId,
          url: r.url,
          storage_path: r.storage_path,
          source: r.source,
          sort_order: r.sort_order,
          // Kept, so rows tied on sort_order stay in the original's order.
          created_at: r.created_at,
        })),
      );
      if (insertError) throw new Error(insertError.message);
    }
    if (typeof cover === 'string' && cover !== '' && !rows.some((r) => r.url === cover)) {
      const source = isOwnPhotoUrl(cover, import.meta.env.VITE_SUPABASE_URL) ? 'upload' : 'website';
      await addCoverToGallery(copyId, userId, cover, source);
    }
  } catch (err) {
    console.error('Copying the gallery failed:', err);
  }
}
