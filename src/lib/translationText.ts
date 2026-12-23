import { withGroupFrom } from '@/lib/ingredientGroups';
import type { TranslationText } from '@/hooks/useRecipeTranslations';
import type { RecipeTranslation } from '@/types';

/**
 * A stored translation as its editor starts: every field a string, and the
 * ingredients with the parts the recipe shows (a translation stored before
 * parts existed borrows the original's, and keeps them once saved).
 */
export function translationText(tr: RecipeTranslation, original: { group?: string }[]): TranslationText {
  const list = Array.isArray(tr.ingredients) ? tr.ingredients : [];
  return {
    title: typeof tr.title === 'string' ? tr.title : '',
    description: typeof tr.description === 'string' ? tr.description : null,
    instructions: typeof tr.instructions === 'string' ? tr.instructions : '',
    ingredients: list.map((ing, i) => {
      const group = withGroupFrom(ing, original[i] ?? {});
      return {
        amount: typeof ing?.amount === 'string' ? ing.amount : '',
        name: typeof ing?.name === 'string' ? ing.name : '',
        details: typeof ing?.details === 'string' ? ing.details : '',
        ...(group ? { group } : {}),
      };
    }),
  };
}
