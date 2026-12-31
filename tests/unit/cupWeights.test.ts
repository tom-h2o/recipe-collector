import { describe, expect, it } from 'vitest';
import usda from '../fixtures/usdaCupWeights.json';
import { CUP_LIST, cupEntry, cupWeight, needsCupEstimate, type Preparation } from '../../shared/cupWeights';

/**
 * The list of what a US cup weighs, against the USDA's own weighings
 * (FoodData Central, SR Legacy, April 2018, food_portion.csv): the rows used
 * are in tests/fixtures/usdaCupWeights.json, with the food and the measure as
 * the USDA names them.
 */
describe('every number on the list has a source', () => {
  const source = usda as Record<string, { food: string; measure: string; grams: number }>;
  // Not in the USDA's data: King Arthur Baking's ingredient weight chart.
  const elsewhere: Record<string, number> = { coconutFlour: 128 };

  const numbers = CUP_LIST.flatMap((e) => [
    ...(e.grams === 'ml' ? [] : [[e.id, e.grams] as const]),
    ...Object.entries(e.prepared ?? {}).filter(([, g]) => g !== null).map(([p, g]) => [`${e.id}.${p}`, g as number] as const),
  ]);

  it.each(numbers)('%s: %d g', (key, grams) => {
    expect(grams).toBe(elsewhere[key] ?? source[key]?.grams);
  });

  it('and no source is left without a number', () => {
    const keys = numbers.map(([key]) => key);
    expect(Object.keys(source).filter((key) => !keys.includes(key))).toEqual([]);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe('cupWeight: an ingredient by its name, in the languages of the app', () => {
  const NAMES: [string, number][] = [
    ['all-purpose flour', 125], ['Weizenmehl', 125], ['Dinkelmehl', 125], ['farine', 125], ['harina de trigo', 125], ['mąka pszenna', 125],
    ['bread flour', 125], ['cake flour', 125], ['gluten-free flour', 125],
    ['rice flour', 158], ['Reismehl', 158], ['rye flour', 102], ['Roggenmehl', 102], ['Roggenvollkornmehl', 128], ['oat flour', 104],
    ['chickpea flour', 92], ['Kichererbsenmehl', 92], ['farine de pois chiches', 92], ['harina de garbanzo', 92],
    ['potato starch', 160], ['Kartoffelstärke', 160], ['Kartoffelmehl', 160], ['mąka ziemniaczana', 160], ['fécule de pomme de terre', 160],
    ['soy flour', 84], ['Sojamehl', 84], ['barley flour', 148], ['Gerstenmehl', 148],
    ['corn flour', 117], ['masa harina', 117], ['Maismehl', 117], ['yellow cornmeal', 157], ['Polenta', 157], ['stone-ground cornmeal', 122], ['semolina', 167], ['Hartweizengrieß', 167], ['Grieß', 167], ['Griess', 167],
    ['cornstarch', 128], ['Speisestärke', 128],
    ['granulated sugar', 200], ['Kristallzucker', 200], ['Rohrzucker', 200], ['Rohrohrzucker', 200], ['Vanillezucker', 200], ['sucre en poudre', 200],
    ['light brown sugar', 220], ['brauner Zucker', 220], ['powdered sugar', 120], ['Puderzucker', 120],
    ['unsalted butter, softened', 227], ['weiche Butter', 227], ['Margarine', 227], ['Butterschmalz', 205], ['ghee', 205], ['vegetable shortening', 205],
    ['peanut butter', 258], ['no sugar added peanut butter', 258], ['Erdnussbutter', 258], ['almond butter', 250], ['Mandelmus', 250], ['nut butter', 250],
    ['rolled oats', 81], ['Haferflocken', 81], ['steel-cut oats', 156],
    ['jasmine rice', 185], ['Basmatireis', 185], ['arborio rice', 200], ['Milchreis', 200], ['Risottoreis', 200], ['wild rice', 160],
    ['cooked rice', 158], ['brown rice', 185], ['cooked brown rice', 202], ['gekochter Vollkornreis', 202], ['gekochter Reis', 158], ['leftover rice', 158], ['Reis vom Vortag', 158],
    ['cocoa powder', 86], ['Kakaopulver', 86],
    ['dry breadcrumbs', 108], ['Semmelbrösel', 108], ['fresh breadcrumbs', 45], ['frische Semmelbrösel', 45],
    ['semisweet chocolate chips', 170], ['milk chocolate chips', 170], ['peanut butter chips', 170], ['Schokotropfen', 170], ['Schokoladendrops', 170], ['Schokoladentropfen', 170], ['Schoko-Drops', 170],
    ['shredded cheddar cheese', 113], ['geriebener Käse', 113], ['geriebener Gouda', 113], ['whole-milk mozzarella', 113], ['cubed cheddar', 132],
    ['grated parmesan', 100], ['Parmesan', 100], ['feta', 150], ['Schafskäse', 150],
    ['whole-milk ricotta', 246], ['cottage cheese', 225], ['Hüttenkäse', 225], ['cream cheese', 232], ['Frischkäse', 232],
    ['almonds', 143], ['Mandeln', 143], ['ground almonds', 95], ['gemahlene Mandeln', 95], ['almond flour', 95], ['Mandelmehl', 95], ["poudre d'amandes", 95],
    ['sliced almonds', 92], ['Mandelblättchen', 92], ['slivered almonds', 108], ['Mandelstifte', 108],
    ['walnuts', 117], ['Walnüsse', 117], ['Walnusskerne', 117], ['walnut halves', 100], ['Walnusshälften', 100], ['ground walnuts', 80], ['gemahlene Walnüsse', 80],
    ['hazelnuts', 135], ['gehackte Haselnüsse', 115], ['gemahlene Haselnüsse', 75], ['Haselnussmehl', 75],
    ['pecans', 109], ['Pekannüsse', 109], ['macadamia nuts', 134], ['Paranüsse', 133], ['chopped nuts', 117], ['gemahlene Nüsse', 75],
    ['peanuts', 146], ['oil-roasted peanuts', 146], ['honey roasted peanuts', 146], ['Erdnüsse', 146], ['cashews', 137], ['noix de cajou', 137], ['pine nuts', 135], ['Pinienkerne', 135], ['pistachios', 123],
    ['raisins', 145], ['Rosinen', 145], ['shredded coconut', 85], ['Kokosraspeln', 85], ['Kokosraspel', 85], ['coconut flour', 128],
    ['red lentils', 192], ['Rote Linsen', 192], ['cooked lentils', 198], ['gekochte Linsen', 198],
    ['quinoa', 170], ['cooked quinoa', 185], ['couscous', 173], ['bulgur', 140],
    ['sesame seeds', 144], ['Sesamsamen', 144], ['sunflower seeds', 140], ['pumpkin seeds', 129], ['Kürbiskerne', 129],
    ['blueberries', 148], ['Heidelbeeren', 148], ['raspberries', 123], ['Himbeeren', 123], ['strawberries', 152], ['Erdbeeren', 152],
    ['frozen peas', 134], ['Erbsen', 134], ['cooked peas', 160],
  ];
  it.each(NAMES)('%s: %d g', (name, grams) => expect(cupWeight(name)).toBe(grams));

  it.each([
    'milk', 'Buttermilch', 'coconut milk', 'oat milk', 'fat-free milk', 'chocolate milk', 'Schokoladenmilch', 'water', 'Wasser', 'eau', 'olive oil', 'Rapsöl', 'maple syrup', 'honey', 'Honig',
    'heavy cream', 'saure Sahne', 'Sauerrahm', 'Schmand', 'plain yogurt', 'zuckerfreier Joghurt', 'white wine', 'Weißwein', 'Rotweinessig', 'rice vinegar', 'Gemüsebrühe', 'chicken stock', 'orange juice', 'Kokoswasser',
    'soy sauce', 'Tomatensauce', 'cheese sauce', 'Käsesauce', 'peanut sauce', 'blue cheese dressing', 'ketchup', 'mayonnaise', 'molasses', 'hazelnut liqueur', 'beer', 'strong coffee', 'applesauce',
  ])('%s is measured, not weighed', (name) => expect(cupWeight(name)).toBe('ml'));

  // Not on the list: only these may take the AI's estimate, so a listed
  // ingredient's name inside another word must not claim them.
  it.each([
    'butternut squash', 'Butternusskürbis', 'Butterkürbis', 'butter beans', 'apple butter', 'cookie butter', 'bread and butter pickles', 'whipped butter',
    'sugar snap peas', 'Zuckerschoten', 'snow peas', 'sugar cookies', 'sugar-free jam', 'jam', 'sugar substitute',
    'flour tortillas', 'tapioca flour', 'peanut flour', 'pancake mix', 'Mehlmischung',
    'rice noodles', 'rice vermicelli', 'rice pasta', 'semolina pasta', 'rice bran', 'cauliflower rice', 'cheese tortellini', 'rice krispies', 'Wassereis',
    'panko breadcrumbs', 'Panko', 'raisin bread', 'Milchbrötchen', 'milk bread', 'Rosinenbrot', 'raisin bran',
    'milk chocolate', 'Milchschokolade', 'chocolat au lait', 'dark chocolate', 'chocolate sprinkles', 'cream of wheat', 'hot cocoa mix',
    'watermelon', 'Wassermelone', 'water chestnuts', 'Wasserkastanien', 'watercress', 'aguacate', 'laitue', 'Schweinefleisch', 'Weintrauben', 'winogrona',
    'honeydew melon', 'Honigmelone', 'Essiggurken', 'milk powder', 'Milchpulver', 'dry buttermilk', 'fondant',
    'chickpeas', 'Kichererbsen', 'black-eyed peas', 'split peas',
    'dried cranberries', 'blueberry jam', 'Erdbeermarmelade', 'dried strawberries', 'raspberry powder', 'almond paste', 'hazelnut spread', 'Haselnusscreme',
    'red bell pepper', 'onion', 'Champignons', 'spinach', 'shredded chicken', 'nutmeg', 'noix de muscade', 'doughnuts', 'cocoa nibs', 'coffee beans',
    'sun-dried tomatoes in oil', 'oil-packed sun-dried tomatoes', 'Thunfisch in Wasser', 'water-packed tuna', 'peaches in juice', 'crushed pineapple with juice', 'Ananas mit Saft',
  ])('%s is not on the list', (name) => expect(cupWeight(name)).toBeNull());

  it('takes the first of two choices', () => {
    expect(cupWeight('butter or oil')).toBe(227);
    expect(cupWeight('Walnüsse oder Mandeln')).toBe(117);
    expect(cupWeight('olive or vegetable oil')).toBe('ml');
  });
});

describe('cupWeight: how it is prepared, which recipes write beside the name', () => {
  it.each<[string, string, number]>([
    ['almonds', 'finely ground', 95], ['Mandeln', 'gemahlen', 95], ['almonds', 'sliced', 92], ['Mandeln', 'gehobelt', 92],
    ['Haselnüsse', 'gehackt', 115], ['walnuts', 'roughly chopped', 117],
    ['rice', 'cooked', 158], ['Reis', 'gekocht', 158], ['lentils', 'cooked and drained', 198],
    ['cheddar', 'cut into cubes', 132], ['strawberries', 'hulled and sliced', 166], ['Semmelbrösel', 'frisch', 45],
    // Weighed before it is cooked, or a preparation the list has no number for.
    ['rice', 'cooked according to the package', 185], ['rice', 'uncooked', 185], ['Reis', 'gekocht nach Packungsanweisung', 185],
    ['flour', 'sifted', 125], ['flour', 'plus more for the milk', 125],
  ])('%s, %s: %d g', (name, details, grams) => expect(cupWeight(name, details)).toBe(grams));

  it('leaves dried fruit to the estimate', () => {
    expect(cupWeight('strawberries', 'freeze-dried, sliced')).toBeNull();
  });

  it('says which entry it was, and how prepared', () => {
    expect(cupEntry('Mandeln', 'gemahlen')).toMatchObject({ id: 'almonds', prepared: 'ground' satisfies Preparation, weight: 95 });
    expect(cupEntry('Dinkelmehl')).toMatchObject({ id: 'flour', prepared: null, weight: 125 });
    expect(cupEntry('Hafermilch')).toMatchObject({ id: 'liquids', weight: 'ml' });
    expect(cupEntry('Paprika')).toBeNull();
  });
});

describe('needsCupEstimate: what the backfill asks the AI about', () => {
  it.each([
    [{ amount: '1 cup', name: 'red pepper', details: 'diced' }, true],
    [{ amount: '1 1/2 Tassen', name: 'Paprika' }, true],
    [{ amount: '½ szklanki', name: 'papryki' }, true],
    [{ amount: '1–2 cups', name: 'spinach' }, true],
    // On the list, a liquid, or another unit.
    [{ amount: '1 cup', name: 'flour' }, false],
    [{ amount: '1 cup', name: 'milk' }, false],
    [{ amount: '200 g', name: 'spinach' }, false],
    [{ amount: '1', name: 'cupcake' }, false],
    [{ amount: '', name: 'spinach' }, false],
    // Already says it in metric, so nothing is converted.
    [{ amount: '1 cup (150 g)', name: 'red pepper' }, false],
    // Asked before, with and without an answer.
    [{ amount: '1 cup', name: 'red pepper', cup_grams: 150 }, false],
    [{ amount: '1 cup', name: 'egg whites', cup_grams: null }, false],
  ])('%o: %s', (ingredient, needed) => expect(needsCupEstimate(ingredient)).toBe(needed));
});
