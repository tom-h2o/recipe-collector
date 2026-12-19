/**
 * The computed fields on `recipes` that answer for the viewer (migration
 * 0093). They are not part of `*`, so a select names them; and until the
 * migration has run, a select that names them fails as a whole. Every read that
 * names them therefore asks again without them when the error names `painting`.
 */
export const PAINTING_FIELDS = 'painting, painting_over_photo, cover_photo';

/** Whole rows plus the viewer's painting. */
export const RECIPE_SELECT = `*, ${PAINTING_FIELDS}`;

/**
 * The reader's cooked history (migration 0097), computed fields like the
 * painting ones. Named only by the vault's reads (the list and the single
 * recipe the app opens), since only they show, filter or sort on it.
 */
export const COOKED_FIELDS = 'last_cooked, cooked_count';

/** The vault's rows: whole rows, the viewer's painting and their cooked history. */
export const VAULT_SELECT = `${RECIPE_SELECT}, ${COOKED_FIELDS}`;

/** Whether an error says the cooked fields are not there (yet). */
export function missingCookedFields(error: { message?: string } | null | undefined): boolean {
  return !!error && typeof error.message === 'string' && (error.message.includes('last_cooked') || error.message.includes('cooked_count'));
}

function withoutCookedFields(columns: string): string {
  return columns.replace(/\s*,\s*(last_cooked|cooked_count)\b/g, '').replace(/\b(last_cooked|cooked_count)\s*,\s*/g, '');
}

/** A plan entry with its recipe embedded, and the same without the painting fields. */
export const MEAL_PLAN_SELECT = `*, recipe:recipes(*, ${PAINTING_FIELDS})`;
export const MEAL_PLAN_SELECT_PLAIN = '*, recipe:recipes(*)';

/** Whether an error says the painting fields are not there (yet). */
export function missingPaintingFields(error: { message?: string } | null | undefined): boolean {
  return !!error && typeof error.message === 'string' && (error.message.includes('painting') || error.message.includes('cover_photo'));
}

/** A select string without the computed fields. */
export function withoutPaintingFields(columns: string): string {
  return columns
    .split(',')
    .map((c) => c.trim())
    .filter((c) => c !== 'painting' && c !== 'painting_over_photo' && c !== 'cover_photo')
    .join(', ');
}

/** A select string without `cover_photo` (migration 0095) alone, inside an embed too. */
export function withoutCoverPhoto(columns: string): string {
  return columns.replace(/\s*,\s*cover_photo\b/g, '').replace(/\bcover_photo\s*,\s*/g, '');
}

/**
 * Runs `ask` with `columns`, and once more without the painting fields when the
 * answer is an error naming them. `ask` returns what a Supabase query returns.
 *
 * The build is live before the migration job has run, and in those minutes
 * only 0095's `cover_photo` may be missing: then the read is asked again
 * without it alone, so a painting from a scene is still shown; only if that
 * fails on a painting field too are all three left out.
 */
export async function readWithPainting<R extends { error: { message?: string } | null }>(
  /**
   * Builds and runs the read with `columns`. `withCooked` says whether they
   * name the cooked fields: a filter or sort on them must be left out when not.
   */
  ask: (columns: string, withCooked: boolean) => PromiseLike<R>,
  columns: string,
  /** The select to retry with, where `withoutPaintingFields` cannot make it (an embed). */
  plain?: string,
): Promise<R> {
  const cooked = columns.includes('last_cooked');
  const asked = await ask(columns, cooked);
  // Migration 0097 missing: ask again without the cooked fields alone, then on
  // as before. A database without the painting fields lacks them too (0097 is
  // later), so that error drops them first as well.
  if (cooked && (missingCookedFields(asked.error) || missingPaintingFields(asked.error))) {
    return readWithPaintingOnly(ask, withoutCookedFields(columns), plain);
  }
  return readWithPaintingOnly(ask, columns, plain, asked);
}

async function readWithPaintingOnly<R extends { error: { message?: string } | null }>(
  ask: (columns: string, withCooked: boolean) => PromiseLike<R>,
  columns: string,
  plain?: string,
  answered?: R,
): Promise<R> {
  const ask1 = (c: string) => ask(c, c.includes('last_cooked'));
  const first = answered ?? await ask1(columns);
  if (!missingPaintingFields(first.error)) return first;
  const lighter = withoutCoverPhoto(columns);
  if (first.error?.message?.includes('cover_photo') && lighter !== columns) {
    const second = await ask1(lighter);
    if (!missingPaintingFields(second.error)) return second;
  }
  return ask1(plain ?? withoutPaintingFields(columns));
}
