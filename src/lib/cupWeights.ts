import type { Ingredient } from '@/types';

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * The rows of an editor as they are saved: an estimate was made for one
 * ingredient, so it goes when its row is now another one ("red pepper" typed
 * over with "spinach"). Compared on saving, not while typing, so a name
 * changed and changed back keeps its weight.
 */
export function keepCupEstimates(rows: Ingredient[], loaded: Ingredient[]): Ingredient[] {
  return rows.map((row) => {
    if (!('cup_grams' in row)) return row;
    const { cup_grams, ...rest } = row;
    return cup_grams !== undefined && loaded.some((was) => was.cup_grams === cup_grams && sameName(was.name, row.name)) ? row : rest;
  });
}
