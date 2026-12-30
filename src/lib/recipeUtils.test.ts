import { describe, it, expect } from 'vitest';
import { parseIngredients, scaleAmount } from './recipeUtils';

describe('parseIngredients', () => {
  it('returns empty array for empty input', () => {
    expect(parseIngredients([])).toEqual([]);
  });

  it('passes through already-parsed Ingredient objects', () => {
    const ingredients = [{ amount: '200g', name: 'pasta', details: '' }];
    expect(parseIngredients(ingredients)).toEqual(ingredients);
  });

  it('parses a plain string ingredient', () => {
    const result = parseIngredients(['salt']);
    expect(result[0].name).toBe('salt');
    expect(result[0].amount).toBe('');
  });

  it('parses amount + name', () => {
    const result = parseIngredients(['2 cups flour']);
    expect(result[0].amount).toBe('2 cups');
    expect(result[0].name).toBe('flour');
  });

  it('parses amount with details after comma', () => {
    const result = parseIngredients(['2 eggs, beaten']);
    expect(result[0].amount).toBe('2');
    expect(result[0].name).toBe('eggs');
    expect(result[0].details).toBe('beaten');
  });

  it('handles unicode fractions', () => {
    const result = parseIngredients(['½ cup sugar']);
    expect(result[0].amount).toContain('1/2');
  });

  it('parses multiple ingredients', () => {
    const result = parseIngredients(['1 tbsp olive oil', '3 cloves garlic, minced']);
    expect(result).toHaveLength(2);
    expect(result[0].name).toBe('olive oil');
    expect(result[1].name).toBe('garlic');
    expect(result[1].details).toBe('minced');
  });
});

describe('scaleAmount', () => {
  it('scales an integer amount', () => {
    expect(scaleAmount('2', 3)).toBe('6');
  });

  it('scales a decimal amount', () => {
    expect(scaleAmount('1.5', 2)).toBe('3');
  });

  it('scales amount in a string with unit', () => {
    expect(scaleAmount('200g', 2)).toBe('400g');
  });

  it('trims trailing zeros from decimals', () => {
    expect(scaleAmount('1', 0.5)).toBe('0.5');
  });

  it('returns integer when result is whole', () => {
    expect(scaleAmount('0.5', 4)).toBe('2');
  });

  // The cases below are written the way production recipes write them
  // (2026-12-12): 75 of 738 amounts are fractions or use a decimal comma.
  it('scales a slash fraction as one quantity and keeps it a fraction', () => {
    expect(scaleAmount('1/2 TL', 2)).toBe('1 TL');
    expect(scaleAmount('1/2 TL', 0.5)).toBe('¼ TL');
    expect(scaleAmount('3/4 cup', 2)).toBe('1 ½ cup');
    expect(scaleAmount('je 1/2 TL', 3)).toBe('je 1 ½ TL');
  });

  it('scales unicode fractions and mixed numbers', () => {
    expect(scaleAmount('½ TL', 2)).toBe('1 TL');
    expect(scaleAmount('½TL', 3)).toBe('1 ½TL');
    expect(scaleAmount('1 ½ cups', 2)).toBe('3 cups');
    expect(scaleAmount('1½ tbsp', 0.5)).toBe('¾ tbsp');
    expect(scaleAmount('1 1/2 EL', 0.5)).toBe('¾ EL');
    expect(scaleAmount('1¾ szklanki (220g)', 2)).toBe('3 ½ szklanki (440g)');
    expect(scaleAmount('3/4 Bund', 0.5)).toBe('⅜ Bund');
  });

  it('keeps a decimal comma', () => {
    expect(scaleAmount('1,5 kg', 2)).toBe('3 kg');
    expect(scaleAmount('1,5 kg', 0.5)).toBe('0,75 kg');
    expect(scaleAmount('2,5EL', 3)).toBe('7,5EL');
  });

  it('scales both ends of a range', () => {
    expect(scaleAmount('2-3 Zehen', 2)).toBe('4-6 Zehen');
    expect(scaleAmount('1–2 EL', 1.5)).toBe('1.5–3 EL');
    expect(scaleAmount('380–420 ml', 0.5)).toBe('190–210 ml');
  });

  it('writes a fraction that is not a common one as a decimal', () => {
    expect(scaleAmount('1/3 cup', 0.6)).toBe('0.2 cup');
  });

  it('leaves an amount without a number, or with a zero below the line, alone', () => {
    expect(scaleAmount('eine Prise', 2)).toBe('eine Prise');
    expect(scaleAmount('1/0', 2)).toBe('1/0');
  });

  it('writes common fractions when asked', () => {
    expect(scaleAmount('1', 0.5, 'fractions')).toBe('½');
    expect(scaleAmount('2 Eier', 0.5, 'fractions')).toBe('1 Eier');
    expect(scaleAmount('300g', 0.5, 'fractions')).toBe('150g');
    expect(scaleAmount('1', 0.4, 'fractions')).toBe('0.4');
    expect(scaleAmount('1,5 kg', 0.5, 'fractions')).toBe('¾ kg');
  });

  // A German recipe writes 1000 g as "1.000 g": read as a decimal it was
  // shown as "1 g", a thousandth of what the recipe asks for.
  it('reads a grouped thousand before grams and millilitres as one', () => {
    expect(scaleAmount('1.000 g', 1)).toBe('1.000 g');
    expect(scaleAmount('1.000 g', 2)).toBe('2.000 g');
    expect(scaleAmount('1.500 ml', 0.5)).toBe('750 ml');
    expect(scaleAmount('1,000 g', 2)).toBe('2,000 g');
    expect(scaleAmount('1 000 g', 2)).toBe('2 000 g');
    expect(scaleAmount('1.250g', 0.5)).toBe('625g');
    expect(scaleAmount('1.250 g', 0.25)).toBe('312,5 g');
    expect(scaleAmount('12.500 ml', 2)).toBe('25.000 ml');
    expect(scaleAmount('1.000–1.500 g', 2)).toBe('2.000–3.000 g');
  });

  it('keeps three decimals a decimal where a thousand makes no sense', () => {
    expect(scaleAmount('1.250 kg', 2)).toBe('2.5 kg');
    expect(scaleAmount('1,125 l', 2)).toBe('2,25 l');
    expect(scaleAmount('0.125 ml', 2)).toBe('0.25 ml');
  });

  it('returns a number as it was written when nothing is scaled', () => {
    expect(scaleAmount('1.50 kg', 1)).toBe('1.50 kg');
    expect(scaleAmount('1 000 g', 1)).toBe('1 000 g');
    expect(scaleAmount('1/2 TL', 1)).toBe('½ TL');
  });
});
