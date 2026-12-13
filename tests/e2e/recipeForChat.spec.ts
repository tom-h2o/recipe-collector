import { test, expect, type Page } from '@playwright/test';
import { installMockBackend, MOCK_RECIPES } from './support/mockBackend';

/**
 * ⋯ → Copy for an AI chat: the recipe as text to paste into Claude or another
 * assistant, to talk about it while cooking. It must be what the screen shows.
 */
async function openPizza(page: Page) {
  await installMockBackend(page);
  await page.goto('/');
  await page.getByText('Classic Margherita Pizza').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  return dialog;
}

async function copyForChat(page: Page) {
  await page.getByRole('dialog').getByTitle('More options').click();
  const menu = page.getByRole('menu');
  // Right under printing: both hand the recipe on as it is shown.
  const labels = await menu.getByRole('button').allInnerTexts();
  const print = labels.findIndex((l) => /print or save as pdf/i.test(l));
  expect(labels[print + 1]).toMatch(/copy for an ai chat/i);
  await menu.getByRole('button', { name: /copy for an ai chat/i }).click();
}

test('copies the recipe as shown, scaled, with a note to the assistant', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const dialog = await openPizza(page);
  await dialog.getByRole('button', { name: 'Increase servings' }).click();
  await expect(dialog.getByText('450g')).toBeVisible();

  await copyForChat(page);
  await expect(page.getByText('Copied. Paste it into your AI chat.')).toBeVisible();
  await expect(page.getByRole('menu')).toHaveCount(0);

  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text.startsWith("I'm cooking this recipe right now")).toBe(true);
  expect(text).toContain('Classic Margherita Pizza');
  expect(text).toContain('Serves 3');
  expect(text).toContain('- 450g flour, type 00');
  expect(text).toContain('1. Prepare dough.');
  // Not needed to cook, and long to listen to.
  expect(text).not.toContain('Calories');
  expect(text).not.toContain('Vegetarian');
});

test('says so when the browser does not allow copying', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: () => Promise.reject(new DOMException('Denied', 'NotAllowedError')) },
    });
  });
  await openPizza(page);
  await copyForChat(page);
  await expect(page.getByText('Could not copy. Your browser did not allow it.')).toBeVisible();
  await expect(page.getByText('Copied. Paste it into your AI chat.')).toHaveCount(0);
});

test('says so where there is no clipboard at all', async ({ page }) => {
  // An address that is not https (a phone opening the dev server) has none.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
  });
  await openPizza(page);
  await copyForChat(page);
  await expect(page.getByText('Could not copy. Your browser did not allow it.')).toBeVisible();
});

test('copies the translation that is shown, and no description it does not show', async ({ page, context }) => {
  // A translation stored before descriptions were required has none, and the
  // recipe then shows none; the copy must not bring back the original's.
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await installMockBackend(page);
  await page.route('**/rest/v1/recipes**', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify(MOCK_RECIPES.map((r) => r.id === 'recipe-a' ? { ...r, preferred_language: 'de' } : r)),
  }));
  await page.route('**/rest/v1/recipe_translations**', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify([{
      recipe_id: 'recipe-a',
      language_code: 'de',
      title: 'Klassische Pizza Margherita',
      description: null,
      instructions: 'Teig vorbereiten.',
      ingredients: [
        { amount: '300g', name: 'Mehl', details: '' },
        { amount: '200g', name: 'Mozzarella', details: '' },
        { amount: '1 Dose', name: 'Tomaten', details: '' },
      ],
    }]),
  }));
  await page.goto('/');
  await page.locator('[role="button"], article, div').filter({ hasText: /Margherita/ }).last().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Klassische Pizza Margherita' })).toBeVisible();
  await expect(dialog.getByText('Simple and authentic Neapolitan pizza')).toHaveCount(0);

  await copyForChat(page);
  await expect(page.getByText('Copied. Paste it into your AI chat.')).toBeVisible();
  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text).toContain('Klassische Pizza Margherita');
  expect(text).toContain('- 300g Mehl');
  expect(text).toContain('1. Teig vorbereiten.');
  expect(text).not.toContain('Simple and authentic Neapolitan pizza');
});

test('copies temperatures in the unit chosen in Settings', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await installMockBackend(page);
  await page.route('**/rest/v1/settings*', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify(route.request().url().includes('id=eq.1') ? { gemini_model: 'claude-sonnet-5-5', task_models: {} } : { temperature_unit: 'F' }),
  }));
  const pizza = { ...MOCK_RECIPES[0], instructions: 'Prepare dough.\nBake at 200 °C for 12 minutes.' };
  await page.route('**/rest/v1/recipes?*', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([pizza]) }));
  await page.goto('/');
  await page.getByText('Classic Margherita Pizza').click();
  await expect(page.getByRole('dialog').getByText('Bake at 392°F for 12 minutes.')).toBeVisible();

  await copyForChat(page);
  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text).toContain('2. Bake at 392°F for 12 minutes.');
  expect(text).not.toContain('°C');
});
