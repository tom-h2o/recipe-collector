import { describe, it, expect } from 'vitest';
import { SHOPPING_TEMPLATE } from '../../api/_lib/prompts';
import { AISLE_LABELS, aisleLabel } from '../../src/lib/aisles';
import { de } from '../../src/i18n/de';

/**
 * The aisles the AI is told to use (SHOPPING_TEMPLATE, Step 2) are stored as
 * keys and shown through aisleLabel(): an aisle added to the prompt without a
 * label would be shown in English in every language.
 */
const promptAisles = (SHOPPING_TEMPLATE.match(/exact category names:\n\s*(.+)\n/)?.[1] ?? '')
  .split('·').map((a) => a.trim()).filter(Boolean);

describe('shopping aisles', () => {
  it('reads the aisles from the prompt', () => {
    expect(promptAisles).toContain('Produce');
    expect(promptAisles.length).toBeGreaterThan(10);
  });

  it('has a label for every aisle the prompt names, and no other', () => {
    expect(Object.keys(AISLE_LABELS).sort()).toEqual([...promptAisles].sort());
  });

  it('has German for every aisle', () => {
    for (const key of Object.values(AISLE_LABELS)) expect(de[key], key).toBeTruthy();
  });

  it('shows the English name without its note, and an unknown category as stored', () => {
    expect(aisleLabel('Dairy & Eggs', (k) => k.split('##')[0])).toBe('Dairy & Eggs');
    expect(aisleLabel('Dairy & Eggs', (k) => de[k] ?? k)).toBe('Milchprodukte & Eier');
    expect(aisleLabel('Gemüse')).toBe('Gemüse');
  });
});
