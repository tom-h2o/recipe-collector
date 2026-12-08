
/** Anything with a part: an Ingredient, or a row drawn from one. */
type WithGroup = { group?: string | null };

/**
 * The parts of a dish (dough, filling, crumble, sauce), read from each
 * ingredient's `group`. The list stays flat and in the source's order, so
 * scaling, translating, the shopping list and search treat a divided recipe
 * like any other; only drawing it splits it into sections.
 */

export interface IngredientSection<T> {
  /** The part's name; empty for ingredients that belong to no part. */
  group: string;
  /** Each ingredient with its index in the whole list (ticks and scaling go by index). */
  items: { ingredient: T; index: number }[];
}

export function groupOf(ingredient: WithGroup): string {
  return typeof ingredient.group === 'string' ? ingredient.group.trim() : '';
}

/** Whether any ingredient names a part: if none does, the list is drawn as before. */
export function hasGroups(ingredients: readonly WithGroup[]): boolean {
  return ingredients.some((i) => groupOf(i) !== '');
}

/**
 * Consecutive ingredients of the same part, in order. A part that comes back
 * later in the list (dough, filling, dough again) is a section of its own
 * rather than being pulled together, so nothing moves away from the step order
 * the source wrote it in.
 */
export function ingredientSections<T extends WithGroup>(ingredients: readonly T[]): IngredientSection<T>[] {
  const sections: IngredientSection<T>[] = [];
  ingredients.forEach((ingredient, index) => {
    const group = groupOf(ingredient);
    const last = sections[sections.length - 1];
    if (last && last.group === group) last.items.push({ ingredient, index });
    else sections.push({ group, items: [{ ingredient, index }] });
  });
  return sections;
}

/**
 * What a section's heading says: its part's name. In a recipe that has parts,
 * ingredients that belong to none are headed `other` ("Other ingredients"):
 * without a heading they read as more of the part above them (Dan Dan noodles
 * showed its tofu, noodles and herbs under "Soße"). A recipe without parts has
 * no headings at all.
 */
export function sectionHeading<T>(section: IngredientSection<T>, sections: readonly IngredientSection<T>[], other: string): string {
  if (section.group) return section.group;
  return sections.some((s) => s.group !== '') ? other : '';
}

/**
 * A translation stored before parts existed has none: it keeps the original's
 * part, untranslated, rather than losing the sections. A translation always
 * has the same number of ingredients (translationGuard.ts), in the same order.
 */
export function withGroupFrom<T extends WithGroup>(translated: T | undefined, original: WithGroup): string {
  const own = translated ? groupOf(translated) : '';
  return own || groupOf(original);
}
