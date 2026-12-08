import { describe, expect, it } from 'vitest';
import { cookButtonLabel, cookTimeFieldLabel, cookTimeLabel, cookTimePrintLabel, exitCookModeLabel, isBaking } from './cookLabel';

describe('cook or bake', () => {
  it('says Bake for a recipe tagged Baking', () => {
    const cake = { tags: ['Dessert', 'Baking'] };
    expect(isBaking(cake)).toBe(true);
    expect(cookButtonLabel(cake)).toBe('Bake');
    expect(exitCookModeLabel(cake)).toBe('Exit baking mode');
  });

  it('says Cook for anything else, including a recipe without tags', () => {
    for (const recipe of [{ tags: ['Soup'] }, { tags: [] }, { tags: null }, {}, null, undefined]) {
      expect(isBaking(recipe)).toBe(false);
      expect(cookButtonLabel(recipe)).toBe('Cook');
      expect(exitCookModeLabel(recipe)).toBe('Exit cook mode');
    }
  });
});

describe('the time on the heat or in the oven', () => {
  it('is Bake for a recipe tagged Baking, Cook for anything else', () => {
    const cake = { tags: ['Baking'] };
    expect(cookTimeLabel(cake)).toBe('Bake {n}m');
    expect(cookTimePrintLabel(cake)).toBe('Bake {n} min');
    expect(cookTimeFieldLabel(cake, false)).toBe('Bake##time');
    for (const recipe of [{ tags: ['Soup'] }, { tags: [] }, { tags: null }, null, undefined]) {
      expect(cookTimeLabel(recipe)).toBe('Cook {n}m');
      expect(cookTimePrintLabel(recipe)).toBe('Cook {n} min');
      expect(cookTimeFieldLabel(recipe, false)).toBe('Cook##time');
    }
  });

  it('names both in the editor of a new recipe, which has no tags yet', () => {
    expect(cookTimeFieldLabel(null, true)).toBe('Cook or bake##time');
  });
});
