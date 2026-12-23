import { describe, expect, it } from 'vitest';
import { fromSteps, moveItem, splitStep, toSteps } from './editorSteps';

describe('toSteps', () => {
  it('takes one step per line, without blank lines and stray spaces', () => {
    expect(toSteps('A.\n\n  B.  \n')).toEqual(['A.', 'B.']);
    expect(toSteps('A.\r\nB.')).toEqual(['A.', 'B.']);
  });

  it('gives one empty step when there is no text, so there is a field to write in', () => {
    expect(toSteps('')).toEqual(['']);
    expect(toSteps(null)).toEqual(['']);
    expect(toSteps(undefined)).toEqual(['']);
  });
});

describe('fromSteps', () => {
  it('leaves empty steps out and joins the rest a line each', () => {
    expect(fromSteps(['A.', ' ', 'B. '])).toBe('A.\nB.');
    expect(fromSteps([''])).toBe('');
  });

  it('gives back what toSteps took apart', () => {
    const text = '1. Mix.\nBake 20 min.';
    expect(fromSteps(toSteps(text))).toBe(text);
  });
});

describe('moveItem', () => {
  it('moves one item and keeps the order of the others', () => {
    expect(moveItem(['a', 'b', 'c'], 0, 2)).toEqual(['b', 'c', 'a']);
    expect(moveItem(['a', 'b', 'c'], 2, 0)).toEqual(['c', 'a', 'b']);
  });

  it('leaves the list it was given alone', () => {
    const list = ['a', 'b'];
    expect(moveItem(list, 1, 1)).toEqual(list);
    moveItem(list, 0, 1);
    expect(list).toEqual(['a', 'b']);
  });
});

describe('splitStep', () => {
  it('is the step itself while it has no line break', () => {
    expect(splitStep('Mix. ', false)).toEqual(['Mix. ']);
  });

  it('ends the step at Enter, with an empty one to go on in', () => {
    expect(splitStep('Mix.\n', false)).toEqual(['Mix.', '']);
    expect(splitStep('Mix.\nBake.', false)).toEqual(['Mix.', 'Bake.']);
  });

  it('makes a step per pasted line and skips blank ones', () => {
    expect(splitStep('Mix A\r\n\r\nB well.\n', true)).toEqual(['Mix A', 'B well.']);
    expect(splitStep('\n\n', true)).toEqual(['']);
  });
});
