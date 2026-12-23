import { test, expect, type Page, type Request } from '@playwright/test';
import { installMockBackend, MOCK_RECIPES } from './support/mockBackend';

/**
 * Amounts belong to the recipe, not to a language (migration 0100): the
 * number shown is the original's in every language, an amount changed in a
 * translation changes the recipe, and cups are shown in grams with "≈".
 */

const PIZZA = MOCK_RECIPES.find((r) => r.id === 'recipe-a')!;

/** The pizza with a cup of flour, over a recipes table that records its updates. */
async function pizza(page: Page, { german = null as Record<string, unknown> | null, units = null as string | null } = {}) {
  await installMockBackend(page);
  let recipe = {
    ...PIZZA,
    preferred_language: german ? 'de' : null,
    ingredients: [
      { amount: '2 cups', name: 'flour', details: 'type 00' },
      { amount: '200g', name: 'mozzarella', details: 'torn' },
      { amount: '1 can', name: 'plum tomatoes', details: 'crushed' },
    ],
  };
  const recipePatches: Request[] = [];
  await page.route('**/rest/v1/recipes**', async (route) => {
    if (route.request().method() === 'PATCH') {
      recipePatches.push(route.request());
      recipe = { ...recipe, ...route.request().postDataJSON() };
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([{ id: recipe.id }]) });
    }
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(MOCK_RECIPES.map((r) => (r.id === recipe.id ? recipe : r))),
    });
  });
  if (german) {
    let row = { ...german };
    await page.route('**/rest/v1/recipe_translations**', async (route) => {
      if (route.request().method() === 'PATCH') {
        row = { ...row, ...route.request().postDataJSON() };
      }
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([row]) });
    });
  }
  if (units) {
    await page.route((url) => url.pathname.endsWith('/rest/v1/settings'), (route) => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ temperature_unit: 'C', unit_system: units, sketch_style: null, gemini_model: null, task_models: {} }),
    }));
  }
  await page.goto('/');
  await page.locator('.recipe-card').filter({ hasText: /Margherita/ }).click();
  return { recipePatches };
}

const firstAmount = (page: Page) => page.getByRole('dialog').locator('table tr').first().locator('td').first();

test('cups of flour are shown in grams, with the amount as written underneath', async ({ page }) => {
  await pizza(page);
  await expect(firstAmount(page)).toContainText('≈ 250 g');
  await expect(firstAmount(page).locator('[data-as-written]')).toHaveText('2 cups');
  // A can is a can.
  await expect(page.getByRole('dialog').locator('table tr').nth(2).locator('td').first()).toHaveText('1 can');
});

test('as in the recipe, cups stay cups', async ({ page }) => {
  await pizza(page, { units: 'original' });
  await expect(firstAmount(page)).toHaveText('2 cups');
});

const GERMAN = {
  id: 't-de',
  recipe_id: 'recipe-a',
  language_code: 'de',
  title: 'Klassische Pizza Margherita',
  description: 'Einfache Pizza.',
  instructions: 'Teig vorbereiten.\nBacken.',
  ingredients: [
    { amount: '2 Tassen', name: 'Mehl', details: 'Typ 00' },
    // Stored before the original was changed to 200g.
    { amount: '250 g', name: 'Mozzarella', details: 'gezupft' },
    { amount: '1 Dose', name: 'geschälte Tomaten', details: 'zerdrückt' },
  ],
};

test('a translation shows the original\'s number in its own words', async ({ page }) => {
  await pizza(page, { german: GERMAN });
  await expect(page.getByRole('dialog').getByRole('heading', { name: 'Klassische Pizza Margherita' })).toBeVisible();
  await expect(firstAmount(page).locator('[data-as-written]')).toHaveText('2 Tassen');
  const rows = page.getByRole('dialog').locator('table tr');
  await expect(rows.nth(1).locator('td').first()).toHaveText('200g');
  await expect(rows.nth(2).locator('td').first()).toHaveText('1 Dose');
});

test('an amount changed in the translation changes the recipe itself', async ({ page }) => {
  const { recipePatches } = await pizza(page, { german: GERMAN });
  await page.getByRole('dialog').getByTitle('More options').click();
  await page.getByRole('button', { name: 'Edit translation' }).click();
  const editor = page.getByRole('dialog', { name: 'Edit translation' });

  // The editor opens on the amounts as shown, not the stale 250 g.
  await expect(editor.getByLabel('Amount for ingredient 2')).toHaveValue('200g');
  await expect(editor.getByText("Amounts are the recipe's own: a change here applies in every language.")).toBeVisible();
  // Row n is row n of the recipe: no moving, removing or adding rows here.
  await expect(editor.getByRole('button', { name: 'Add ingredient' })).toHaveCount(0);

  await editor.getByLabel('Amount for ingredient 1').fill('1 Tasse');
  await editor.getByRole('button', { name: 'Save translation' }).click();
  await expect(editor).toHaveCount(0);

  expect(recipePatches).toHaveLength(1);
  const written = recipePatches[0].postDataJSON() as { ingredients: { amount: string }[] };
  expect(written.ingredients.map((i) => i.amount)).toEqual(['1 cup', '200g', '1 can']);
  await expect(firstAmount(page)).toContainText('≈ 125 g');
  await expect(firstAmount(page).locator('[data-as-written]')).toHaveText('1 Tasse');
});

test('a row emptied in the translation is not saved, and no amount moves to another ingredient', async ({ page }) => {
  const { recipePatches } = await pizza(page, { german: GERMAN });
  await page.getByRole('dialog').getByTitle('More options').click();
  await page.getByRole('button', { name: 'Edit translation' }).click();
  const editor = page.getByRole('dialog', { name: 'Edit translation' });
  const name = editor.getByLabel('Ingredient 1', { exact: true });
  const before = await name.inputValue();

  await name.fill('');
  await editor.getByRole('button', { name: 'Save translation' }).click();
  await expect(editor.getByRole('alert')).toHaveText('Ingredients and steps cannot be left empty in a translation. To remove one, edit the original.');
  expect(recipePatches).toHaveLength(0);

  await name.fill(before);
  const step = editor.getByLabel('Step 1', { exact: true });
  const text = await step.inputValue();
  await step.fill(' ');
  await editor.getByRole('button', { name: 'Save translation' }).click();
  await expect(editor.getByRole('alert')).toBeVisible();
  await step.fill(text);
  await editor.getByRole('button', { name: 'Save translation' }).click();
  await expect(editor).toHaveCount(0);
  expect(recipePatches).toHaveLength(0);
});
