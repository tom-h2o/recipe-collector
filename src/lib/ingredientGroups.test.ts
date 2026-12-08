import { describe, expect, it } from 'vitest';
import { hasGroups, ingredientSections, sectionHeading, withGroupFrom } from './ingredientGroups';

const ing = (name: string, group?: string | null) => ({ amount: '', name, details: '', group });

describe('the parts of a dish', () => {
  it('a recipe without parts has none, so it is drawn as before', () => {
    expect(hasGroups([ing('Mehl'), ing('Ei', ''), ing('Salz', null)])).toBe(false);
    expect(hasGroups([ing('Mehl'), ing('Zimt', ' Füllung ')])).toBe(true);
  });

  it('groups consecutive ingredients of one part, keeping each one\'s place in the list', () => {
    const list = [ing('Mehl', 'Teig'), ing('Butter', 'Teig'), ing('Butter', 'Füllung'), ing('Zimt', 'Füllung'), ing('Milch')];
    const sections = ingredientSections(list);
    expect(sections.map((s) => [s.group, s.items.map((i) => `${i.index}:${i.ingredient.name}`)])).toEqual([
      ['Teig', ['0:Mehl', '1:Butter']],
      ['Füllung', ['2:Butter', '3:Zimt']],
      ['', ['4:Milch']],
    ]);
  });

  it('a part that comes back later stays where the source put it', () => {
    const sections = ingredientSections([ing('Mehl', 'Teig'), ing('Zimt', 'Füllung'), ing('Ei', 'Teig')]);
    expect(sections.map((s) => s.group)).toEqual(['Teig', 'Füllung', 'Teig']);
  });

  it('in a recipe with parts, ingredients of no part are headed "Other ingredients"; without parts nothing is headed', () => {
    const grouped = ingredientSections([ing('Tahini', 'Soße'), ing('Tofu'), ing('Nudeln')]);
    expect(grouped.map((s) => sectionHeading(s, grouped, 'Other ingredients'))).toEqual(['Soße', 'Other ingredients']);
    const leading = ingredientSections([ing('Ei'), ing('Mehl', 'Teig')]);
    expect(leading.map((s) => sectionHeading(s, leading, 'Other ingredients'))).toEqual(['Other ingredients', 'Teig']);
    const plain = ingredientSections([ing('Mehl'), ing('Ei')]);
    expect(plain.map((s) => sectionHeading(s, plain, 'Other ingredients'))).toEqual(['']);
  });

  it('a translation stored before parts existed borrows the original\'s part', () => {
    expect(withGroupFrom({ group: 'Dough' }, { group: 'Teig' })).toBe('Dough');
    expect(withGroupFrom({}, { group: 'Teig' })).toBe('Teig');
    expect(withGroupFrom(undefined, { group: 'Teig' })).toBe('Teig');
    expect(withGroupFrom({ group: '' }, {})).toBe('');
  });
});
