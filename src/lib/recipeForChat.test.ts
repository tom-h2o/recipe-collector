import { afterEach, describe, expect, it } from 'vitest';
import { resetLanguageForTests, setLanguagePreference } from '@/i18n';
import { recipeForChat, type ChatRecipe } from './recipeForChat';

/** The recipe as text for an AI chat: what is on screen, readable aloud. */
afterEach(() => {
  setLanguagePreference('system');
  resetLanguageForTests();
});

const pizza: ChatRecipe = {
  title: 'Classic Margherita Pizza',
  description: 'Simple and authentic Neapolitan pizza.',
  servings: 3,
  yieldUnit: null,
  prepMins: 20,
  cookMins: 12,
  tags: ['Baking', 'Vegetarian'],
  ingredients: [
    { amount: '450g', name: 'flour', details: 'type 00' },
    { amount: '300g', name: 'mozzarella', details: 'torn' },
  ],
  instructions: 'Prepare dough.\nAdd toppings.\nBake at 200 °C for 12 minutes.',
  notes: 'Use the pizza stone.',
  sourceName: null,
  sourceUrl: null,
};

const lines = (text: string) => text.split('\n');

describe('recipeForChat', () => {
  it('starts with the note to the assistant', () => {
    const text = recipeForChat(pizza);
    expect(text.startsWith("I'm cooking this recipe right now")).toBe(true);
    expect(lines(text)[0]).toContain('without tables');
  });

  it('carries the recipe as given', () => {
    const text = recipeForChat(pizza);
    expect(text).toContain('Classic Margherita Pizza');
    expect(text).toContain('Simple and authentic Neapolitan pizza.');
    expect(text).toContain('Serves 3');
    expect(text).toContain('Prep 20 min');
    expect(text).toContain('Bake 12 min');
    expect(lines(text)).toContain('- 450g flour, type 00');
    expect(lines(text)).toContain('1. Prepare dough.');
    expect(lines(text)).toContain('3. Bake at 200 °C for 12 minutes.');
    expect(lines(text)).toContain('Use the pizza stone.');
    // Title, ingredients, steps and notes in that order.
    const at = (s: string) => text.indexOf(s);
    expect(at('Classic Margherita')).toBeLessThan(at('Ingredients'));
    expect(at('Ingredients')).toBeLessThan(at('Instructions'));
    expect(at('Instructions')).toBeLessThan(at('Notes'));
  });

  it('says what a baked whole makes, not servings', () => {
    const text = recipeForChat({ ...pizza, servings: 1, yieldUnit: 'loaf' });
    expect(text).toContain('Makes 1 loaf');
    expect(text).not.toContain('Serves');
  });

  it('groups ingredients by part', () => {
    const text = recipeForChat({
      ...pizza,
      ingredients: [
        { amount: '300g', name: 'flour', details: '', group: 'Dough' },
        { amount: '1 can', name: 'tomatoes', details: '', group: 'Sauce' },
        { amount: '', name: 'basil', details: '' },
      ],
    });
    const l = lines(text);
    const dough = l.indexOf('Dough');
    const sauce = l.indexOf('Sauce');
    const other = l.indexOf('Other ingredients');
    expect(dough).toBeGreaterThan(-1);
    expect(sauce).toBeGreaterThan(dough);
    expect(other).toBeGreaterThan(sauce);
    expect(l[dough + 1]).toBe('- 300g flour');
    expect(l[other + 1]).toBe('- basil');
  });

  it('numbers steps once', () => {
    const text = recipeForChat({ ...pizza, instructions: 'Step 1: Knead.\r\n\r\n  Step 2: Rest.  \n' });
    expect(lines(text)).toContain('1. Knead.');
    expect(lines(text)).toContain('2. Rest.');
    expect(text).not.toContain('Step');
    expect(text).not.toContain('\r');
    expect(text).not.toContain('3.');
  });

  it('leaves out what is missing', () => {
    const text = recipeForChat({
      title: 'Salted water',
      servings: null,
      ingredients: [{ amount: '', name: 'salt', details: '' }],
      instructions: 'Boil.',
      notes: '   ',
    });
    expect(text).not.toContain('Serves');
    expect(text).not.toContain('Prep');
    expect(lines(text)).toContain('- salt');
    expect(text).not.toContain('Notes');
    expect(text).not.toContain('Source');
    expect(text).not.toContain('undefined');
    expect(text).not.toContain('null');
    // Never more than one blank line in a row.
    expect(text).not.toMatch(/\n\n\n/);
    expect(text.endsWith('\n')).toBe(false);
  });

  it('skips an ingredient row with nothing in it', () => {
    const text = recipeForChat({
      ...pizza,
      ingredients: [
        { amount: '', name: '', details: '' },
        { amount: '1', name: 'egg', details: '' },
      ],
    });
    expect(lines(text)).not.toContain('- ');
    expect(lines(text)).not.toContain('-');
    expect(lines(text)).toContain('- 1 egg');
  });

  it('has no Markdown', () => {
    const text = recipeForChat(pizza);
    expect(text).not.toContain('|');
    expect(text).not.toContain('#');
    expect(text).not.toContain('**');
  });

  it('writes the source, with the address when it has a name', () => {
    expect(recipeForChat({ ...pizza, sourceName: 'Chefkoch', sourceUrl: 'https://www.chefkoch.de/x' }))
      .toContain('Source: Chefkoch — https://www.chefkoch.de/x');
    expect(recipeForChat({ ...pizza, sourceUrl: 'https://www.chefkoch.de/x' }))
      .toContain('Source: https://www.chefkoch.de/x');
  });

  it('speaks German', () => {
    setLanguagePreference('de');
    const text = recipeForChat(pizza);
    expect(text.startsWith('Ich koche gerade')).toBe(true);
    expect(lines(text)).toContain('Zutaten');
    expect(lines(text)).toContain('Zubereitung');
    expect(text).toContain('Backzeit 12 Min.');
  });
});
