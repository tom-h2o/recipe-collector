import { recipePicture, type PictureFields } from '../../shared/recipePicture';
import type { RecipeCollection } from '@/types';

/** How many pictures a collection's cover shows, like an album. */
export const COVER_PICTURES = 4;

/**
 * The recipes of every collection as the database answered for them: each
 * recipe the person can read, with its picture or null. A recipe missing from
 * it was deleted or belongs to an account no longer connected; its membership
 * row stays behind (`recipe_collections.recipe_id` has no foreign key), so it
 * must not be counted. null as a whole: not known, because the query failed or
 * has not answered; then every membership counts.
 */
export type KnownRecipes = ReadonlyMap<string, string | null> | null;

export interface CollectionSummary {
  /** The recipes in it that can be opened. */
  count: number;
  /** Up to four pictures for the cover, the recipes added last first. */
  pictures: string[];
}

export const EMPTY_SUMMARY: CollectionSummary = { count: 0, pictures: [] };

/**
 * Count and cover of every collection. `memberships` come newest first, so a
 * recipe just added shows on the cover. A recipe loaded in the list wins over
 * the database's answer: it is newer (an edited cover, a recipe added since).
 */
export function collectionSummaries(
  memberships: readonly RecipeCollection[],
  known: KnownRecipes,
  loaded: readonly (PictureFields & { id: string })[],
): Map<string, CollectionSummary> {
  const loadedPictures = new Map(loaded.map((r) => [r.id, recipePicture(r)?.url ?? null]));
  const out = new Map<string, CollectionSummary>();
  for (const { collection_id, recipe_id } of memberships) {
    const inList = loadedPictures.has(recipe_id);
    if (known && !known.has(recipe_id) && !inList) continue;
    const summary = out.get(collection_id) ?? { count: 0, pictures: [] };
    summary.count += 1;
    const url = inList ? loadedPictures.get(recipe_id) : known?.get(recipe_id);
    if (url && summary.pictures.length < COVER_PICTURES && !summary.pictures.includes(url)) {
      summary.pictures.push(url);
    }
    out.set(collection_id, summary);
  }
  return out;
}
