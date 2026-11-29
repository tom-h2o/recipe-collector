import { describe, expect, it } from 'vitest';
import { cookButtonLabel, exitCookModeLabel, isBaking } from './cookLabel';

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
