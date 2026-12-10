/**
 * The picture a recipe is shown with: a photo of the dish, else a drawing of
 * it, else whatever picture it has, else none (the app draws the first letter).
 *
 * A cover the check found to be a cookbook page or a handwritten card
 * (`cover_shows_dish === false`) gives way to the drawing; it stays the
 * recipe's picture in the gallery. Until a drawing exists such a cover is
 * still shown: it is better than a letter. Read by the app and by the share
 * preview, so a link shows what the app shows.
 */
export interface PictureFields {
  image_url?: string | null;
  sketch_url?: string | null;
  cover_shows_dish?: boolean | null;
}

export interface RecipePicture {
  url: string;
  kind: 'photo' | 'sketch';
}

export function recipePicture(recipe: PictureFields | null | undefined): RecipePicture | null {
  if (!recipe) return null;
  const photo = recipe.image_url?.trim();
  const sketch = recipe.sketch_url?.trim();
  if (photo && recipe.cover_shows_dish !== false) return { url: photo, kind: 'photo' };
  if (sketch) return { url: sketch, kind: 'sketch' };
  if (photo) return { url: photo, kind: 'photo' };
  return null;
}
