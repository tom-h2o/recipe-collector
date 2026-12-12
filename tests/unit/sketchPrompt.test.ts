import { describe, expect, it } from 'vitest';
import { SKETCH_STYLE, sketchPrompt } from '../../shared/sketchPrompt';

describe('sketchPrompt', () => {
  it('is the style, the dish and nothing else when nothing is drawn beside it', () => {
    const expected = `${SKETCH_STYLE}\n\nThe dish: A bowl of soup.\n\nNothing else in the picture.`;
    expect(sketchPrompt(' A bowl of soup. ')).toBe(expected);
    expect(sketchPrompt('A bowl of soup.', [])).toBe(expected);
    expect(sketchPrompt('A bowl of soup.', null)).toBe(expected);
    expect(sketchPrompt('A bowl of soup.', ['  '])).toBe(expected);
  });

  it('lists what lies beside the dish as a sentence', () => {
    const beside = (items: string[]) => sketchPrompt('A cake.', items).split('\n').at(-1);
    expect(beside(['half a lemon'])).toBe('Beside the dish, smaller and drawn the same way, as in a cookbook photo: half a lemon. Laid loosely next to the dish, not on it. Nothing else in the picture.');
    expect(beside(['half a lemon', 'a sprig of thyme'])).toContain(': half a lemon and a sprig of thyme. Laid');
    expect(beside(['half a lemon', 'a sprig of thyme', 'two eggs '])).toContain(': half a lemon, a sprig of thyme and two eggs. Laid');
  });

  it('never asks for writing on a packet', () => {
    expect(SKETCH_STYLE).toContain('no labels or printing on packaging');
  });
});
