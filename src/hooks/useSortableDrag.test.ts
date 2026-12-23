import { describe, expect, it } from 'vitest';
import { dropIndex, placeOf, shiftOf } from './useSortableDrag';

const even = [{ top: 0, height: 40 }, { top: 40, height: 40 }, { top: 80, height: 40 }];

describe('dropIndex', () => {
  it('is its own place until half of a neighbour is covered', () => {
    expect(dropIndex(0, even, 1)).toBe(1);
    expect(dropIndex(19, even, 1)).toBe(1);
    expect(dropIndex(-19, even, 1)).toBe(1);
  });

  it('goes past every card it covers half of', () => {
    expect(dropIndex(21, even, 0)).toBe(1);
    expect(dropIndex(70, even, 0)).toBe(2);
    expect(dropIndex(-70, even, 2)).toBe(0);
  });

  it('stays inside the list beyond either end', () => {
    expect(dropIndex(500, even, 0)).toBe(2);
    expect(dropIndex(-500, even, 1)).toBe(0);
  });

  it('takes a tall card past a short one as soon as it covers half of it', () => {
    const tall = [{ top: 0, height: 336 }, { top: 336, height: 130 }, { top: 466, height: 130 }];
    expect(dropIndex(60, tall, 0)).toBe(0);
    expect(dropIndex(70, tall, 0)).toBe(1);
    expect(dropIndex(200, tall, 0)).toBe(2);
  });
});

describe('while a card is dragged', () => {
  const down = { from: 0, over: 2, offsetY: 77, size: 50 };
  const up = { from: 2, over: 1, offsetY: -30, size: 50 };

  it('the others make room and close the gap it left', () => {
    expect([0, 1, 2, 3].map((i) => shiftOf(i, down))).toEqual([77, -50, -50, 0]);
    expect([0, 1, 2, 3].map((i) => shiftOf(i, up))).toEqual([0, 50, -30, 0]);
  });

  it('each knows the place it would have now', () => {
    expect([0, 1, 2, 3].map((i) => placeOf(i, down))).toEqual([2, 0, 1, 3]);
    expect([0, 1, 2, 3].map((i) => placeOf(i, up))).toEqual([0, 2, 1, 3]);
    expect(placeOf(3, null)).toBe(3);
  });
});
