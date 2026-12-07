import { describe, expect, it } from 'vitest';
import { ingredientsInStep } from './stepIngredients';

const names = (list: string[]) => list.map((name) => ({ name }));
const found = (step: string, list: string[]) => ingredientsInStep(step, names(list)).map((i) => list[i]);

describe('the ingredients a step mentions', () => {
  it('finds German ingredients through plural and inflected forms', () => {
    const list = ['Hokkaido-Kürbis', 'Zwiebel', 'Knoblauch', 'Gemüsebrühe', 'Kokosmilch', 'Salz', 'Eier'];
    expect(found('Kürbis würfeln, Zwiebeln und Knoblauch hacken.', list)).toEqual(['Hokkaido-Kürbis', 'Zwiebel', 'Knoblauch']);
    // The end of a compound: "Brühe" for Gemüsebrühe, "Milch" for Kokosmilch.
    expect(found('Mit Brühe aufgießen und 20 Minuten köcheln, dann die Milch einrühren.', list)).toEqual(['Gemüsebrühe', 'Kokosmilch']);
    expect(found('Die Eier verquirlen und salzen.', list)).toEqual(['Salz', 'Eier']);
  });

  it('finds English ingredients, plural or not', () => {
    const list = ['flour', 'mozzarella', 'plum tomatoes', 'olive oil', 'eggs'];
    expect(found('Spread the tomatoes, top with mozzarella and drizzle with oil.', list)).toEqual(['mozzarella', 'plum tomatoes', 'olive oil']);
    expect(found('Whisk the egg and fold in the flour.', list)).toEqual(['flour', 'eggs']);
  });

  it('does not match inside another word, or on describing words', () => {
    // "oil" is not in "boil"; "fresh" says nothing about which ingredient.
    expect(found('Bring the water to a boil.', ['olive oil', 'fresh basil'])).toEqual([]);
    expect(found('Frische Kräuter darüber streuen.', ['frische Petersilie'])).toEqual([]);
    expect(found('', ['salt'])).toEqual([]);
  });
});

/** A recipe in parts: butter in the dough and butter in the filling. */
describe('the ingredients a step mentions, in a recipe in parts', () => {
  const list = [
    { name: 'Mehl', group: 'Teig' },
    { name: 'weiche Butter', group: 'Teig' },
    { name: 'Zucker', group: 'Teig' },
    { name: 'Milch', group: 'Teig' },
    { name: 'weiche Butter', group: 'Füllung' },
    { name: 'brauner Zucker', group: 'Füllung' },
    { name: 'Zimt', group: 'Füllung' },
  ];
  const found = (step: string) => ingredientsInStep(step, list).map((i) => `${list[i].name} (${list[i].group})`);

  it('takes the butter of the part the step names', () => {
    expect(found('Für die Füllung Butter, Zucker und Zimt verrühren.')).toEqual([
      'weiche Butter (Füllung)', 'brauner Zucker (Füllung)', 'Zimt (Füllung)',
    ]);
    expect(found('Für den Teig Mehl, Zucker und Butter verkneten.')).toEqual([
      'Mehl (Teig)', 'weiche Butter (Teig)', 'Zucker (Teig)',
    ]);
  });

  it('brings a whole part when the step uses all of it', () => {
    expect(found('Alle Zutaten für den Teig verkneten.')).toEqual([
      'Mehl (Teig)', 'weiche Butter (Teig)', 'Zucker (Teig)', 'Milch (Teig)',
    ]);
  });

  it('brings nothing for a part named alone: the step is about what was made of it', () => {
    expect(found('Den Teig ausrollen und mit der Füllung bestreichen.')).toEqual([]);
  });

  it('a step that names no part shows every match, as before', () => {
    expect(found('Mit Milch bepinseln und mit Zimt bestreuen.')).toEqual(['Milch (Teig)', 'Zimt (Füllung)']);
    expect(found('Die Butter schmelzen.')).toEqual(['weiche Butter (Teig)', 'weiche Butter (Füllung)']);
  });

  it('an ingredient of another part the step names by its own word still counts', () => {
    expect(found('Die Füllung auf den Teig streichen und mit Milch bepinseln.')).toEqual(['Milch (Teig)']);
  });
});
