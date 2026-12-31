import { describe, expect, it } from 'vitest';
import { keepCupEstimates } from './cupWeights';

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

  it('keeps that the AI had no weight for it, or it would be asked again', () => {
    const whites = { amount: '1 cup', name: 'egg whites', details: '', cup_grams: null };
    expect(keepCupEstimates([{ ...whites, amount: '2 cups' }], [whites])).toEqual([{ ...whites, amount: '2 cups' }]);
    expect(keepCupEstimates([{ ...whites, name: 'spinach' }], [whites])[0]).not.toHaveProperty('cup_grams');
  });

  it('leaves no empty key behind', () => {
    const [row] = keepCupEstimates([{ amount: '1', name: 'egg', cup_grams: null }], []);
    expect(row).not.toHaveProperty('cup_grams');
  });
});
