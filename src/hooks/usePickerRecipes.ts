import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { getAdoptedOriginalIds } from '@/store/recipeStore';
import { readWithPainting } from '../../shared/paintingFields';
import { searchWords } from '@/lib/searchWords';
import { PICKER_COLUMNS, PICKER_LIMIT, type PickerRecipe } from '@/lib/pickerRecipes';

/** How long typing has to pause before the table is asked again. */
const SEARCH_DELAY_MS = 250;

/**
 * Every recipe the person can see (their own and linked accounts', through
 * RLS), for the meal planner's picker, searched like the vault: each typed
 * word anywhere in `search_text`. Independent of the vault's loaded pages and
 * its filters. Asks only while `open`; an answer overtaken by a newer search
 * is dropped.
 */
export function usePickerRecipes(open: boolean, search: string) {
  const [recipes, setRecipes] = useState<PickerRecipe[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const run = async () => {
      setLoading(true);
      try {
        // As in the vault: an original the person adopted a copy of is not
        // listed beside the copy.
        const adopted = await getAdoptedOriginalIds();
        const ask = (columns: string) => {
          let query = supabase.from('recipes').select(columns);
          if (adopted.length > 0) query = query.not('id', 'in', `(${adopted.join(',')})`);
          // The vault's search (applySearch in recipeStore): each typed word
          // somewhere in search_text, so ingredients and German or English
          // words are found too, not only the title.
          for (const word of searchWords(search)) query = query.ilike('search_text', `%${word}%`);
          return query.order('title', { ascending: true }).limit(PICKER_LIMIT);
        };
        // The minutes after a deploy before migration 0093 adds the painting fields.
        let { data, error } = await readWithPainting(ask, PICKER_COLUMNS);
        // The minutes after a deploy before migration 0088 adds the unit.
        if (error && (error.code === '42703' || error.code === 'PGRST204') && (error.message ?? '').includes('yield_unit')) {
          ({ data, error } = await readWithPainting(ask, PICKER_COLUMNS.replace(', yield_unit', '')));
        }
        if (cancelled) return;
        if (error) throw error;
        setRecipes((data ?? []) as unknown as PickerRecipe[]);
        setFailed(false);
      } catch {
        if (!cancelled) setFailed(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    // The first answer at once; while typing, after a pause.
    const timer = window.setTimeout(run, search.trim() ? SEARCH_DELAY_MS : 0);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [open, search]);

  return { recipes, loading, failed };
}
