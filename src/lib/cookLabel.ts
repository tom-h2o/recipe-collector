import { msg } from '../i18n';

/** The stored tag that marks a recipe as one for the oven (shared/tags.ts). */
const BAKING_TAG = 'Baking';

/**
 * Whether a recipe is baked rather than cooked: it carries the Baking tag.
 * A cake whose button said "Cook" read oddly, so the button, and cook mode's
 * way out, say "Bake" for these. The mode itself is the same.
 */
export function isBaking(recipe: { tags?: readonly string[] | null } | null | undefined): boolean {
  return !!recipe?.tags?.includes(BAKING_TAG);
}

/** The label of the button that opens cook mode, untranslated (pass it to t()). */
export function cookButtonLabel(recipe: { tags?: readonly string[] | null } | null | undefined): string {
  return isBaking(recipe) ? msg('Bake') : msg('Cook');
}

/** The label of cook mode's close button, untranslated (pass it to t()). */
export function exitCookModeLabel(recipe: { tags?: readonly string[] | null } | null | undefined): string {
  return isBaking(recipe) ? msg('Exit baking mode') : msg('Exit cook mode');
}

type Tagged = { tags?: readonly string[] | null } | null | undefined;

/**
 * The time on the heat or in the oven (`cook_time_mins`), as the recipe shows
 * it beside the prep time, untranslated (pass it to t() with `{ n }`). It was
 * "Cook" for every recipe, which German showed as "Garen" — odd on a cake.
 */
export function cookTimeLabel(recipe: Tagged): string {
  return isBaking(recipe) ? msg('Bake {n}m') : msg('Cook {n}m');
}

/** The same time on the printed sheet, untranslated (pass it to t() with `{ n }`). */
export function cookTimePrintLabel(recipe: Tagged): string {
  return isBaking(recipe) ? msg('Bake {n} min') : msg('Cook {n} min');
}

/**
 * The editor's label for that field. A new recipe has no tags until it is
 * saved and tagged, so it says both.
 */
export function cookTimeFieldLabel(recipe: Tagged, isNew: boolean): string {
  if (isNew) return msg('Cook or bake##time');
  return isBaking(recipe) ? msg('Bake##time') : msg('Cook##time');
}
