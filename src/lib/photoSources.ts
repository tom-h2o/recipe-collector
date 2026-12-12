import { msg } from '@/i18n';
import type { RecipeImageSource } from '@/types';

/** Where a gallery picture came from, as the gallery and the photo viewer label it. */
export const SOURCE_LABEL: Record<RecipeImageSource, string> = {
  upload: msg('Uploaded'),
  website: msg('From website'),
  stock: msg('Stock photo'),
  sketch: msg('Created picture'),
};
