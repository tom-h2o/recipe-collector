import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { IngredientRowsEditor } from '@/components/IngredientRowsEditor';
import type { Ingredient } from '@/types';

const FLOUR: Ingredient = { amount: '200g', name: 'flour', details: 'sifted', group: 'Dough' };
const SALT: Ingredient = { amount: '1 tsp', name: 'salt', details: '' };

function setup(initial: Ingredient[], fixedRows = false) {
  const seen = vi.fn();
  function Host() {
    const [ingredients, setIngredients] = useState(initial);
    seen(ingredients);
    return <IngredientRowsEditor ingredients={ingredients} onChange={setIngredients} fixedRows={fixedRows} />;
  }
  render(<Host />);
  return { rows: () => seen.mock.lastCall![0] as Ingredient[], user: userEvent.setup() };
}

describe('IngredientRowsEditor', () => {
  it('moves an ingredient with everything that belongs to it', async () => {
    const { rows, user } = setup([FLOUR, SALT]);
    await user.click(screen.getByRole('button', { name: 'Options for ingredient 1' }));
    await user.click(screen.getByRole('menuitem', { name: 'Move down' }));
    expect(rows()).toEqual([SALT, FLOUR]);
  });

  it('deletes the ingredient whose menu it is', async () => {
    const { rows, user } = setup([FLOUR, SALT]);
    await user.click(screen.getByRole('button', { name: 'Options for ingredient 1' }));
    await user.click(screen.getByRole('menuitem', { name: 'Delete' }));
    expect(rows()).toEqual([SALT]);
  });

  it('adds one at the end, in the part of the last, ready to type its amount', async () => {
    const { rows, user } = setup([SALT, FLOUR]);
    await user.click(screen.getByRole('button', { name: 'Add ingredient' }));
    expect(rows()[2]).toEqual({ amount: '', name: '', details: '', group: 'Dough' });
    expect(document.activeElement).toBe(screen.getByLabelText('Amount for ingredient 3'));
  });

  it('starts an empty list', async () => {
    const { rows, user } = setup([]);
    await user.click(screen.getByRole('button', { name: 'Add first ingredient' }));
    expect(rows()).toEqual([{ amount: '', name: '', details: '' }]);
  });

  it('changes words only in a translation', async () => {
    const { rows, user } = setup([FLOUR], true);
    expect(screen.queryByRole('button')).toBeNull();
    await user.type(screen.getByPlaceholderText('ingredient'), ' 550');
    expect(rows()[0].name).toBe('flour 550');
  });
});
