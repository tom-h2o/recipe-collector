import { describe, expect, it } from 'vitest';
import { fromSteps, moveItem, pasteIntoStep, toSteps } from './editorSteps';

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

describe('pasteIntoStep', () => {
  it('puts the lines where the cursor is and loses nothing around it', () => {
    expect(pasteIntoStep('Mix well.', 4, 4, 'A\nB ')).toEqual(['Mix A', 'B well.']);
  });

  it('replaces what was selected and skips blank lines', () => {
    expect(pasteIntoStep('Mix.', 0, 4, 'One\r\n\r\nTwo')).toEqual(['One', 'Two']);
  });

  it('stays one step for a single line', () => {
    expect(pasteIntoStep('Mix.', 3, 3, 'x')).toEqual(['Mixx.']);
    expect(pasteIntoStep('Mix.', 4, 4, ' Rest.\n')).toEqual(['Mix. Rest.']);
  });

  it('keeps the step when only blank lines are pasted', () => {
    expect(pasteIntoStep('Mix.', 4, 4, '\n\n')).toEqual(['Mix.']);
  });
});
