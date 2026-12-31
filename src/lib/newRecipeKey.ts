import { isOverlayOpen, isTextField } from '@/lib/overlay';

/**
 * Whether a key press is the "n" shortcut for a new recipe. Not while a field
 * has the focus, and not while anything is open: with the editor open and one
 * of its buttons focused, "n" used to empty the form and lose the edits.
 */
export function isNewRecipeKey(e: KeyboardEvent): boolean {
  if (e.key !== 'n' || e.metaKey || e.ctrlKey || e.altKey) return false;
  return !isTextField(e.target) && !isOverlayOpen();
}
