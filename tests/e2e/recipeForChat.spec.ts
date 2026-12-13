import { test, expect, type Page } from '@playwright/test';
import { installMockBackend } from './support/mockBackend';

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
