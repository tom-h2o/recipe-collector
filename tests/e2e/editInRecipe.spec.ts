import { test, expect, type Page } from '@playwright/test';
import { MOCK_RECIPES, MOCK_USER, installMockBackend } from './support/mockBackend';

/**
 * Editing a recipe from the open recipe (⋯ → Edit recipe).
 *
 * It used to close the recipe first and open the form on its own, so whether
 * the form was cancelled, saved or closed with Escape, the person was back in
 * the recipe list rather than in the recipe. The form is now nested inside
 * the recipe, like the send form (sendRecipe.spec.ts).
 */

/**
 * The recipe itself, by its element and a line only it shows: while the form
 * is on top the recipe is rightly hidden from assistive technology, so not by
 * role, and the form shows the steps' text too.
 */
const recipe = (page: Page) =>
  page.locator('[data-slot="dialog-content"]').filter({ hasText: 'The AI knows this recipe.' });

async function openEdit(page: Page) {
  await installMockBackend(page);
  await page.goto('/');
  await page.getByText('Classic Margherita Pizza').first().click();
  await expect(recipe(page)).toBeVisible();
  await page.getByTitle('More options').click();
  await page.getByRole('button', { name: 'Edit recipe' }).click();
  await expect(page.getByLabel('Title')).toBeVisible();
}

test('the recipe stays open under the form', async ({ page }) => {
  await openEdit(page);
  await expect(recipe(page)).toBeVisible();
  await expect(page.getByLabel('Title')).toHaveValue('Classic Margherita Pizza');
});

test('Escape closes the form and leaves the recipe open', async ({ page }) => {
  await openEdit(page);
  await page.keyboard.press('Escape');
  await expect(page.getByLabel('Title')).toBeHidden();
  await expect(recipe(page)).toBeVisible();
});

test('saving comes back to the recipe, showing the change', async ({ page }) => {
  await openEdit(page);
  await page.getByLabel('Title').fill('Margherita, the Neapolitan way');
  await page.getByRole('button', { name: 'Update Recipe' }).click();
  await expect(page.getByLabel('Title')).toBeHidden();
  await expect(recipe(page)).toBeVisible();
  await expect(recipe(page).getByRole('heading', { name: 'Margherita, the Neapolitan way' })).toBeVisible();
  // And it is the recipe again for assistive technology: its own buttons answer.
  await expect(recipe(page).getByRole('button', { name: 'Bake', exact: true })).toBeVisible();
});

/**
 * Every cover is one of the recipe's photos (migration 0096). The form used to
 * add the cover's address to the photos on every save, edits included, so a
 * recipe whose cover was already among them got it a second time.
 */
test.describe('the cover among the photos', () => {
  const COVER = 'https://img.test/pizza.jpg';

  /**
   * recipes as the mock answers them, with `recipe` in place of the pizza; and
   * recipe_images, answered from `rows` and every write to it recorded.
   */
  async function routeGallery(page: Page, { recipe: pizza, rows, created }: {
    recipe: Record<string, unknown>;
    rows: Record<string, unknown>[];
    created?: Record<string, unknown>;
  }) {
    const reads: string[] = [];
    const inserts: Record<string, unknown>[] = [];
    await page.route('https://img.test/**', (route) => route.fulfill({ status: 404, body: '' }));
    await page.route('**/rest/v1/recipes?**', async (route) => {
      // A new recipe is read back as one row (.single()).
      const body = route.request().method() === 'POST' && created ? created : [pizza, ...MOCK_RECIPES.slice(1)];
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    });
    await page.route('**/rest/v1/recipe_images**', async (route) => {
      const request = route.request();
      if (request.method() === 'POST') {
        inserts.push(...[request.postDataJSON()].flat());
        await route.fulfill({ status: 201, contentType: 'application/json', body: '[]' });
        return;
      }
      reads.push(decodeURIComponent(request.url()));
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rows) });
    });
    return { reads, inserts };
  }

  test('editing a recipe whose cover is one of its photos adds it no second time', async ({ page }) => {
    await installMockBackend(page);
    const { reads, inserts } = await routeGallery(page, {
      recipe: { ...MOCK_RECIPES[0], image_url: COVER },
      rows: [{ id: 'img-1', recipe_id: 'recipe-a', user_id: MOCK_USER.id, url: COVER, storage_path: null, source: 'website', sort_order: 0, created_at: new Date().toISOString() }],
    });
    await page.goto('/');
    await page.getByText('Classic Margherita Pizza').first().click();
    await expect(recipe(page)).toBeVisible();
    await page.getByTitle('More options').click();
    await page.getByRole('button', { name: 'Edit recipe' }).click();
    await expect(page.locator('#image')).toHaveValue(COVER);

    await page.getByLabel('Title').fill('Margherita, the Neapolitan way');
    await page.getByRole('button', { name: 'Update Recipe' }).click();
    await expect(page.getByLabel('Title')).toBeHidden();
    // It looked for the cover among the photos, found it, and wrote nothing.
    expect(inserts).toEqual([]);
    expect(reads.some((url) => url.includes('recipe_id=eq.recipe-a') && url.includes(`url=eq.${COVER}`))).toBe(true);
  });

  test('a new recipe saved with a picture address keeps it among its photos', async ({ page }) => {
    const TYPED = 'https://img.test/plum-cake.jpg';
    await installMockBackend(page);
    const { inserts } = await routeGallery(page, {
      recipe: MOCK_RECIPES[0],
      rows: [],
      created: { ...MOCK_RECIPES[0], id: 'recipe-new', title: 'Plum cake', image_url: TYPED, tags: [], nutrition: null },
    });
    await page.goto('/');
    await page.getByRole('button', { name: /add recipe/i }).click();
    await page.getByRole('button', { name: /^Enter it manually/ }).click();
    await page.getByLabel('Title').fill('Plum cake');
    await page.getByLabel('Step 1', { exact: true }).fill('Bake.');
    await page.locator('#image').fill(TYPED);
    await page.getByRole('button', { name: 'Save Recipe' }).click();
    await expect(page.getByLabel('Title')).toBeHidden();
    expect(inserts).toEqual([expect.objectContaining({
      recipe_id: 'recipe-new', user_id: MOCK_USER.id, url: TYPED, storage_path: null, source: 'website', sort_order: 0,
    })]);
  });
});

/** "n" opens the form for a new recipe, but not from inside another one: it emptied the editor. */
test('the n key leaves an open editor alone', async ({ page }) => {
  await openEdit(page);
  await page.getByLabel('Title').fill('Half written');
  await page.getByRole('button', { name: 'Update Recipe' }).focus();
  await page.keyboard.press('n');
  await expect(page.getByLabel('Title')).toHaveValue('Half written');
  await expect(page.getByRole('heading', { name: 'Add a recipe' })).toHaveCount(0);

  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(recipe(page)).toBeHidden();
  await page.keyboard.press('n');
  await expect(page.getByRole('heading', { name: 'Add a recipe' })).toBeVisible();
});

/** The plan holds a copy of each recipe: opened from there after an edit, the old text came back, and saving it again kept it. */
test('a recipe edited in the list opens as it is now from the planner', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 1000 });
  await installMockBackend(page);
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  await page.route('**/rest/v1/meal_plan*', (route) => route.request().method() === 'GET'
    ? route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([
      { id: 'p1', date: today, meal_type: 'Dinner', recipe_id: 'recipe-a', recipe: MOCK_RECIPES[0], servings: null, in_shopping: true, user_id: MOCK_USER.id },
    ]) })
    : route.fallback());
  await page.goto('/');
  await page.getByText('Classic Margherita Pizza').first().click();
  await page.getByTitle('More options').click();
  await page.getByRole('button', { name: 'Edit recipe' }).click();
  await page.getByLabel('Title').fill('Margherita, the Neapolitan way');
  await page.getByRole('button', { name: 'Update Recipe' }).click();
  await expect(recipe(page).getByRole('heading', { name: 'Margherita, the Neapolitan way' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(recipe(page)).toBeHidden();

  await page.getByRole('button', { name: 'Planner' }).filter({ visible: true }).first().click();
  const planned = page.locator('[data-plan-entry="p1"]');
  await expect(planned).toContainText('Margherita, the Neapolitan way');
  await planned.getByRole('button').first().click();
  await expect(recipe(page).getByRole('heading', { name: 'Margherita, the Neapolitan way' })).toBeVisible();
  await page.getByTitle('More options').click();
  await page.getByRole('button', { name: 'Edit recipe' }).click();
  await expect(page.getByLabel('Title')).toHaveValue('Margherita, the Neapolitan way');
});
