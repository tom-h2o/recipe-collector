import { describe, expect, it } from 'vitest';
import { CUP_WEIGHT_RULE, EXTRACT_TEMPLATE, INGREDIENT_GROUP_RULE } from './prompts';
import { pdfPrompt, photoPrompt, textPrompt } from './photoExtraction';
import { extractedRecipeSchema } from './schemas';
import { extractedRecipeResponseSchema, translationResponseSchema } from './responseSchemas';

/**
 * What a cup of an ingredient weighs, estimated once while the recipe is read
 * and kept with the ingredient (`cup_grams`), for whatever is not on the app's
 * own list (src/lib/cupWeights.ts).
 */

const read = (cup_grams: unknown) => extractedRecipeSchema.parse({
  title: 'Peperonata',
  original_language: 'en',
  ingredients: [{ amount: '1 cup', name: 'red pepper', details: 'diced', group: '', cup_grams }],
  instructions: 'Cook.',
}).ingredients[0];

describe('the AI\'s estimate of a cup\'s weight', () => {
  it('is kept with the ingredient, in whole grams', () => {
    expect(read(150).cup_grams).toBe(150);
    expect(read(149.6).cup_grams).toBe(150);
    expect(read('150').cup_grams).toBe(150);
  });

  it('is left out when there is none, so the row looks as it always did', () => {
    for (const none of [null, undefined, '', 0]) {
      expect(JSON.parse(JSON.stringify(read(none)))).toEqual({ amount: '1 cup', name: 'red pepper', details: 'diced', group: '' });
    }
  });

  it('is dropped, and the recipe kept, when no cup of food can weigh that', () => {
    for (const wrong of [-20, 1, 2400, 'about a handful', Number.NaN, {}]) {
      expect(read(wrong).cup_grams).toBeUndefined();
    }
  });

  it('is asked for in every way of reading a recipe, and only there', () => {
    const item = extractedRecipeResponseSchema.properties?.ingredients?.items;
    expect(item?.properties?.cup_grams).toMatchObject({ nullable: true });
    expect(item?.required).toContain('cup_grams');
    // Amounts belong to the recipe, not to a language: a translation has no weights of its own.
    expect(Object.keys(translationResponseSchema.properties?.ingredients?.items?.properties ?? {})).not.toContain('cup_grams');

    for (const prompt of [EXTRACT_TEMPLATE, photoPrompt('C', 1), pdfPrompt('C'), textPrompt('C', 'x')]) {
      expect(prompt).toContain(CUP_WEIGHT_RULE);
      expect(prompt).toContain('"cup_grams": null');
      expect(prompt).toContain(INGREDIENT_GROUP_RULE);
    }
  });

  it('is asked for as one cup, as prepared, without touching the amount', () => {
    expect(CUP_WEIGHT_RULE).toContain('ONE US cup (240 ml)');
    expect(CUP_WEIGHT_RULE).toMatch(/never convert/i);
    expect(CUP_WEIGHT_RULE).toMatch(/liquid/i);
  });
});
