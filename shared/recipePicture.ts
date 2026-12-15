/**
 * The picture a recipe is shown with: the viewer's painting or a photo of the
 * dish, else whatever picture it has, else none (the app draws the first
 * letter). The one place this is decided; read by the app, the server and the
 * share preview, so a link shows what the app shows.
 *
 * `painting` and `painting_over_photo` are the two computed fields the database
 * answers for the viewer (`picture_view`, migration 0093). A row without the
 * `painting` key (an older read, a realtime row) falls back to `sketch_url`.
 *
 * - `painting_over_photo === true` with a painting: the painting.
 * - `painting_over_photo === false` with a photo: the photo, whatever the cover
 *   check said; it is an explicit choice.
 * - Otherwise a photo that shows the dish (or was not looked at), else the
 *   painting, else the photo anyway (a handwritten card is better than a
 *   letter), else none.
 */
export interface PictureFields {
  image_url?: string | null;
  sketch_url?: string | null;
  cover_shows_dish?: boolean | null;
  /** The painting this viewer sees; null is none (the stale `sketch_url` is not used then). */
  painting?: string | null;
  /** This viewer's choice, else the owner's; null is no choice. */
  painting_over_photo?: boolean | null;
  /** This viewer's own cover photo (migration 0095); else the owner's `image_url`. */
  cover_photo?: string | null;
}

export interface RecipePicture {
  url: string;
  kind: 'photo' | 'sketch';
}

export function recipePicture(recipe: PictureFields | null | undefined): RecipePicture | null {
  if (!recipe) return null;
  const photo = recipe.cover_photo?.trim() || recipe.image_url?.trim();
  const painting = (recipe.painting !== undefined ? recipe.painting : recipe.sketch_url)?.trim();
  const choice = recipe.painting_over_photo;
  if (choice === true && painting) return { url: painting, kind: 'sketch' };
  if (choice === false && photo) return { url: photo, kind: 'photo' };
  if (photo && recipe.cover_shows_dish !== false) return { url: photo, kind: 'photo' };
  if (painting) return { url: painting, kind: 'sketch' };
  if (photo) return { url: photo, kind: 'photo' };
  return null;
}
