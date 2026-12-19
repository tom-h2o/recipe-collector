import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { localDay } from '@/lib/cookedAgo';
import { t } from '@/i18n';
import { useRecipeStore } from '@/store/recipeStore';

/**
 * The person's own cooked days for one recipe (migration 0097).
 *
 * `last` and `count` start from the recipe's computed fields and change at
 * once on a tap; a failure puts them back. Every write asks for its row back,
 * because a write RLS refuses matches nothing and returns no error. One action
 * at a time: a second tap while one is on its way sends nothing. The list's
 * recipe follows (`mergeRecipe`), so its card and the sort see the change.
 */
export interface CookedHistory {
  last: string | null;
  count: number;
  cookedToday: boolean;
  /** Every day, newest first, once `loadDays` has run; null before. */
  days: string[] | null;
  loadDays: () => Promise<void>;
  /** 'added' when a row was written, 'already' when today was marked before. */
  markToday: () => Promise<'added' | 'already'>;
  /** Takes back the last `markToday` that added a row. */
  undoMark: () => Promise<void>;
  unmark: (day: string) => Promise<void>;
  addDay: (day: string) => Promise<void>;
  busy: boolean;
  error: string | null;
}

type Values = { last: string | null; count: number };

const CONFLICT = 'recipe_id,user_id,cooked_on';

function newestFirst(days: string[]): string[] {
  return [...new Set(days)].sort((a, b) => (a < b ? 1 : a > b ? -1 : 0));
}

export function useCookedHistory(recipeId: string, initial: Values): CookedHistory {
  const mergeRecipe = useRecipeStore((s) => s.mergeRecipe);
  const [values, setValues] = useState<Values>(initial);
  const [days, setDays] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busyRef = useRef(false);
  const valuesRef = useRef(values);
  valuesRef.current = values;
  const daysRef = useRef(days);
  daysRef.current = days;
  /** Counts writes: a read that started before one is out of date when it arrives. */
  const writes = useRef(0);
  /** What was shown before the last mark that added a row, for Undo. */
  const beforeMark = useRef<{ values: Values; days: string[] | null } | null>(null);

  // Another recipe, or the list read again: start from its values.
  useEffect(() => {
    if (busyRef.current) return;
    setValues({ last: initial.last, count: initial.count });
  }, [recipeId, initial.last, initial.count]);
  useEffect(() => { setDays(null); beforeMark.current = null; }, [recipeId]);

  const show = useCallback((next: Values, nextDays: string[] | null) => {
    writes.current += 1;
    setValues(next);
    setDays(nextDays);
    mergeRecipe(recipeId, { last_cooked: next.last, cooked_count: next.count });
  }, [mergeRecipe, recipeId]);

  /** Runs one action; refuses a second while it runs. */
  const run = useCallback(async <R,>(action: () => Promise<R>, idle: R): Promise<R> => {
    if (busyRef.current) return idle;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      return await action();
    } catch (e) {
      setError(t('That did not work. Try again.'));
      throw e;
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, []);

  const loadDays = useCallback(async () => {
    const asked = writes.current;
    const { data, error: readError } = await supabase
      .from('recipe_cooked')
      .select('cooked_on')
      .eq('recipe_id', recipeId)
      .order('cooked_on', { ascending: false });
    // A mark or a removal since: its values are newer than this answer.
    if (writes.current !== asked) return;
    if (readError) { setError(t('That did not work. Try again.')); return; }
    const list = newestFirst(((data ?? []) as { cooked_on: string }[]).map((r) => r.cooked_on));
    setDays(list);
    const next = { last: list[0] ?? null, count: list.length };
    const shown = valuesRef.current;
    if (next.last !== shown.last || next.count !== shown.count) show(next, list);
  }, [recipeId, show]);

  // The days are read when the recipe opens: it may come with no cooked fields
  // (from the planner, the shopping list, Suggest) or with ones from before a
  // mark (reopened after an edit), and only the table knows.
  useEffect(() => {
    if (recipeId) void loadDays();
  }, [recipeId, loadDays]);

  const markToday = useCallback(() => run<'added' | 'already'>(async () => {
    const today = localDay();
    const before = { values: valuesRef.current, days: daysRef.current };
    if (before.values.last !== null && before.values.last >= today) return 'already';
    const optimistic = { last: today, count: before.values.count + 1 };
    setValues(optimistic);
    const { data, error: writeError } = await supabase
      .from('recipe_cooked')
      .upsert({ recipe_id: recipeId, cooked_on: today }, { onConflict: CONFLICT, ignoreDuplicates: true })
      .select('cooked_on');
    if (writeError) {
      setValues(before.values);
      throw new Error(writeError.message);
    }
    if (!data || data.length === 0) {
      // Marked before, on another device or tab: it is there, once. How many
      // days there are is not known here, so they are read again.
      show({ last: today, count: Math.max(1, before.values.count) }, null);
      await loadDays();
      return 'already';
    }
    beforeMark.current = before;
    show(optimistic, before.days && newestFirst([today, ...before.days]));
    return 'added';
  }, 'already'), [loadDays, recipeId, run, show]);

  const remove = useCallback(async (day: string) => {
    const { data, error: deleteError } = await supabase
      .from('recipe_cooked')
      .delete()
      .eq('recipe_id', recipeId)
      .eq('cooked_on', day)
      .select('cooked_on');
    if (deleteError) throw new Error(deleteError.message);
    if (!data || data.length === 0) throw new Error('Nothing was removed.');
  }, [recipeId]);

  const undoMark = useCallback(() => run(async () => {
    const before = beforeMark.current;
    if (!before) return;
    await remove(localDay());
    beforeMark.current = null;
    show(before.values, before.days);
  }, undefined), [remove, run, show]);

  const unmark = useCallback((day: string) => run(async () => {
    await remove(day);
    beforeMark.current = null;
    const list = daysRef.current ? daysRef.current.filter((d) => d !== day) : null;
    const shown = valuesRef.current;
    show(list ? { last: list[0] ?? null, count: list.length } : { last: shown.last === day ? null : shown.last, count: Math.max(0, shown.count - 1) }, list);
  }, undefined), [remove, run, show]);

  const addDay = useCallback((day: string) => run(async () => {
    const { data, error: writeError } = await supabase
      .from('recipe_cooked')
      .upsert({ recipe_id: recipeId, cooked_on: day }, { onConflict: CONFLICT, ignoreDuplicates: true })
      .select('cooked_on');
    if (writeError) throw new Error(writeError.message);
    if (!data || data.length === 0) return; // That day was there already.
    beforeMark.current = null;
    const list = daysRef.current ? newestFirst([day, ...daysRef.current]) : null;
    const shown = valuesRef.current;
    show(list
      ? { last: list[0] ?? null, count: list.length }
      : { last: shown.last && shown.last > day ? shown.last : day, count: shown.count + 1 }, list);
  }, undefined), [recipeId, run, show]);

  return {
    last: values.last,
    count: values.count,
    cookedToday: values.last !== null && values.last >= localDay(),
    days,
    loadDays,
    markToday,
    undoMark,
    unmark,
    addDay,
    busy,
    error,
  };
}
