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
