import type { PictureView, Recipe } from '@/types';
import { recipePicture } from '../../shared/recipePicture';

/**
 * What "Use as cover" writes (migration 0095). The owner's choice is the
 * recipe's cover; a reader's is a row of their own that either follows the
 * owner (null), or keeps what they chose when the owner changes the cover.
 */
export type CoverTarget = { kind: 'photo'; url: string } | { kind: 'painting' };

export interface CoverContext {
  isOwner: boolean;
  /** The owner's cover photo (`recipes.image_url`). */
  ownerCover: string | null;
  /** What the owner's own view shows. */
  ownerShows: 'photo' | 'painting' | null;
}

export interface CoverPatch {
  painting_over_photo: boolean | null;
  photo_url: string | null;
  /** Only for the owner: the new `recipes.image_url`, which the caller writes. */
  recipeCover?: string;
}

export function coverChoice(target: CoverTarget, context: CoverContext): CoverPatch {
  if (target.kind === 'painting') return { painting_over_photo: true, photo_url: null };
  if (context.isOwner) return { painting_over_photo: false, photo_url: null, recipeCover: target.url };
  if (target.url === context.ownerCover) {
    // The owner's own photo: follow the owner while they show it, else keep it.
    return context.ownerShows === 'photo'
      ? { painting_over_photo: null, photo_url: null }
      : { painting_over_photo: false, photo_url: null };
  }
  return { painting_over_photo: false, photo_url: target.url };
}

/** What the owner's own view of the recipe shows, as `recipePicture()` decides it. */
export function ownerShowsOf(
  recipe: Pick<Recipe, 'image_url' | 'cover_shows_dish'>,
  view: PictureView | null,
): 'photo' | 'painting' | null {
  const shown = recipePicture({
    image_url: recipe.image_url,
    cover_shows_dish: recipe.cover_shows_dish,
    painting: view?.url ?? null,
    painting_over_photo: view?.owner_painting_over_photo ?? null,
  });
  return shown ? (shown.kind === 'sketch' ? 'painting' : 'photo') : null;
}
