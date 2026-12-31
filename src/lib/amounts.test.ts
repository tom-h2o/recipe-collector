import { describe, expect, it } from 'vitest';
import { carryAmount, localAmount, metricAmount, shownAmount, withAsWritten } from './amounts';

describe('localAmount: the number is the original\'s, the words the language shown', () => {
  it('uses the translation\'s words when its numbers are the original\'s', () => {
    expect(localAmount('2 tbsp', '2 EL', 1, 'de')).toBe('2 EL');
  });

  it('scales the translation\'s words with the original\'s factor', () => {
    expect(localAmount('2 tbsp', '2 EL', 2, 'de')).toBe('4 EL');
  });

  it('shows a thousand written with a point as the recipe writes it', () => {
    expect(localAmount('1.000 g', '1.000 g', 1, 'de')).toBe('1.000 g');
    expect(localAmount('1.500 ml', null, 2, 'de')).toBe('3.000 ml');
  });

  it('takes the original\'s number when the translation\'s differs, and translates the unit word', () => {
    // The original was edited to 150 g after the translation was stored.
    expect(localAmount('150 g', '200 g', 1, 'de')).toBe('150 g');
    expect(localAmount('1 tbsp', '2 EL', 1, 'de')).toBe('1 EL');
    expect(localAmount('3 cups', '2 Tassen', 1, 'de')).toBe('3 Tassen');
    expect(localAmount('1 cup', '2 Tassen', 1, 'de')).toBe('1 Tasse');
  });

  it('translates German, English and Polish unit words into each app language', () => {
    expect(localAmount('2 EL', 'x', 1, 'en')).toBe('2 tbsp');
    expect(localAmount('1 TL', 'x', 1, 'fr')).toBe('1 c. à c.');
    expect(localAmount('2 Prisen', 'x', 1, 'es')).toBe('2 pizcas');
    expect(localAmount('1 szklanka', 'x', 1, 'de')).toBe('1 Tasse');
    expect(localAmount('2 cloves', 'x', 1, 'de')).toBe('2 Zehen');
  });

  it('leaves a unit it does not know as written', () => {
    expect(localAmount('1 Messerspitze', '2 pinches', 1, 'en')).toBe('1 Messerspitze');
    expect(localAmount('ca. 200 g', '250 g', 1, 'en')).toBe('ca. 200 g');
  });

  it('shows the original, scaled, when there is no translation', () => {
    expect(localAmount('1/2 cup', null, 2, null)).toBe('1 cup');
    expect(localAmount('200 g', undefined, 1.5, 'de')).toBe('300 g');
  });

  it('keeps words without numbers from the translation', () => {
    expect(localAmount('to taste', 'nach Geschmack', 1, 'de')).toBe('nach Geschmack');
  });
});

describe('metricAmount: units nobody uses here, as grams or millilitres', () => {
  it('weighs a cup of a known dry ingredient', () => {
    expect(metricAmount('2 cups', 'all-purpose flour', 'en')).toBe('≈ 250 g');
    expect(metricAmount('1 cup', 'sugar', 'de')).toBe('≈ 200 g');
    expect(metricAmount('1 cup', 'powdered sugar', 'en')).toBe('≈ 120 g');
    expect(metricAmount('1/2 cup', 'brown sugar, packed', 'en')).toBe('≈ 110 g');
    expect(metricAmount('1 cup', 'butter', 'en')).toBe('≈ 225 g');
    expect(metricAmount('1 cup', 'Mehl', 'de')).toBe('≈ 125 g');
  });

  it('measures a liquid whose name contains a dry ingredient', () => {
    expect(metricAmount('1 cup', 'buttermilk', 'en')).toBe('≈ 240 ml');
    expect(metricAmount('1 cup', 'Buttermilch', 'de')).toBe('≈ 240 ml');
    expect(metricAmount('1 cup', 'coconut milk', 'en')).toBe('≈ 240 ml');
    expect(metricAmount('1/2 cup', 'olive oil', 'en')).toBe('≈ 120 ml');
    expect(metricAmount('1 cup', 'maple syrup', 'en')).toBe('≈ 240 ml');
    expect(metricAmount('1 cup', 'cream cheese', 'en')).toBe('≈ 230 g');
  });

  it('does not weigh something else for a dry ingredient in its name', () => {
    expect(metricAmount('2 cups', 'butternut squash, cubed', 'en')).toBe('≈ 480 ml');
    expect(metricAmount('2 Tassen', 'Butternusskürbis', 'de')).toBe('≈ 480 ml');
    expect(metricAmount('1 cup', 'butter beans', 'en')).toBe('≈ 240 ml');
    expect(metricAmount('2 cups', 'sugar snap peas', 'en')).toBe('≈ 480 ml');
    expect(metricAmount('1 cup', 'Zuckerschoten', 'de')).toBe('≈ 240 ml');
    expect(metricAmount('1 cup', 'flour tortillas', 'en')).toBe('≈ 240 ml');
    expect(metricAmount('1 cup', 'rice noodles', 'en')).toBe('≈ 240 ml');
    expect(metricAmount('1 cup', 'cauliflower rice', 'en')).toBe('≈ 240 ml');
    expect(metricAmount('1 cup', 'cheese tortellini', 'en')).toBe('≈ 240 ml');
    expect(metricAmount('1 cup', 'cottage cheese', 'en')).toBe('≈ 225 g');
  });

  it('still weighs the ingredient itself in other words', () => {
    expect(metricAmount('1 cup', 'unsalted butter, softened', 'en')).toBe('≈ 225 g');
    expect(metricAmount('1 cup', 'jasmine rice', 'en')).toBe('≈ 185 g');
    expect(metricAmount('1 cup', 'rice flour', 'en')).toBe('≈ 160 g');
    expect(metricAmount('1 cup', 'Kristallzucker', 'de')).toBe('≈ 200 g');
  });

  it('measures a cup of anything else in millilitres', () => {
    expect(metricAmount('1 cup', 'milk', 'en')).toBe('≈ 240 ml');
    expect(metricAmount('2-3 cups', 'water', 'en')).toBe('≈ 480–720 ml');
    expect(metricAmount('1 szklanka', 'mleko', 'de')).toBe('≈ 250 ml');
  });

  it('turns ounces and pounds into grams, fluid ounces into millilitres', () => {
    expect(metricAmount('8 oz', 'cream cheese', 'en')).toBe('≈ 225 g');
    expect(metricAmount('1 lb', 'ground beef', 'en')).toBe('≈ 450 g');
    expect(metricAmount('2 lbs', 'potatoes', 'de')).toBe('≈ 910 g');
    expect(metricAmount('3 lb', 'pork shoulder', 'de')).toBe('≈ 1,4 kg');
    expect(metricAmount('4 fl oz', 'cream', 'en')).toBe('≈ 120 ml');
  });

  it('writes the decimal comma for German, French, Spanish and Polish', () => {
    expect(metricAmount('5 cups', 'water', 'de')).toBe('≈ 1,2 l');
    expect(metricAmount('5 cups', 'water', 'en')).toBe('≈ 1.2 l');
  });

  it('leaves spoons, pinches, grams and unknown units alone', () => {
    expect(metricAmount('2 tbsp', 'sugar', 'en')).toBeNull();
    expect(metricAmount('1 TL', 'Salz', 'de')).toBeNull();
    expect(metricAmount('200 g', 'flour', 'en')).toBeNull();
    expect(metricAmount('1 Messerspitze', 'Muskat', 'de')).toBeNull();
    expect(metricAmount('', 'salt', 'en')).toBeNull();
  });

  it('does not convert what already carries a metric amount', () => {
    expect(metricAmount('1 cup (240 ml)', 'milk', 'en')).toBeNull();
  });
});

describe('a cup the AI weighed when the recipe was read', () => {
  const pepper = { original: '1 1/2 cups', translated: null, name: 'red pepper', to: 'en', system: 'metric' as const, cupGrams: 150 };

  it('is shown in grams and marked as an estimate', () => {
    expect(shownAmount({ ...pepper, scale: 1 })).toEqual({ amount: '≈ 225 g', asWritten: '1 ½ cups', estimated: true });
  });

  it('scales with the recipe, over both ends of a range', () => {
    expect(shownAmount({ ...pepper, scale: 2 })).toMatchObject({ amount: '≈ 450 g', estimated: true });
    expect(shownAmount({ ...pepper, original: '1-2 cups', scale: 1 })).toMatchObject({ amount: '≈ 150–300 g', estimated: true });
  });

  it('counts a Polish glass as 250 ml', () => {
    expect(shownAmount({ ...pepper, original: '1 szklanka', cupGrams: 96, scale: 1 })).toMatchObject({ amount: '≈ 100 g', estimated: true });
  });

  it('never overrules the list, neither its weights nor what it measures', () => {
    expect(shownAmount({ ...pepper, original: '1 cup', name: 'flour', cupGrams: 300, scale: 1 })).toEqual({ amount: '≈ 125 g', asWritten: '1 cup' });
    expect(shownAmount({ ...pepper, original: '1 cup', name: 'milk', cupGrams: 245, scale: 1 })).toEqual({ amount: '≈ 240 ml', asWritten: '1 cup' });
  });

  it('is not used for anything but cups', () => {
    expect(shownAmount({ ...pepper, original: '2 tbsp', scale: 1 })).toEqual({ amount: '2 tbsp' });
    expect(shownAmount({ ...pepper, original: '8 oz', scale: 1 })).toEqual({ amount: '≈ 225 g', asWritten: '8 oz' });
    expect(shownAmount({ ...pepper, original: '200 g', scale: 1 })).toEqual({ amount: '200 g' });
  });

  it('is not shown when the recipe\'s own units are', () => {
    expect(shownAmount({ ...pepper, system: 'original', scale: 1 })).toEqual({ amount: '1 ½ cups' });
  });

  it('without an estimate the cup is measured, as before', () => {
    expect(shownAmount({ ...pepper, cupGrams: null, scale: 1 })).toEqual({ amount: '≈ 360 ml', asWritten: '1 ½ cups' });
  });
});

describe('how an ingredient is prepared, which its details say', () => {
  it('changes what a cup of it weighs', () => {
    expect(metricAmount('1 cup', 'almonds', 'en')).toBe('≈ 145 g');
    expect(metricAmount('1 cup', 'almonds', 'en', 'ground')).toBe('≈ 95 g');
    expect(metricAmount('1 cup', 'Reis', 'de', 'gekocht')).toBe('≈ 160 g');
  });

  it('reaches the amount a recipe shows', () => {
    expect(shownAmount({ original: '1 cup', translated: null, name: 'almonds', details: 'ground', scale: 1, to: 'en', system: 'metric' }).amount).toBe('≈ 95 g');
  });
});

describe('shownAmount', () => {
  it('marks a converted amount and keeps what the recipe writes', () => {
    expect(shownAmount({ original: '2 cups', translated: '2 Tassen', name: 'flour', scale: 1, to: 'de', system: 'metric' }))
      .toEqual({ amount: '≈ 250 g', asWritten: '2 Tassen' });
  });

  it('converts the scaled amount', () => {
    expect(shownAmount({ original: '1 cup', translated: null, name: 'sugar', scale: 2, to: 'en', system: 'metric' }))
      .toEqual({ amount: '≈ 400 g', asWritten: '2 cups' });
  });

  it('shows the recipe\'s own units when asked to', () => {
    expect(shownAmount({ original: '2 cups', translated: '2 Tassen', name: 'flour', scale: 1, to: 'de', system: 'original' }))
      .toEqual({ amount: '2 Tassen' });
  });

  it('has nothing to mark when nothing was converted', () => {
    expect(shownAmount({ original: '2 tbsp', translated: '2 EL', name: 'Zucker', scale: 1, to: 'de', system: 'metric' }))
      .toEqual({ amount: '2 EL' });
  });
});

describe('withAsWritten: one line for paper, the chat copy and cook mode', () => {
  it('puts what the recipe writes in brackets after a converted amount', () => {
    expect(withAsWritten({ amount: '≈ 250 g', asWritten: '2 cups' })).toBe('≈ 250 g (2 cups)');
    expect(withAsWritten({ amount: '2 EL' })).toBe('2 EL');
  });

  it('says there too that a weight is the AI\'s estimate', () => {
    expect(withAsWritten({ amount: '≈ 150 g', asWritten: '1 cup', estimated: true })).toBe('≈ 150 g (1 cup, AI estimate)');
  });
});

describe('carryAmount: an amount edited in a translation, written into the original', () => {
  it('leaves the original alone when the amount was not changed', () => {
    expect(carryAmount('2 tbsp', '2 EL', '2 EL', 'en')).toBe('2 tbsp');
  });

  it('keeps the original\'s words when only the number changed', () => {
    expect(carryAmount('2 tbsp', '2 EL', '1 EL', 'en')).toBe('1 tbsp');
    expect(carryAmount('200 g', '200 g', '150 g', 'de')).toBe('150 g');
    expect(carryAmount('2 cups', '2 Tassen', '1 Tasse', 'en')).toBe('1 cup');
    expect(carryAmount('2 large', '2 große', '3', 'en')).toBe('3 large');
  });

  it('writes a changed unit in the original\'s language', () => {
    expect(carryAmount('2 tbsp', '2 EL', '1 TL', 'en')).toBe('1 tsp');
    expect(carryAmount('1 cup', '1 Tasse', '200 g', 'en')).toBe('200 g');
  });

  it('stores what was typed when it cannot be read', () => {
    expect(carryAmount('2 tbsp', '2 EL', 'eine Handvoll gehackt', 'en')).toBe('eine Handvoll gehackt');
  });
});
