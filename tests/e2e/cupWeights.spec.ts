import { test, expect, type Page } from '@playwright/test';
import { installMockBackend, MOCK_RECIPES } from './support/mockBackend';
import { openAdmin } from './support/nav';

/**
 * Admin → System → What a cup weighs: the app's own list, to look through and
 * to try a name against, and the button that asks the AI about what recipes
 * read earlier still lack. Opening the card sends nothing.
 */

async function openCard(page: Page, viewport: { width: number; height: number }, language?: 'de') {
  await page.setViewportSize(viewport);
  if (language) await page.addInitScript((l) => localStorage.setItem('sk-language', l), language);
  const bodies: unknown[] = [];
  const answers: { status: number; body: unknown }[] = [];
  await installMockBackend(page);
  await page.route((url) => url.pathname === '/api/account' && url.searchParams.get('action') === 'cup-weights', (route) => {
    bodies.push(route.request().postDataJSON());
    const answer = answers[bodies.length - 1];
    return route.fulfill({ status: answer.status, contentType: 'application/json', body: JSON.stringify(answer.body) });
  });
  await page.route((url) => url.pathname === '/api/account' && url.searchParams.get('tab') === 'health', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ expected_schema: '0100', config: [], reasoning: { since: '2026-12-01T00:00:00Z', usage_available: true, tasks: [] } }) }));
  await page.goto('/');
  await expect(page.getByText('Classic Margherita Pizza').first()).toBeVisible();
  if (language) {
    await page.getByRole('button', { name: /^Kontomenü/ }).click();
    await page.getByRole('button', { name: 'Admin', exact: true }).click();
  } else {
    await openAdmin(page);
  }
  await page.getByRole('tab', { name: 'System' }).click();
  const card = page.getByRole('region', { name: language ? 'Was ein Cup wiegt' : 'What a cup weighs' });
  await expect(card).toBeVisible();
  return { card, bodies, answers };
}

test('the list opens with every weight, and tells what it makes of a name', async ({ page }) => {
  const { card, bodies } = await openCard(page, { width: 1280, height: 900 });
  await expect(card.getByText('Wheat flour')).toHaveCount(0);
  await card.getByRole('button', { name: /Show the list/ }).click();

  await expect(card.getByRole('listitem').filter({ hasText: 'Wheat flour' })).toContainText('125 g');
  const almonds = card.getByRole('listitem').filter({ hasText: 'Almonds' });
  await expect(almonds).toContainText('143 g');
  await expect(almonds).toContainText('sliced 92 g');
  await expect(almonds).toContainText('ground 95 g');
  await expect(card).toContainText('US Department of Agriculture');

  const field = card.getByLabel('Try an ingredient');
  const answer = card.getByTestId('cup-answer');
  await field.fill('gemahlene Mandeln');
  await expect(answer).toHaveText('1 cup ≈ 95 g: Almonds, ground');
  await field.fill('Dinkelmehl');
  await expect(answer).toHaveText('1 cup ≈ 125 g: Wheat flour');
  await field.fill('Hafermilch');
  await expect(answer).toHaveText('1 cup ≈ 240 ml: measured, not weighed');
  await field.fill('red pepper');
  await expect(answer).toHaveText('Not on the list: the AI estimates it.');
  await field.fill('');
  await expect(answer).toHaveText('');
  expect(bodies).toEqual([]);
});

test('"Estimate missing weights" goes on until the last recipe, and says what it found', async ({ page }) => {
  const { card, bodies, answers } = await openCard(page, { width: 1280, height: 900 });
  const NEXT = '33333333-3333-4333-8333-333333333333';
  answers.push(
    { status: 200, body: { total: 54, checked: 30, done: 2, failed: 1, next: NEXT, estimates: [{ name: 'red pepper', details: 'diced', grams: 150 }], updated: [{ id: MOCK_RECIPES[0].id, ingredients: [{ amount: '1 cup', name: 'red pepper', details: 'diced', cup_grams: 150 }] }] } },
    { status: 200, body: { total: 54, checked: 24, done: 1, failed: 0, next: null, estimates: [{ name: 'Spinat', details: '', grams: 30 }], updated: [] } },
  );
  await card.getByRole('button', { name: 'Estimate missing weights' }).click();
  await expect(card.getByRole('status')).toHaveText('Done. 54 recipes checked, 2 weights added. 1 could not be read.');
  expect(bodies).toEqual([{ after: null }, { after: NEXT }]);
  const found = card.getByRole('list', { name: 'Estimated just now' });
  await expect(found.getByRole('listitem')).toHaveText(['red pepper, diced: 150 g', 'Spinat: 30 g']);
  await expect(card.getByRole('button', { name: 'Estimate missing weights' })).toBeEnabled();

  // The recipe in the list behind it has the estimate at once, without a reload.
  await page.getByRole('button', { name: 'Recipes', exact: true }).first().click();
  await page.getByText('Classic Margherita Pizza').first().click();
  const row = page.locator('[data-slot="dialog-content"]').getByRole('row').filter({ hasText: 'red pepper' });
  await expect(row).toContainText('≈ 150 g');
  await expect(row).toContainText('AI estimate');
});

test('says when nothing is missing, and when the server refuses', async ({ page }) => {
  const { card, answers } = await openCard(page, { width: 1280, height: 900 });
  answers.push(
    { status: 200, body: { total: 54, checked: 54, done: 0, failed: 0, next: null, estimates: [], updated: [] } },
    { status: 503, body: { error: 'GEMINI_API_KEY is not configured.' } },
  );
  await card.getByRole('button', { name: 'Estimate missing weights' }).click();
  await expect(card.getByRole('status')).toHaveText('Done. 54 recipes checked, no weight was missing.');
  await card.getByRole('button', { name: 'Estimate missing weights' }).click();
  await expect(card.getByRole('alert')).toHaveText('GEMINI_API_KEY is not configured.');
});

test('in German on a phone, the open list fits the screen', async ({ page }) => {
  const { card } = await openCard(page, { width: 360, height: 780 }, 'de');
  await card.getByRole('button', { name: /Liste anzeigen/ }).click();
  await expect(card.getByRole('listitem').filter({ hasText: 'Mandeln' }).first()).toContainText('gemahlen 95 g');
  // By name, so an ingredient can be found, and a number never parts from its unit.
  const names = await card.getByRole('list').first().getByRole('listitem').evaluateAll((items) => items.map((i) => i.firstElementChild!.firstChild!.textContent!));
  expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, 'de')));
  expect(names.length).toBeGreaterThan(15);
  await expect(card.getByText(/gemahlen 95\u00a0g/).first()).toBeVisible();
  await card.getByLabel('Zutat ausprobieren').fill('Schafskäse');
  await expect(card.getByTestId('cup-answer')).toHaveText('1 Cup ≈ 150 g: Feta, zerbröselt');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});
