/**
 * A recipe's steps as the editor shows them, a field each.
 *
 * `recipes.instructions` is one string and a step is what lies between two
 * line breaks: the recipe, cook mode, the print sheet, the public page and
 * translation (`splitSteps()` on the server) all read it that way. The editor
 * takes it apart when it opens and joins it again when it saves, so nothing
 * else has to know.
 */

/** The steps of a recipe; one empty step when it has none, so there is a field to write in. */
export function toSteps(instructions: string | null | undefined): string[] {
  const steps = (instructions ?? '').split(/[\r\n]+/).map((step) => step.trim()).filter(Boolean);
  return steps.length > 0 ? steps : [''];
}

/** The steps as they are stored: a line each, empty ones left out. */
export function fromSteps(steps: string[]): string {
  return steps.flatMap((step) => toSteps(step)).filter(Boolean).join('\n');
}

/** A copy of the list with one item moved to another place. */
export function moveItem<T>(list: T[], from: number, to: number): T[] {
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

/**
 * The steps that take a step's place when text is pasted into it: a step per
 * pasted line, with what stood before the cursor (or selection) in front of
 * the first and what stood after it behind the last.
 */
export function pasteIntoStep(step: string, selStart: number, selEnd: number, pasted: string): string[] {
  const lines = pasted.split(/[\r\n]+/).filter((line) => line.trim());
  if (lines.length === 0) lines.push('');
  lines[0] = step.slice(0, selStart) + lines[0];
  lines[lines.length - 1] += step.slice(selEnd);
  return lines;
}
