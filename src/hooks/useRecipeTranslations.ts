import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { t } from '@/i18n';
import type { Ingredient, RecipeTranslation } from '@/types';

/** What the owner may change in a stored translation (column grants, 0099). */
export interface TranslationText {
  title: string;
  description: string | null;
  instructions: string;
  ingredients: Ingredient[];
}

/**
 * Which languages a recipe has already been translated into, and a way to
 * throw one away or correct it.
 *
 * Translations are cached in recipe_translations and cost a Gemini call to
 * create, so knowing which ones exist is the difference between re-reading a
 * cached result and spending another call from the daily allowance. The
 * language picker had no way to show that, so every language looked identical
 * whether it was free or not.
 */
export function useRecipeTranslations(recipeId: string | null, canWrite: boolean) {
  const [languages, setLanguages] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);

  const fetchLanguages = useCallback(async () => {
    if (!recipeId) { setLanguages([]); return; }
    setLoading(true);
    const { data } = await supabase
      .from('recipe_translations')
      .select('language_code')
      .eq('recipe_id', recipeId);
    setLanguages((data ?? []).map((r) => r.language_code as string));
    setLoading(false);
  }, [recipeId]);

  useEffect(() => { fetchLanguages(); }, [fetchLanguages]);

  /**
   * Returns true when the row is really gone.
   *
   * .select() is load-bearing: a delete the policy refuses matches zero rows
   * and comes back with no error at all, so without asking for the affected
   * rows this would report success while the translation stayed exactly where
   * it was.
   */
  const remove = useCallback(async (languageCode: string): Promise<boolean> => {
    if (!recipeId || !canWrite) return false;
    setRemoving(languageCode);
    try {
      const { data, error } = await supabase
        .from('recipe_translations')
        .delete()
        .eq('recipe_id', recipeId)
        .eq('language_code', languageCode)
        .select('id');

      if (error || !data || data.length === 0) return false;
      setLanguages((prev) => prev.filter((c) => c !== languageCode));
      return true;
    } finally {
      setRemoving(null);
    }
  }, [recipeId, canWrite]);

  /**
   * Stores the owner's correction of one translation and resolves to the row
   * as stored. Throws in words for a person when nothing was written: like a
   * delete, an update the policy refuses matches no row and reports no error.
   */
  const update = useCallback(async (languageCode: string, text: TranslationText): Promise<RecipeTranslation> => {
    const failed = new Error(t('The translation could not be saved.'));
    if (!recipeId || !canWrite) throw failed;
    const { data, error } = await supabase
      .from('recipe_translations')
      .update(text)
      .eq('recipe_id', recipeId)
      .eq('language_code', languageCode)
      .select('*');
    if (error || !data || data.length === 0) throw failed;
    return data[0] as RecipeTranslation;
  }, [recipeId, canWrite]);

  return { languages, loading, removing, remove, update, refresh: fetchLanguages };
}
