import { describe, expect, it } from 'vitest';
import { askStarters, firstAskQuestion } from './askStarters';
import { askQuestionsFor } from '../../shared/askQuestions';

const t = (key: string) => key;
const PIZZA = [
  {
    en: { label: 'No pizza stone?', question: 'Can I bake this on a tray instead of a pizza stone?' },
    de: { label: 'Kein Pizzastein?', question: 'Kann ich das auf einem Blech statt auf einem Pizzastein backen?' },
  },
];

describe('askStarters', () => {
  it("offers the two templates, then the recipe's own questions: a short label, the whole question in the field", () => {
    const chips = askStarters(PIZZA, ['Italian'], 'en', t);
    expect(chips.map((c) => c.label)).toEqual(["I'm missing …", 'I only have …', 'No pizza stone?']);
    expect(chips[0]).toEqual({ label: "I'm missing …", fill: "I'm missing", open: true });
    expect(chips[1].open).toBe(true);
    expect(chips[2]).toEqual({ label: 'No pizza stone?', fill: 'Can I bake this on a tray instead of a pizza stone?', open: false });
  });

  it('takes them in the app language', () => {
    expect(askStarters(PIZZA, [], 'de', t)[2]).toMatchObject({ label: 'Kein Pizzastein?', fill: 'Kann ich das auf einem Blech statt auf einem Pizzastein backen?' });
  });

  it('falls back to two general ones when the recipe has none', () => {
    for (const stored of [null, undefined, [], 'nonsense', [{ en: { label: 'x', question: '' } }]]) {
      expect(askStarters(stored, [], 'en', t).map((c) => c.label))
        .toEqual(["I'm missing …", 'I only have …', 'Can I prepare this ahead?', 'How do I make this vegetarian?']);
    }
  });

  it('does not offer to make a vegetarian or vegan dish vegetarian', () => {
    expect(askStarters(null, ['Italian', 'Vegetarian'], 'en', t).map((c) => c.label)).not.toContain('How do I make this vegetarian?');
    expect(askStarters(null, ['Vegan'], 'en', t).map((c) => c.label)).not.toContain('How do I make this vegetarian?');
  });
});

describe('firstAskQuestion', () => {
  it("is the recipe's first whole question in the app language, or null", () => {
    expect(firstAskQuestion(PIZZA, 'de')).toBe('Kann ich das auf einem Blech statt auf einem Pizzastein backen?');
    expect(firstAskQuestion(null, 'de')).toBeNull();
  });
});

describe('askQuestionsFor', () => {
  it('falls back to English when the language is missing, and keeps at most three', () => {
    const onlyEnglish = Array.from({ length: 5 }, (_, i) => ({ en: { label: `L${i}`, question: `Q${i}?` } }));
    expect(askQuestionsFor(onlyEnglish, 'de').map((q) => q.question)).toEqual(['Q0?', 'Q1?', 'Q2?']);
  });

  it('leaves out anything that is not a label and a question', () => {
    expect(askQuestionsFor([null, 3, { de: { label: 'x' } }, { en: { label: ' Fine ', question: ' Fine? ' } }], 'en'))
      .toEqual([{ label: 'Fine', question: 'Fine?' }]);
  });
});
