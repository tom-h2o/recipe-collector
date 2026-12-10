import { describe, expect, it } from 'vitest';
import { askStarters } from './askStarters';
import { askQuestionsFor } from '../../shared/askQuestions';

const t = (key: string) => key;
const PIZZA = [
  {
    en: { label: 'No pizza stone?', question: 'Can I bake this on a tray instead of a pizza stone?' },
    de: { label: 'Kein Pizzastein?', question: 'Kann ich das auf einem Blech statt auf einem Pizzastein backen?' },
  },
];

describe('askStarters', () => {
  it("offers the recipe's own questions first, then Missing ingredient", () => {
    const chips = askStarters(PIZZA, ['Italian'], 'en', t);
    expect(chips.map((c) => c.label)).toEqual(['No pizza stone?', 'Missing ingredient']);
    expect(chips[0]).toEqual({ label: 'No pizza stone?', fill: 'Can I bake this on a tray instead of a pizza stone?', open: false });
    expect(chips[1].open).toBe(true);
  });

  it('takes them in the app language', () => {
    expect(askStarters(PIZZA, [], 'de', t)[0].label).toBe('Kein Pizzastein?');
  });

  it('falls back to the general ones when the recipe has none', () => {
    for (const stored of [null, undefined, [], 'nonsense', [{ en: { label: '', question: 'x' } }]]) {
      expect(askStarters(stored, [], 'en', t).map((c) => c.label)).toEqual(['Missing ingredient', 'Only frozen', 'Make ahead', 'Vegetarian']);
    }
  });

  it('does not offer to make a vegetarian or vegan dish vegetarian', () => {
    expect(askStarters(null, ['Italian', 'Vegetarian'], 'en', t).map((c) => c.label)).not.toContain('Vegetarian');
    expect(askStarters(null, ['Vegan'], 'en', t).map((c) => c.label)).not.toContain('Vegetarian');
  });
});

describe('askQuestionsFor', () => {
  it('falls back to English when the language is missing, and keeps at most three', () => {
    const onlyEnglish = Array.from({ length: 5 }, (_, i) => ({ en: { label: `L${i}`, question: `Q${i}?` } }));
    expect(askQuestionsFor(onlyEnglish, 'de').map((q) => q.label)).toEqual(['L0', 'L1', 'L2']);
  });

  it('leaves out anything that is not a label and a question', () => {
    expect(askQuestionsFor([null, 3, { de: { label: 'x' } }, { en: { label: ' Ok ', question: ' Fine? ' } }], 'en'))
      .toEqual([{ label: 'Ok', question: 'Fine?' }]);
  });
});
