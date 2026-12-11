import { test, expect, type Page } from '@playwright/test';
import { installMockBackend, MOCK_RECIPES } from './support/mockBackend';

/**
 * What a recipe's number counts (migration 0088): servings, pieces, a loaf, a
 * cake, a tray or jars. Cookies used to say "50 servings" and their nutrition
 * "per serving"; a banana bread had ten servings or none.
 */

const COOKIES = {
  ...MOCK_RECIPES[0],
  id: 'recipe-cookies',
  title: 'Franzbrötchen Plätzchen',
  servings: 50,
  original_servings: 50,
  yield_unit: 'pieces',
  tags: ['Baking', 'Dessert'],
  nutrition: { calories: 90, protein_g: 1, carbs_g: 12, fat_g: 4, fiber_g: 0 },
};

/** The recipe list with the cookies first; a PATCH is answered and kept. */
async function withCookies(page: Page) {
  const patches: Record<string, unknown>[] = [];
  await installMockBackend(page);
  await page.route('**/rest/v1/recipes*', async (route) => {
    const request = route.request();
    if (request.method() === 'PATCH') patches.push(request.postDataJSON());
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([COOKIES, ...MOCK_RECIPES]) });
  });
  await page.goto('/');
  return patches;
}

const openRecipe = (page: Page) => page.locator('[data-slot="dialog-content"]').filter({ hasText: 'The AI knows this recipe.' });

test('the card, the recipe and its nutrition say pieces, not servings', async ({ page }) => {
  await withCookies(page);
  const card = page.locator('[data-pressable="surface"]').filter({ hasText: 'Franzbrötchen Plätzchen' }).first();
  await expect(card).toContainText('50 pcs');
  await expect(card).not.toContainText('Serves');

  await card.click();
  const recipe = openRecipe(page);
  await expect(recipe).toBeVisible();
  await expect(recipe.getByText('pieces', { exact: true })).toBeVisible();
  await expect(recipe.getByText('Per piece')).toBeVisible();
  await expect(recipe.getByText('Per serving')).toHaveCount(0);

  // Scaling counts pieces too.
  await recipe.getByRole('button', { name: 'Decrease servings' }).click();
  await expect(recipe.getByText('pieces (original: 50)')).toBeVisible();
});

test('the editor sets what the number counts, and the recipe scales from the new number', async ({ page }) => {
  const patches = await withCookies(page);
  await page.getByText('Classic Margherita Pizza').first().click();
  const recipe = openRecipe(page);
  await expect(recipe).toBeVisible();
  await expect(recipe.getByText('Per serving')).toBeVisible();

  await page.getByTitle('More options').click();
  await page.getByRole('button', { name: 'Edit recipe' }).click();
  const unit = page.getByLabel('What the number counts');
  await expect(unit).toHaveValue('servings');
  await page.getByLabel('Makes').fill('1');
  await unit.selectOption('tray');
  await page.getByRole('button', { name: 'Update Recipe' }).click();
  await expect(page.getByLabel('Title')).toBeHidden();

  expect(patches.at(-1)).toMatchObject({ servings: 1, original_servings: 1, yield_unit: 'tray' });
  await expect(recipe.getByText('tray', { exact: true })).toBeVisible();
  await expect(recipe.getByText('Per tray')).toBeVisible();
  // The number on screen is the new one, not the one it was read with.
  await expect(recipe.getByText('(original:')).toHaveCount(0);
});

test('a German reader sees Stück, on screen and on the printed sheet', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('sk-language', 'de'));
  await withCookies(page);
  const card = page.locator('[data-pressable="surface"]').filter({ hasText: 'Franzbrötchen Plätzchen' }).first();
  await expect(card).toContainText('50 Stk.');
  await card.click();
  await expect(page.getByText('Pro Stück', { exact: true })).toBeVisible();
  await expect(page.locator('.print-sheet')).toContainText('Ergibt 50 Stück');
  await expect(page.locator('.print-sheet')).toContainText('Nährwerte pro Stück');
});
