import { useCallback, useEffect, useMemo, useState } from 'react';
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
 * `own` is the style the server uses for the person (picture_view): their own
 * choice, else the admin's default. `otherStyleRecipeIds` are the recipes
 * whose chosen style differs from it; the store holds the same list so the
 * "Other style" filter can narrow the vault to them.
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

  const [rows, setRows] = useState<{ recipe_id: string; style: string }[]>([]);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (): Promise<void> => {
    if (!userId) return;
    const { data, error: readError } = await supabase
      .from('recipe_picture_choices')
      .select('recipe_id, style')
      .eq('user_id', userId)
      .not('style', 'is', null);
    // A read that failed shows no line, rather than a wrong one.
    setRows(readError ? [] : ((data ?? []) as { recipe_id: string; style: string }[]));
    setReady(true);
  }, [userId]);

  useEffect(() => { void load(); }, [load]);

  const otherStyleRecipeIds = useMemo(() => rows.filter((r) => r.style !== own).map((r) => r.recipe_id), [rows, own]);
  const key = otherStyleRecipeIds.join(',');
  // Not before the rows are read: the store keeps the last answer until then,
  // so the filter does not lose its recipes while Settings opens.
  useEffect(() => {
    if (ready) useRecipeStore.getState().setOtherStyleIds(key ? key.split(',') : []);
  }, [key, ready]);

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
      if (writeError || !data || data.length < otherStyleRecipeIds.length) {
        // Some rows may have changed; read what is there rather than guess.
        setError(writeError ? translateMessage(writeError.message) : t(NOT_SAVED));
        await load();
        return false;
      }
      const cleared = new Set(otherStyleRecipeIds);
      setRows((current) => current.filter((r) => !cleared.has(r.recipe_id)));
      return true;
    } finally {
      setBusy(false);
    }
  }, [userId, otherStyleRecipeIds, busy, load]);

  return { own, adminDefault, chosen: mine !== null, otherStyleRecipeIds, ready, useMineEverywhere, busy, error };
}
