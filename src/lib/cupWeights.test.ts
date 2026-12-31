import { describe, expect, it } from 'vitest';
import { cupWeight, keepCupEstimates } from './cupWeights';

/**
 * The list against the USDA's own cup weights (FoodData Central, SR Legacy,
 * April 2018, food_portion.csv). A number changed in the list without a
 * source fails here.
 */
describe('cupWeight: what a US cup of an ingredient weighs, from the list', () => {
  const USDA: [string, number][] = [
    ['all-purpose flour', 125], ['Weizenmehl', 125], ['farine', 125],
    ['rice flour', 158], ['Reismehl', 158],
    ['rye flour', 102], ['Roggenmehl', 102],
    ['oat flour', 104],
    ['yellow cornmeal', 157], ['Polenta', 157],
    ['semolina', 167], ['Hartweizengrieß', 167],
    ['cornstarch', 128], ['Speisestärke', 128],
    ['granulated sugar', 200], ['Kristallzucker', 200],
    ['light brown sugar', 220], ['brauner Zucker', 220],
    ['powdered sugar', 120], ['Puderzucker', 120],
    ['unsalted butter, softened', 227], ['weiche Butter', 227],
    ['peanut butter', 258], ['Erdnussbutter', 258],
    ['almond butter', 250], ['Mandelmus', 250],
    ['rolled oats', 81], ['Haferflocken', 81], ['steel-cut oats', 156],
    ['jasmine rice', 185], ['Basmatireis', 185], ['arborio rice', 200], ['Milchreis', 200], ['Risottoreis', 200],
    ['wild rice', 160], ['cooked rice', 158], ['gekochter Reis', 158],
    ['cocoa powder', 86], ['Kakaopulver', 86],
    ['dry breadcrumbs', 108], ['Semmelbrösel', 108],
    ['semisweet chocolate chips', 170], ['milk chocolate chips', 170], ['Schokotropfen', 170],
    ['shredded cheddar cheese', 113], ['geriebener Käse', 113],
    ['grated parmesan', 100], ['Parmesan', 100],
    ['feta', 150], ['ricotta', 246], ['cottage cheese', 225], ['Hüttenkäse', 225], ['cream cheese', 232], ['Frischkäse', 232],
    ['ground almonds', 95], ['gemahlene Mandeln', 95],
    ['sliced almonds', 92], ['Mandelblättchen', 92],
    ['walnuts', 120], ['Walnüsse', 120], ['pecans', 109], ['Pekannüsse', 109],
    ['peanuts', 146], ['Erdnüsse', 146], ['cashews', 137], ['Cashewkerne', 137], ['pine nuts', 135], ['Pinienkerne', 135], ['pistachios', 123],
    ['raisins', 145], ['Rosinen', 145],
    ['red lentils', 192], ['Rote Linsen', 192], ['quinoa', 170], ['couscous', 173], ['bulgur', 140],
    ['sesame seeds', 144], ['Sesamsamen', 144], ['sunflower seeds', 140], ['pumpkin seeds', 129], ['Kürbiskerne', 129],
    ['blueberries', 148], ['Heidelbeeren', 148], ['raspberries', 123], ['Himbeeren', 123], ['strawberries', 152], ['Erdbeeren', 152],
    ['frozen peas', 134], ['Erbsen', 134],
  ];
  it.each(USDA)('%s: %d g', (name, grams) => expect(cupWeight(name)).toBe(grams));

  it.each([
    'milk', 'Buttermilch', 'coconut milk', 'oat milk', 'water', 'Wasser', 'eau', 'olive oil', 'Rapsöl', 'maple syrup', 'honey', 'Honig',
    'heavy cream', 'saure Sahne', 'plain yogurt', 'white wine', 'Weißwein', 'Rotweinessig', 'rice vinegar', 'Gemüsebrühe', 'chicken stock', 'orange juice', 'Kokoswasser',
  ])('%s is measured, not weighed', (name) => expect(cupWeight(name)).toBe('ml'));

  // Not on the list: only these may take the AI's estimate, so a liquid's or a
  // dry ingredient's name inside another word must not claim them.
  it.each([
    'butternut squash', 'Butternusskürbis', 'butter beans', 'sugar snap peas', 'Zuckerschoten', 'flour tortillas', 'rice noodles',
    'cauliflower rice', 'cheese tortellini', 'rice krispies', 'panko breadcrumbs', 'Panko',
    'watermelon', 'Wassermelone', 'water chestnuts', 'Wasserkastanien', 'watercress', 'aguacate', 'laitue', 'Schweinefleisch', 'Weintrauben', 'winogrona',
    'honeydew melon', 'Honigmelone', 'Essiggurken', 'milk powder', 'Milchpulver', 'fondant',
    'chickpeas', 'Kichererbsen', 'black-eyed peas', 'split peas', 'cooked lentils', 'gekochte Linsen', 'cooked quinoa',
    'dried cranberries', 'blueberry jam', 'Erdbeermarmelade', 'raspberry sauce', 'freeze-dried strawberries',
    'red bell pepper', 'onion', 'Champignons', 'spinach', 'shredded chicken', 'sun-dried tomatoes in oil', 'Thunfisch in Wasser', 'peaches in juice', 'nutmeg', 'noix de muscade', 'doughnuts', 'cocoa nibs',
  ])('%s is not on the list', (name) => expect(cupWeight(name)).toBeNull());
});

describe('keepCupEstimates: an estimate belongs to the ingredient it was made for', () => {
  const read = [
    { amount: '1 cup', name: 'red pepper', details: 'diced', cup_grams: 150 },
    { amount: '2 cups', name: 'flour', details: '' },
  ];

  it('stays while the name does, wherever the row is moved and whatever the amount becomes', () => {
    expect(keepCupEstimates([read[1], { ...read[0], amount: '2 cups', name: ' Red pepper ' }], read))
      .toEqual([read[1], { ...read[0], amount: '2 cups', name: ' Red pepper ' }]);
  });

  it('goes when the row is now another ingredient', () => {
    const [row] = keepCupEstimates([{ ...read[0], name: 'spinach' }], read);
    expect(row).toEqual({ amount: '1 cup', name: 'spinach', details: 'diced' });
    expect(row).not.toHaveProperty('cup_grams');
  });

  it('leaves no empty key behind', () => {
    const [row] = keepCupEstimates([{ amount: '1', name: 'egg', cup_grams: null }], []);
    expect(row).not.toHaveProperty('cup_grams');
  });
});
