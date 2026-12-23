import { describe, it, expect } from 'vitest';
import { translationText } from './translationText';
import type { RecipeTranslation } from '@/types';

const base: RecipeTranslation = {
  recipe_id: 'r1',
  language_code: 'de',
  title: 'Kein Butter, kein Huhn',
  description: null,
  instructions: 'Braten.',
  ingredients: [{ amount: '200 g', name: 'Tofu', details: '' }],
};

describe('translationText', () => {
  it('starts the editor with the stored text', () => {
    expect(translationText(base, [{}])).toEqual({
      title: 'Kein Butter, kein Huhn',
      description: null,
      instructions: 'Braten.',
      ingredients: [{ amount: '200 g', name: 'Tofu', details: '' }],
    });
  });

  it('gives a translation stored before parts existed the parts the recipe shows', () => {
    const out = translationText(base, [{ group: 'Teig' }]);
    expect(out.ingredients[0].group).toBe('Teig');
  });

  it('keeps a part the translation has of its own', () => {
    const tr = { ...base, ingredients: [{ amount: '1', name: 'Ei', details: '', group: 'Füllung' }] };
    expect(translationText(tr, [{ group: 'Filling' }]).ingredients[0].group).toBe('Füllung');
  });

  it('turns whatever the jsonb holds into strings', () => {
    const tr = { ...base, title: null, ingredients: [{ name: 'Salz' }, null] } as unknown as RecipeTranslation;
    const out = translationText(tr, []);
    expect(out.title).toBe('');
    expect(out.ingredients).toEqual([
      { amount: '', name: 'Salz', details: '' },
      { amount: '', name: '', details: '' },
    ]);
  });
});
