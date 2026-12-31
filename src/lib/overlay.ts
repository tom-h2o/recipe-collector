/**
 * Whether something is open over the page: the recipe, the editor, cook mode,
 * a sheet or a question. Each is a dialog (components/ui/dialog.tsx).
 */
export function isOverlayOpen(): boolean {
  return document.querySelector('[role="dialog"], [role="alertdialog"]') !== null;
}

/** Whether an element takes typed letters. */
export function isTextField(target: EventTarget | null): boolean {
  return target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement;
}
