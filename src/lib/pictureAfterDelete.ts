import type { Recipe, RecipeImage } from '@/types';

/**
 * The picture the app made that takes a deleted one's place: the newest
 * other one in the gallery (source `sketch`), or none. Making a new picture
 * keeps the old ones in the gallery, so deleting the new one goes back to
 * the one before it.
 */
export function drawingInPlaceOf(images: RecipeImage[], deleted: RecipeImage): RecipeImage | null {
  let newest: RecipeImage | null = null;
  for (const image of images) {
    if (image.source !== 'sketch' || image.id === deleted.id) continue;
    if (!newest || image.sort_order >= newest.sort_order) newest = image;
  }
  return newest;
}

/**
 * What to change on the recipe when a picture is deleted from its gallery,
 * or null for nothing. Only deleting the picture the recipe shows as its
 * drawing (`sketch_url`) changes anything: the previous picture becomes the
 * drawing, and the cover too if the deleted one was the cover, as making a
 * new picture did the other way round. With no previous picture the drawing
 * is forgotten and a cover stays for the person to choose, as for a photo.
 */
export function afterDeletingPicture(
  recipe: Pick<Recipe, 'sketch_url' | 'image_url'>,
  images: RecipeImage[],
  deleted: RecipeImage,
): Partial<Pick<Recipe, 'sketch_url' | 'image_url'>> | null {
  if (!recipe.sketch_url || deleted.url !== recipe.sketch_url) return null;
  const previous = drawingInPlaceOf(images, deleted);
  if (!previous) return { sketch_url: null };
  return recipe.image_url === deleted.url
    ? { sketch_url: previous.url, image_url: previous.url }
    : { sketch_url: previous.url };
}
