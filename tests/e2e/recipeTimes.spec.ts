import { test, expect, type Page } from '@playwright/test';
import { installMockBackend, MOCK_RECIPES } from './support/mockBackend';

/**
 * The second of a recipe's two times (`cook_time_mins`: on the heat or in the
 * oven) is "Bake" for a recipe tagged Baking and "Cook" for anything else, in
 * the recipe, on paper and in the editor. It was "Cook" for every recipe,
 * which German showed as "Garen", even on a marble cake; and the editor and
 * the printed sheet each called it something else.
 */

const CAKE = {
  ...MOCK_RECIPES[0],
  id: 'recipe-cake',
  title: 'Marmorkuchen',
  tags: ['Baking', 'Dessert'],
  prep_time_mins: 20,
  cook_time_mins: 45,
};

const STEW = {
  ...MOCK_RECIPES[1],
  id: 'recipe-stew',
  title: 'Linseneintopf',
  tags: ['Dinner'],
  prep_time_mins: 15,
  cook_time_mins: 40,
};

async function open(page: Page, recipe: typeof CAKE | typeof STEW) {
  await installMockBackend(page);
  await page.route('**/rest/v1/recipes?*', (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([CAKE, STEW]) });
  });
  await page.goto('/');
  await page.locator('.recipe-card', { hasText: recipe.title }).getByText(recipe.title).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: recipe.title })).toBeVisible();
  return dialog;
}

test('a cake says Bake, in the recipe, on paper and in the editor', async ({ page }) => {
  const dialog = await open(page, CAKE);
  await expect(dialog).toContainText('Prep 20m·Bake 45m');
  await expect(page.locator('.print-sheet-meta')).toContainText('Prep 20 min · Bake 45 min · Total 65 min');

  await dialog.getByTitle('More options').click();
  await page.getByRole('button', { name: 'Edit recipe' }).click();
  await expect(page.getByLabel(/^Bake/)).toHaveValue('45');
});

test('anything else says Cook', async ({ page }) => {
  const dialog = await open(page, STEW);
  await expect(dialog).toContainText('Prep 15m·Cook 40m');
  await expect(page.locator('.print-sheet-meta')).toContainText('Prep 15 min · Cook 40 min');

  await dialog.getByTitle('More options').click();
  await page.getByRole('button', { name: 'Edit recipe' }).click();
  await expect(page.getByLabel(/^Cook/)).toHaveValue('40');
});

test('a new recipe, which has no tags yet, names both', async ({ page }) => {
  await installMockBackend(page);
  await page.goto('/');
  await page.getByRole('button', { name: /add recipe/i }).click();
  await page.getByRole('button', { name: /^Enter it manually/ }).click();
  await expect(page.getByLabel(/^Cook or bake/)).toHaveValue('');
});

test.describe('in German', () => {
  test.use({ locale: 'de-DE' });

  test('Backen for a cake, Kochen for anything else, and never Garen', async ({ page }) => {
    let dialog = await open(page, CAKE);
    await expect(dialog).toContainText('Vorbereitung 20 Min.·Backen 45 Min.');
    await expect(page.locator('.print-sheet-meta')).toContainText('Backzeit 45 Min.');
    await expect(dialog).not.toContainText('Garen');

    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    dialog = await open(page, STEW);
    await expect(dialog).toContainText('Vorbereitung 15 Min.·Kochen 40 Min.');
    await expect(page.locator('.print-sheet-meta')).toContainText('Kochzeit 40 Min.');
  });
});
