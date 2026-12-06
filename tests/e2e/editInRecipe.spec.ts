import { test, expect, type Page } from '@playwright/test';
import { installMockBackend } from './support/mockBackend';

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
  page.locator('[data-slot="dialog-content"]').filter({ hasText: 'Missing something? Only have it frozen?' });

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
