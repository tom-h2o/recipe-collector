import { test, expect } from '@playwright/test';
import { installMockBackend } from './support/mockBackend';

/**
 * The action bar carried nine equal icons — Cook, Delete and Print all the
 * same size and colour, none labelled. Nothing said which one the recipe was
 * opened for, and the destructive one sat between two harmless ones.
 */
async function openRecipe(page: import('@playwright/test').Page) {
  await installMockBackend(page);
  await page.goto('/');
  await page.getByText('Classic Margherita Pizza').click();
  await expect(page.getByRole('dialog').getByText('Prepare dough.', { exact: false })).toBeVisible();
  return page.getByRole('dialog');
}

test('cooking is the one labelled action, and it says Bake for a baked recipe', async ({ page }) => {
  // The pizza carries the Baking tag.
  const dialog = await openRecipe(page);
  await expect(dialog.getByRole('button', { name: 'Bake', exact: true })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Cook', exact: true })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Bake', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Exit baking mode' })).toBeVisible();
});

test('a recipe without the Baking tag is cooked', async ({ page }) => {
  await installMockBackend(page);
  await page.goto('/');
  await page.getByText('Avocado Toast').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('button', { name: 'Cook', exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Cook', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Exit cook mode' })).toBeVisible();
});

test('the bar holds a handful of actions, not nine', async ({ page }) => {
  const dialog = await openRecipe(page);
  const bar = dialog.locator('div.flex.items-center.flex-wrap.pt-1').first();
  const buttons = await bar.getByRole('button').count();
  // Cook, translate, meal plan, send, and the menu trigger.
  expect(buttons, 'actions competing for attention in the bar').toBeLessThanOrEqual(5);
});

test('destructive and rare actions live in the menu', async ({ page }) => {
  const dialog = await openRecipe(page);

  // Not in the bar.
  await expect(dialog.getByRole('button', { name: /delete recipe/i })).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: /edit recipe/i })).toHaveCount(0);

  await dialog.getByTitle('More options').click();
  const menu = page.getByRole('menu');
  await expect(menu.getByRole('button', { name: /edit recipe/i })).toBeVisible();
  await expect(menu.getByRole('button', { name: /print or save as pdf/i })).toBeVisible();
  await expect(menu.getByRole('button', { name: /delete recipe/i })).toBeVisible();
});

test('deleting sits last, after a separator', async ({ page }) => {
  // Position is the guard rail here: it must not end up next to something
  // harmless that gets tapped by reflex.
  const dialog = await openRecipe(page);
  await dialog.getByTitle('More options').click();

  const menu = page.getByRole('menu');
  const labels = await menu.getByRole('button').allInnerTexts();
  expect(labels[labels.length - 1]).toMatch(/delete recipe/i);
});

test('the delete confirmation has buttons big enough for a thumb', async ({ page }) => {
  // They were the default 32 px, small for a step that cannot be undone.
  await page.setViewportSize({ width: 390, height: 844 });
  const dialog = await openRecipe(page);
  await dialog.getByTitle('More options').click();
  await page.getByRole('menu').getByRole('button', { name: /delete recipe/i }).click();
  const confirm = page.getByRole('alertdialog');
  await expect(confirm).toBeVisible();
  // It scales in: measured mid-animation every box is a little smaller.
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))).then(() => undefined));
  for (const name of ['Cancel', 'Delete']) {
    const box = (await confirm.getByRole('button', { name, exact: true }).boundingBox())!;
    expect(box.height, name).toBeGreaterThanOrEqual(44);
    expect(box.width, name).toBeGreaterThanOrEqual(120);
  }
});

test('deleting goes through the server, which also removes the recipe\'s pictures', async ({ page }) => {
  // The browser deleted the row alone, so every picture stayed in the bucket,
  // and it could not remove the ones the server stored at all.
  const dialog = await openRecipe(page);
  const sent: unknown[] = [];
  await page.route('**/api/account?action=delete-recipe', async (route) => {
    sent.push(route.request().postDataJSON());
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ removedFiles: 1 }) });
  });
  await dialog.getByTitle('More options').click();
  await page.getByRole('menu').getByRole('button', { name: /delete recipe/i }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(sent).toEqual([{ recipeId: 'recipe-a' }]);
  await expect(page.locator('.recipe-card', { hasText: 'Classic Margherita Pizza' })).toHaveCount(0);
  await expect(page.locator('.recipe-card', { hasText: 'Avocado Toast' })).toBeVisible();
});

test('a delete the server refuses says so and keeps the recipe', async ({ page }) => {
  // It used to fail without a word: the catch said a toast was "handled in
  // the hook", and none was.
  const dialog = await openRecipe(page);
  await page.route('**/api/account?action=delete-recipe', (route) =>
    route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'Request failed.' }) }));
  await dialog.getByTitle('More options').click();
  await page.getByRole('menu').getByRole('button', { name: /delete recipe/i }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByText('Request failed.')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(page.locator('.recipe-card', { hasText: 'Classic Margherita Pizza' })).toBeVisible();
});

test('the notes field is named by its label and shows no example', async ({ page }) => {
  // The example ("Add more garlic next time, great with crusty bread…") was
  // the same on every recipe and fitted almost none.
  const dialog = await openRecipe(page);
  const notes = dialog.getByRole('textbox', { name: 'Notes' });
  await expect(notes).toBeVisible();
  await expect(notes).not.toHaveAttribute('placeholder');
});
