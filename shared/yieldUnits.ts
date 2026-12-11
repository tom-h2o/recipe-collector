/**
 * What a recipe's number (`servings`) counts (migration 0088).
 *
 * A fixed list rather than free text, so the app can say it in the reader's
 * language: a Polish banana bread reads "1 Brot" in the German app. The
 * values are stored in `recipes.yield_unit` and held by a CHECK there; add,
 * never rename. Null, or anything unknown, is read as servings.
 */
export const YIELD_UNITS = ['servings', 'pieces', 'loaf', 'cake', 'tray', 'jar'] as const;

export type YieldUnit = (typeof YIELD_UNITS)[number];

export function isYieldUnit(value: unknown): value is YieldUnit {
  return typeof value === 'string' && (YIELD_UNITS as readonly string[]).includes(value);
}

/** The unit to show for a stored value: servings unless it names another. */
export function yieldUnitOf(value: unknown): YieldUnit {
  return isYieldUnit(value) ? value : 'servings';
}

const ENGLISH: Record<YieldUnit, [string, string]> = {
  servings: ['serving', 'servings'],
  pieces: ['piece', 'pieces'],
  loaf: ['loaf', 'loaves'],
  cake: ['cake', 'cakes'],
  tray: ['tray', 'trays'],
  jar: ['jar', 'jars'],
};

/** "4 servings", "50 pieces": for prompts and the link preview, which are English. */
export function yieldInEnglish(count: number, unit: unknown): string {
  const [one, other] = ENGLISH[yieldUnitOf(unit)];
  return `${count} ${count === 1 ? one : other}`;
}

/** The word alone, for "per …" in a prompt. */
export function yieldUnitInEnglish(unit: unknown): string {
  return ENGLISH[yieldUnitOf(unit)][0];
}

/**
 * How the AI is asked for the unit, in every prompt that reads a recipe. The
 * choice is the AI's; the person can change it in the editor.
 */
export const YIELD_UNIT_RULE = `- "yield_unit" says what "servings" counts, one of:
  "servings" — portions or people ("serves 4", "für 4 Personen"). The default.
  "pieces" — single items: cookies, biscuits, rolls, buns, muffins, pancakes, fritters, dumplings ("makes about 50", "ergibt 12 Stück").
  "loaf" — a whole bread, or anything baked in a loaf tin (banana bread, "Kastenform").
  "cake" — a whole cake, tart, pie or quiche in a round or square tin.
  "tray" — a baking tray or sheet ("ein Blech", sheet cake, tray bake).
  "jar" — jars or bottles (jam, chutney, pesto, a sauce made to keep).
  Take the number from what the recipe says it makes: "makes about 50 cookies" is servings 50 with "pieces"; "one loaf tin" is servings 1 with "loaf"; "for 4 people" is servings 4 with "servings". When a recipe for something baked whole names no number, give 1 (one loaf, one cake, one tray). For pieces it does not count, estimate how many its amounts make at an ordinary size, since "per piece" needs a number. Never invent a number of portions for something that is not served in portions.`;
