import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StepsEditor } from './StepsEditor';

function setup(initial: string[], props: { fixed?: boolean; error?: string } = {}) {
  const seen = vi.fn();
  function Host() {
    const [steps, setSteps] = useState(initial);
    seen(steps);
    return <StepsEditor steps={steps} onChange={setSteps} {...props} />;
  }
  render(<Host />);
  return { steps: () => seen.mock.lastCall![0] as string[], user: userEvent.setup() };
}
const field = (n: number) => screen.getByLabelText(`Step ${n}`) as HTMLTextAreaElement;

describe('StepsEditor', () => {
  it('gives each step a field of its own', () => {
    setup(['A.', 'B.']);
    expect(field(1).value).toBe('A.');
    expect(field(2).value).toBe('B.');
  });

  it('changes only the step that is typed in', async () => {
    const { steps, user } = setup(['A.', 'B.', 'C.']);
    await user.type(field(2), ' More.');
    expect(steps()).toEqual(['A.', 'B. More.', 'C.']);
  });

  it('starts the next step at Enter and goes there', async () => {
    const { steps, user } = setup(['A.', 'B.']);
    await user.type(field(1), '{Enter}');
    expect(steps()).toEqual(['A.', '', 'B.']);
    expect(document.activeElement).toBe(field(2));
  });

  it('splits a step at the cursor when Enter is pressed inside it', async () => {
    const { steps, user } = setup(['Mix.Bake.']);
    await user.type(field(1), '{Enter}', { initialSelectionStart: 4, initialSelectionEnd: 4 });
    expect(steps()).toEqual(['Mix.', 'Bake.']);
    expect(document.activeElement).toBe(field(2));
    expect(field(2).selectionStart).toBe(0);
  });

  it('joins a step with the one above at Backspace, taking an Enter back', async () => {
    const { steps, user } = setup(['Mix well.', 'Bake.']);
    await user.type(field(1), '{Enter}', { initialSelectionStart: 4, initialSelectionEnd: 4 });
    expect(steps()).toEqual(['Mix ', 'well.', 'Bake.']);
    await user.keyboard('{Backspace}');
    expect(steps()).toEqual(['Mix well.', 'Bake.']);
    expect(document.activeElement).toBe(field(1));
    expect(field(1).selectionStart).toBe(4);
  });

  it('leaves Backspace alone inside a step and at the very first', async () => {
    const { steps, user } = setup(['A.', 'B.']);
    await user.type(field(2), '{Backspace}');
    expect(steps()).toEqual(['A.', 'B']);
    await user.type(field(1), '{Backspace}', { initialSelectionStart: 0, initialSelectionEnd: 0 });
    expect(steps()).toEqual(['A.', 'B']);
  });

  it('makes a step of each pasted line', async () => {
    const { steps, user } = setup(['A.', 'B.']);
    await user.click(field(2));
    field(2).setSelectionRange(2, 2);
    await user.paste('X\n\nY');
    expect(steps()).toEqual(['A.', 'B.X', 'Y']);
    expect(document.activeElement).toBe(field(3));
    expect(field(3).selectionStart).toBe(1);
  });

  it('adds a step exactly where it is asked for', async () => {
    const { steps, user } = setup(['A.', 'B.']);
    await user.click(screen.getAllByRole('button', { name: 'Add a step here' })[0]);
    expect(steps()).toEqual(['A.', '', 'B.']);
    expect(document.activeElement).toBe(field(2));
  });

  it('moves a step from its menu, as far as the list goes', async () => {
    const { steps, user } = setup(['A.', 'B.']);
    await user.click(screen.getByRole('button', { name: 'Options for step 1' }));
    expect((screen.getByRole('menuitem', { name: 'Move up' }) as HTMLButtonElement).disabled).toBe(true);
    await user.click(screen.getByRole('menuitem', { name: 'Move down' }));
    expect(steps()).toEqual(['B.', 'A.']);
  });

  it('keeps a field to write in when the only step is deleted', async () => {
    const { steps, user } = setup(['A.']);
    await user.click(screen.getByRole('button', { name: 'Options for step 1' }));
    await user.click(screen.getByRole('menuitem', { name: 'Delete' }));
    expect(steps()).toEqual(['']);
    expect(field(1).value).toBe('');
  });

  it('says what is wrong under the steps', () => {
    setup([''], { error: 'Add at least one step.' });
    expect(screen.getByRole('alert').textContent).toBe('Add at least one step.');
  });

  it('lets only the words be changed in a translation', async () => {
    const { steps, user } = setup(['A.', 'B.'], { fixed: true });
    expect(screen.queryByRole('button')).toBeNull();
    await user.type(field(1), '{Enter}!');
    expect(steps()).toEqual(['A.!', 'B.']);
    await user.type(field(2), '{Backspace}', { initialSelectionStart: 0, initialSelectionEnd: 0 });
    expect(steps()).toEqual(['A.!', 'B.']);
    fireEvent.change(field(2), { target: { value: 'B.\nC.' } });
    expect(steps()).toEqual(['A.!', 'B. C.']);
  });
});
