import { useCallback, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { msg, t, translateMessage } from '@/i18n';
import { useRecipeStore } from '@/store/recipeStore';
import { DEFAULT_SKETCH_STYLE, isPictureStyle, type PictureStyleId } from '../../shared/sketchPrompt';

/**
 * The person's style of pictures and the recipes that show another one
 * (migration 0093). The style itself is a setting, saved by Settings' Save
 * button with the temperature unit (`useSettings`); it arrives here as
 * `saved`. What this hook adds is the other half: the rows of
 * `recipe_picture_choices` with a `style` of their own, which win over the
 * person's style for that recipe.
 *
 * The rows and the list of other-style recipes live in the recipe store, kept
 * current by App (sign-in, a saved style) and by usePictureView (a style
 * written or cleared for one recipe); this hook only reads them and clears.
 *
 * `own` is the style the server uses for the person (picture_view): their own
 * choice, else the admin's default. `otherStyleRecipeIds` are the recipes
 * whose chosen style differs from it; the "Other style" filter narrows the
 * vault to the same list.
 *
 * `useMineEverywhere` sets `style = null` on exactly those rows. Their scene
 * and painting-over-photo choices stay; the rows are asked for back, since
 * row-level security refuses a write by matching nothing.
 */

const NOT_SAVED = msg('Could not save your choice.');

interface Saved {
  /** The person's own style as saved; null until they choose one. */
  sketch_style?: PictureStyleId | null;
  /** The admin's default (row 1). */
  default_sketch_style?: PictureStyleId;
}

export interface PictureStyleState {
  /** The style the person's pictures are painted in: their choice, else the admin's default. */
  own: PictureStyleId;
  adminDefault: PictureStyleId;
  /** Whether the person has chosen (saved) a style of their own. */
  chosen: boolean;
  otherStyleRecipeIds: string[];
  /** Whether the other-style rows have been read yet. */
  ready: boolean;
  /** Clears the style chosen for single recipes. Resolves false, with a message in `error`, when it did not work. */
  useMineEverywhere(): Promise<boolean>;
  busy: boolean;
  error: string | null;
}

export function usePictureStyle(userId: string | null, saved: Saved): PictureStyleState {
  const adminDefault = isPictureStyle(saved.default_sketch_style) ? saved.default_sketch_style : DEFAULT_SKETCH_STYLE;
  const mine = isPictureStyle(saved.sketch_style) ? saved.sketch_style : null;
  const own = mine ?? adminDefault;

  const otherStyleRecipeIds = useRecipeStore((s) => s.otherStyleIds);
  const ready = useRecipeStore((s) => s.styleChoicesReady);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const useMineEverywhere = useCallback(async () => {
    if (!userId || otherStyleRecipeIds.length === 0 || busy) return false;
    setBusy(true);
    setError(null);
    try {
      const { data, error: writeError } = await supabase
        .from('recipe_picture_choices')
        .update({ style: null })
        .eq('user_id', userId)
        .in('recipe_id', otherStyleRecipeIds)
        .select('recipe_id');
      const failed = !!writeError || !data || data.length < otherStyleRecipeIds.length;
      if (failed) setError(writeError ? translateMessage(writeError.message) : t(NOT_SAVED));
      // Some rows may have changed even on a failure: read what is there.
      await useRecipeStore.getState().reloadStyleChoices();
      return !failed;
    } finally {
      setBusy(false);
    }
  }, [userId, otherStyleRecipeIds, busy]);

  return { own, adminDefault, chosen: mine !== null, otherStyleRecipeIds, ready, useMineEverywhere, busy, error };
}
