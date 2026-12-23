import { describe, expect, it } from 'vitest';
import { dropIndex, shiftOf } from './useSortableDrag';

const rects = [{ top: 0, height: 40 }, { top: 40, height: 40 }, { top: 80, height: 40 }];

describe('dropIndex', () => {
  it('counts the other cards whose middle the pointer has passed', () => {
    expect(dropIndex(5, rects, 2)).toBe(0);
    expect(dropIndex(70, rects, 0)).toBe(1);
  });

  it('stays inside the list beyond either end', () => {
    expect(dropIndex(500, rects, 0)).toBe(2);
    expect(dropIndex(-50, rects, 1)).toBe(0);
  });

  it('is its own place while the pointer is over it', () => {
    expect(dropIndex(55, rects, 1)).toBe(1);
  });
});

describe('shiftOf', () => {
  it('makes room for the dragged card and closes the gap it left', () => {
    const down = { from: 0, over: 2, offsetY: 77, size: 50 };
    expect([0, 1, 2, 3].map((i) => shiftOf(i, down))).toEqual([77, -50, -50, 0]);
    const up = { from: 2, over: 1, offsetY: -30, size: 50 };
    expect([0, 1, 2, 3].map((i) => shiftOf(i, up))).toEqual([0, 50, -30, 0]);
  });
});
