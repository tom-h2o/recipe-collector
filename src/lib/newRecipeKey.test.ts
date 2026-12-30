import { afterEach, describe, expect, it } from 'vitest';
import { isNewRecipeKey } from './newRecipeKey';

/** Presses a key on an element and says whether it means "new recipe". */
function press(target: Element, init: KeyboardEventInit = { key: 'n' }): boolean {
  let answer = false;
  const listen = (e: KeyboardEvent) => { answer = isNewRecipeKey(e); };
  document.addEventListener('keydown', listen);
  target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, ...init }));
  document.removeEventListener('keydown', listen);
  return answer;
}

afterEach(() => { document.body.innerHTML = ''; });

describe('isNewRecipeKey', () => {
  it('is n, on its own, over the list', () => {
    expect(press(document.body)).toBe(true);
    expect(press(document.body, { key: 'm' })).toBe(false);
    expect(press(document.body, { key: 'n', metaKey: true })).toBe(false);
  });

  it('is not a letter being typed', () => {
    document.body.innerHTML = '<input><textarea></textarea><select><option>x</option></select>';
    for (const field of document.body.children) expect(press(field)).toBe(false);
  });

  // With the editor open and a button focused, n emptied the form.
  it('is nothing while a dialog is open', () => {
    document.body.innerHTML = '<div role="dialog"><button>Move up</button></div>';
    expect(press(document.querySelector('button')!)).toBe(false);
    document.body.innerHTML = '<div role="alertdialog"></div>';
    expect(press(document.body)).toBe(false);
  });
});
