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
 * What a step's field holds after typing, as steps: a line break ends a step.
 * Read from the field's whole value, not from the key that was pressed, since
 * a phone's keyboard may report no Enter key at all. Pressing Enter at the end
 * therefore gives an empty step to go on in; blank lines in pasted text give
 * none.
 */
export function splitStep(value: string, pasted: boolean): string[] {
  const lines = value.split(/\r?\n/);
  if (!pasted) return lines;
  const written = lines.filter((line) => line.trim());
  return written.length > 0 ? written : [''];
}
