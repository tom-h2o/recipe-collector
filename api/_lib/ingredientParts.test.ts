import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { EXTRACT_TEMPLATE, INGREDIENT_GROUP_RULE, TRANSLATE_TEMPLATE } from './prompts';
import { photoPrompt } from './photoExtraction';
import { extractedRecipeSchema, translationResultSchema, MAX_INGREDIENT_GROUP } from './schemas';
import { extractedRecipeResponseSchema, translationResponseSchema } from './responseSchemas';
import { buildUrlExtractionPrompt } from './pageExtraction';
import { buildAskPrompt } from './askRecipe';

/**
 * The parts of a dish (dough, filling, sauce). Until 2026-12-07 the model had
 * nowhere to put them and wrote "für den Teig" into each ingredient's details,
 * so butter for the dough and butter for the filling were two lines that only
 * the small print told apart.
 */

const recipe = (ingredients: unknown[]) => ({
  title: 'Franzbrötchen-Plätzchen',
  original_language: 'de',
  ingredients,
  instructions: 'Teig kneten.',
});

describe('reading a recipe in parts', () => {
  it('keeps each ingredient\'s part, tidied: a heading\'s colon and spaces go', () => {
    const parsed = extractedRecipeSchema.parse(recipe([
      { amount: '250 g', name: 'Mehl', details: '', group: ' Teig: ' },
      { amount: '75 g', name: 'Butter', details: 'weich', group: 'Füllung' },
    ]));
    expect(parsed.ingredients.map((i) => i.group)).toEqual(['Teig', 'Füllung']);
  });

  it('reads an answer without parts, or with a null part, as no parts', () => {
    const parsed = extractedRecipeSchema.parse(recipe([
      { amount: '250 g', name: 'Mehl', details: '' },
      { amount: '1', name: 'Ei', details: '', group: null },
    ]));
    expect(parsed.ingredients.map((i) => i.group)).toEqual(['', '']);
  });

  it('cuts an overlong part rather than refusing the recipe', () => {
    const parsed = extractedRecipeSchema.parse(recipe([{ amount: '', name: 'Mehl', details: '', group: 'x'.repeat(200) }]));
    expect(parsed.ingredients[0].group).toHaveLength(MAX_INGREDIENT_GROUP);
  });

  it('asks every model answer for the part, for reading and for translating', () => {
    for (const schema of [extractedRecipeResponseSchema, translationResponseSchema]) {
      const item = schema.properties?.ingredients?.items;
      expect(Object.keys(item?.properties ?? {})).toContain('group');
      expect(item?.required).toContain('group');
    }
  });

  it('keeps the part through a translation, and an older answer without one has none', () => {
    const base = { title: 'Cookies', description: '', instructions: ['Knead.'] };
    const translated = translationResultSchema.parse({ ...base, ingredients: [{ amount: '250 g', name: 'flour', details: '', group: 'Dough' }] });
    expect(translated.ingredients[0].group).toBe('Dough');
    const older = translationResultSchema.parse({ ...base, ingredients: [{ amount: '250 g', name: 'flour', details: '' }] });
    expect(older.ingredients[0].group).toBe('');
  });
});

describe('every way of reading a recipe is told about parts', () => {
  it('the page prompt, and the photo prompt for one picture or several', () => {
    for (const prompt of [EXTRACT_TEMPLATE, photoPrompt('C', 1), photoPrompt('C', 3)]) {
      expect(prompt).toContain(INGREDIENT_GROUP_RULE);
      expect(prompt).toContain('"group": ""');
    }
  });

  it('the PDF and pasted-text prompts', () => {
    const src = fs.readFileSync(path.resolve(process.cwd(), 'api/extract.ts'), 'utf8');
    expect(src.match(/\$\{INGREDIENT_GROUP_RULE\}/g)).toHaveLength(2);
  });

  it('never invents parts, and keeps them out of details', () => {
    expect(INGREDIENT_GROUP_RULE).toMatch(/Never invent parts/);
    expect(INGREDIENT_GROUP_RULE).toMatch(/under no heading also gets an empty "group"/);
    expect(INGREDIENT_GROUP_RULE).toMatch(/Do not repeat the part in "details"/);
  });

  it('knows the ways a caption writes a heading, "Außerdem" and "Zum Servieren", and a part named beside the ingredient', () => {
    // From Dan Dan noodles: only the sauce had a part, and the tofu, noodles and
    // herbs under "Außerdem" were left without one.
    expect(INGREDIENT_GROUP_RULE).toMatch(/line ending in a colon/);
    expect(INGREDIENT_GROUP_RULE).toMatch(/emoji/);
    expect(INGREDIENT_GROUP_RULE).toMatch(/one line \("Soße: 2 EL Tahini/);
    expect(INGREDIENT_GROUP_RULE).toMatch(/"Außerdem", "Zum Servieren".*are parts too/);
    expect(INGREDIENT_GROUP_RULE).toMatch(/\(für die Soße\)/);
    expect(INGREDIENT_GROUP_RULE).toMatch(/never "Sauce" in one place and "Soße" in another/);
  });

  it('a page with schema.org data takes the parts from the visible headings', () => {
    const structured = {
      title: 'Plätzchen', description: '', original_language: 'de', servings: null, prep_time_mins: null, cook_time_mins: null,
      ingredients: [{ amount: '250 g', name: 'Mehl', details: '' }], instructions: 'Kneten.', image_url: '', source_name: '',
    };
    const prompt = buildUrlExtractionPrompt(EXTRACT_TEMPLATE, 'Plätzchen', '', '', 'Für den Teig 250 g Mehl', structured);
    expect(prompt).toMatch(/take each ingredient's "group" from the headings/);
  });

  it('a translation translates the part, the same way each time', () => {
    expect(TRANSLATE_TEMPLATE).toMatch(/"group".*Translate it the same way every time/);
  });

  it('a question about the recipe sees which part an ingredient is in', () => {
    const prompt = buildAskPrompt({
      recipe: { title: 'Plätzchen', description: '', instructions: 'Kneten.', servings: 4, original_servings: 4, ingredients: [
        { amount: '80 g', name: 'Butter', details: '', group: 'Teig' },
        { amount: '75 g', name: 'Butter', details: '', group: 'Füllung' },
        { amount: '1', name: 'Ei', details: '' },
      ] },
      question: 'Wie viel Butter kommt in die Füllung?', history: [], language: 'de',
    });
    expect(prompt).toContain('- 80 g Butter (part: Teig)');
    expect(prompt).toContain('- 75 g Butter (part: Füllung)');
    expect(prompt).toContain('- 1 Ei\n');
  });
});
