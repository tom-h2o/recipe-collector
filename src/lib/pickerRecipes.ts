/**
 * The recipes the meal planner's picker offers, and the order it offers them
 * in.
 *
 * The picker used to list the vault's `recipes`: the pages loaded so far (24
 * at a time) under whatever search or filter the vault had on. A recipe past
 * the first page could neither be seen nor found, and a "Vegan" chip left on
 * in the vault silently narrowed the planner too. It now asks the table
 * itself, every recipe the person can see, with the vault's own search.
 */
import type { Recipe } from '@/types';

/** The columns a row in the picker needs; not the 768-float embedding. */
export const PICKER_COLUMNS = 'id, title, image_url, sketch_url, cover_shows_dish, servings, yield_unit, tags, is_favourite, preferred_language, user_id, painting, painting_over_photo, cover_photo';

/** More than anyone's vault holds; below the API's silent 1000-row cap. */
export const PICKER_LIMIT = 500;

export type PickerRecipe = Pick<Recipe, 'id' | 'title' | 'image_url' | 'sketch_url' | 'painting' | 'painting_over_photo' | 'cover_photo' | 'cover_shows_dish' | 'servings' | 'yield_unit' | 'tags' | 'is_favourite' | 'preferred_language' | 'user_id'>;

export interface PickerSections {
  /** Recipes tagged with the meal being filled ("Breakfast" for breakfast). */
  matching: PickerRecipe[];
  /** Everything else. */
  rest: PickerRecipe[];
}

/**
 * Splits the list into the recipes tagged for the meal and the rest, each
 * with favourites first and otherwise in the order given (by title).
 *
 * The meal slots and the meal tags share their stored values (Breakfast,
 * Lunch, Dinner, Snack), so no mapping is needed. It sorts rather than
 * filters: the tags are the AI's, and a recipe it did not tag for breakfast
 * must still be one tap away.
 */
export function pickerSections(recipes: readonly PickerRecipe[], meal: string): PickerSections {
  const favouritesFirst = (list: PickerRecipe[]) => [
    ...list.filter((r) => r.is_favourite),
    ...list.filter((r) => !r.is_favourite),
  ];
  const matching: PickerRecipe[] = [];
  const rest: PickerRecipe[] = [];
  for (const r of recipes) (Array.isArray(r.tags) && r.tags.includes(meal) ? matching : rest).push(r);
  return { matching: favouritesFirst(matching), rest: favouritesFirst(rest) };
}
