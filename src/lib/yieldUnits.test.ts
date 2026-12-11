import { afterEach, describe, expect, it } from 'vitest';
import { resetLanguageForTests, setLanguagePreference } from '@/i18n';
import { nutritionPerYieldText, perYieldText, yieldCount, yieldShort, yieldText, yieldWord } from './yieldUnits';
import { YIELD_UNITS, isYieldUnit, yieldInEnglish, yieldUnitOf } from '../../shared/yieldUnits';

/** What a recipe's number counts (migration 0088), as the reader sees it. */
afterEach(() => {
  setLanguagePreference('system');
  resetLanguageForTests();
});

describe('the stored unit', () => {
  it('is one of the list, and anything else reads as servings', () => {
    expect(YIELD_UNITS).toEqual(['servings', 'pieces', 'loaf', 'cake', 'tray', 'jar']);
    expect(isYieldUnit('loaf')).toBe(true);
    expect(isYieldUnit('Stück')).toBe(false);
    expect(yieldUnitOf(null)).toBe('servings');
    expect(yieldUnitOf('bowls')).toBe('servings');
    expect(yieldUnitOf('tray')).toBe('tray');
  });

  it('is said in English for prompts and the link preview', () => {
    expect(yieldInEnglish(4, null)).toBe('4 servings');
    expect(yieldInEnglish(1, 'loaf')).toBe('1 loaf');
    expect(yieldInEnglish(2, 'loaf')).toBe('2 loaves');
    expect(yieldInEnglish(50, 'pieces')).toBe('50 pieces');
  });
});

describe('in English', () => {
  it('keeps the wording servings always had', () => {
    setLanguagePreference('en');
    expect(yieldText(4, null)).toBe('Serves 4');
    expect(yieldText(1, 'servings')).toBe('Serves 1');
    expect(yieldShort(4, undefined)).toBe('Serves 4');
    expect(perYieldText(null)).toBe('Per serving');
    expect(yieldCount(1, null)).toBe('1 serving');
  });

  it('says what the recipe makes for every other unit', () => {
    setLanguagePreference('en');
    expect(yieldText(50, 'pieces')).toBe('Makes 50 pieces');
    expect(yieldText(1, 'loaf')).toBe('Makes 1 loaf');
    expect(yieldText(2, 'jar')).toBe('Makes 2 jars');
    expect(yieldShort(50, 'pieces')).toBe('50 pcs');
    expect(yieldWord(1, 'tray')).toBe('tray');
    expect(yieldWord(3, 'tray')).toBe('trays');
    expect(perYieldText('cake')).toBe('Per cake');
    expect(nutritionPerYieldText('pieces')).toBe('Nutrition, per piece');
  });
});

describe('in German', () => {
  it('has a form for every unit and number', () => {
    setLanguagePreference('de');
    expect(yieldText(4, null)).toBe('Für 4 Portionen');
    expect(yieldText(50, 'pieces')).toBe('Ergibt 50 Stück');
    expect(yieldText(1, 'loaf')).toBe('Ergibt 1 Brot');
    expect(yieldText(2, 'loaf')).toBe('Ergibt 2 Brote');
    expect(yieldText(1, 'tray')).toBe('Ergibt 1 Blech');
    expect(yieldText(3, 'jar')).toBe('Ergibt 3 Gläser');
    expect(yieldShort(50, 'pieces')).toBe('50 Stk.');
    expect(perYieldText('pieces')).toBe('Pro Stück');
    for (const unit of YIELD_UNITS) {
      for (const n of [1, 2]) {
        for (const text of [yieldText(n, unit), yieldShort(n, unit), yieldWord(n, unit), yieldCount(n, unit), perYieldText(unit), nutritionPerYieldText(unit)]) {
          expect(text, `${unit} ${n}`).not.toMatch(/\b(Serves|Makes|pieces?|loaf|loaves|trays?|jars?|Per |Nutrition)\b/);
        }
      }
    }
  });
});
