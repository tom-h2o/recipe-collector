import { test, expect, type Page, type Request } from '@playwright/test';
import { installMockBackend, MOCK_RECIPES } from './support/mockBackend';

/**
 * A translation could be deleted and made again, never corrected: "No Butter,
 * No Chicken" came back as "Kein Butter, kein Huhn", and Edit recipe opened
 * only the English original. Edit now takes the language on screen (0099).
 */

const GERMAN = {
  id: 't-de',
  recipe_id: 'recipe-a',
  language_code: 'de',
  title: 'Klassische Pizza Margherita',
  description: 'Einfache Pizza.',
  instructions: 'Teig vorbereiten.\nBacken.',
  ingredients: [
    { amount: '300g', name: 'Mehl', details: '' },
    { amount: '200g', name: 'Mozzarella', details: '' },
    { amount: '1 Dose', name: 'Tomaten', details: '' },
  ],
};

/** The pizza, shown in German, over a table that stores an update unless told to refuse it. */
async function pizzaInGerman(page: Page, { refuse = false } = {}) {
  await installMockBackend(page);
  await page.route('**/rest/v1/recipes**', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify(MOCK_RECIPES.map((r) => r.id === 'recipe-a' ? { ...r, preferred_language: 'de' } : r)),
  }));
  let row = { ...GERMAN };
  const patches: Request[] = [];
  await page.route('**/rest/v1/recipe_translations**', async (route) => {
    if (route.request().method() === 'PATCH') {
      patches.push(route.request());
      if (refuse) return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
      row = { ...row, ...route.request().postDataJSON() };
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([row]) });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([row]) });
  });
  await page.goto('/');
  // The card shows the translated title too.
  await page.locator('.recipe-card').filter({ hasText: /Margherita/ }).click();
  await expect(page.getByRole('dialog').getByRole('heading', { name: 'Klassische Pizza Margherita' })).toBeVisible();
  return patches;
}

async function openTranslationEditor(page: Page) {
  await page.getByRole('dialog').getByTitle('More options').click();
  await page.getByRole('button', { name: 'Edit translation' }).click();
  const editor = page.getByRole('dialog', { name: 'Edit translation' });
  await expect(editor).toBeVisible();
  return editor;
}

test('the translation on screen is edited, and the recipe shows the correction', async ({ page }) => {
  const patches = await pizzaInGerman(page);
  const editor = await openTranslationEditor(page);

  await expect(editor.getByText('You are editing the German translation.')).toBeVisible();
  await expect(editor.getByLabel('Title')).toHaveValue('Klassische Pizza Margherita');
  await expect(editor.getByLabel('Step 1', { exact: true })).toHaveValue('Teig vorbereiten.');
  await expect(editor.getByLabel('Step 2', { exact: true })).toHaveValue('Backen.');
  // Nothing that belongs to the recipe itself.
  await expect(editor.getByText('Recipe Image')).toHaveCount(0);
  await expect(editor.getByText('Original Language')).toHaveCount(0);

  // Step n stays step n of the original: nothing here moves, adds or deletes.
  await expect(editor.getByRole('button', { name: /Drag to move|Add a step here|Options for/ })).toHaveCount(0);

  await editor.getByLabel('Title').fill('Pizza Margherita');
  await editor.getByLabel('Step 2', { exact: true }).fill('Knusprig backen.');
  await editor.getByRole('button', { name: 'Save translation' }).click();

  await expect(editor).toHaveCount(0);
  expect(patches).toHaveLength(1);
  const url = new URL(patches[0].url());
  expect(url.searchParams.get('recipe_id')).toBe('eq.recipe-a');
  expect(url.searchParams.get('language_code')).toBe('eq.de');
  expect(patches[0].postDataJSON()).toMatchObject({ title: 'Pizza Margherita', instructions: 'Teig vorbereiten.\nKnusprig backen.' });
  // Still in the recipe, which now shows the corrected title.
  await expect(page.getByRole('dialog').getByRole('heading', { name: 'Pizza Margherita', exact: true })).toBeVisible();

  // The copy kept for the next open is the corrected one too.
  await page.keyboard.press('Escape');
  await expect(page.locator('.recipe-card').filter({ hasText: 'Pizza Margherita' })).toBeVisible();
  await page.locator('.recipe-card').filter({ hasText: /Margherita/ }).click();
  await expect(page.getByRole('dialog').getByRole('heading', { name: 'Pizza Margherita', exact: true })).toBeVisible();
});

test('a refused save is said in the editor, and the text is kept', async ({ page }) => {
  await pizzaInGerman(page, { refuse: true });
  const editor = await openTranslationEditor(page);

  await editor.getByLabel('Title').fill('Pizza Margherita');
  await editor.getByRole('button', { name: 'Save translation' }).click();

  await expect(editor.getByRole('alert')).toHaveText('The translation could not be saved.');
  await expect(editor.getByLabel('Title')).toHaveValue('Pizza Margherita');
});

test('Edit the original opens the recipe editor in its own language', async ({ page }) => {
  await pizzaInGerman(page);
  const editor = await openTranslationEditor(page);

  await editor.getByRole('button', { name: 'Edit the original' }).click();

  await expect(page.getByRole('dialog', { name: 'Edit translation' })).toHaveCount(0);
  const recipeEditor = page.getByRole('dialog', { name: 'Edit recipe' });
  await expect(recipeEditor).toBeVisible();
  await expect(recipeEditor.getByLabel('Title')).toHaveValue('Classic Margherita Pizza');
});

test('a recipe shown in its own language offers Edit recipe as before', async ({ page }) => {
  await installMockBackend(page);
  await page.goto('/');
  await page.getByText('Classic Margherita Pizza').click();
  await page.getByRole('dialog').getByTitle('More options').click();
  await expect(page.getByRole('button', { name: 'Edit recipe' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Edit translation' })).toHaveCount(0);
});
