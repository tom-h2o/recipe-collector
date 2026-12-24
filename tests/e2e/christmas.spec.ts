import { test, expect, type Page } from '@playwright/test';
import { installMockBackend } from './support/mockBackend';
import { openAccount } from './support/nav';

/**
 * The Christmas mode (src/lib/christmas.ts): from the first Sunday of Advent
 * to 6 January the jar wears a hat, a
 * little snow lies on it and on the name, snow falls once over the recipe list, and
 * the jar in About Speisekammer is a snow globe.
 */
const EVE = new Date(2026, 11, 24, 12);
const hat = (page: Page) => page.getByRole('banner').getByTestId('jar-hat');
// By class, not role: behind an open sheet the header has no roles.
const nameSnow = (page: Page) => page.locator('header .wordmark').evaluate((el) => getComputedStyle(el, '::after').content);
const mood = (page: Page) => page.getByRole('switch', { name: 'Christmas mood' });

async function open(page: Page, at: Date, options = {}) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(at);
  await installMockBackend(page, { christmas: true, ...options });
  await page.goto('/');
  await expect(page.locator('.recipe-card').first()).toBeVisible();
}

test('on Christmas Eve: a hat on the jar, snow over the list that takes no taps', async ({ page }) => {
  await open(page, EVE);
  await expect(hat(page)).toBeVisible();
  await expect(page.getByTestId('snowfall')).toBeAttached();
  await expect(page.getByRole('banner').getByTestId('jar-shoulders')).toBeVisible();
  expect(await nameSnow(page)).toBe('""');
  expect((await page.request.get('/wordmark-snow.svg')).headers()['content-type']).toContain('svg');

  // The hat stays on the screen, and the falling snow does not widen the page.
  const box = (await hat(page).boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);

  // A tap goes through the snow to the card.
  await page.getByText('Classic Margherita Pizza').first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('the snow stops by itself, and does not start again on coming back to the list', async ({ page }) => {
  // A clock that runs, so the half minute can be skipped.
  await page.clock.install({ time: EVE });
  await page.setViewportSize({ width: 390, height: 844 });
  await installMockBackend(page, { christmas: true });
  await page.goto('/');
  await expect(page.getByTestId('snowfall')).toBeAttached();
  await page.clock.runFor(15_000);
  await expect(page.getByTestId('snowfall')).toBeAttached();
  await page.clock.runFor(17_000);
  await expect(page.getByTestId('snowfall')).toHaveCount(0);
  await page.getByRole('button', { name: 'Shopping' }).last().click();
  await expect(page.locator('.recipe-card')).toHaveCount(0);
  await page.getByRole('button', { name: 'Recipes' }).last().click();
  await expect(page.locator('.recipe-card').first()).toBeVisible();
  await expect(page.getByTestId('snowfall')).toHaveCount(0);
});

test('switched off in the account list, everything is gone, and stays gone; switched on, it snows', async ({ page }) => {
  await open(page, EVE);
  await openAccount(page);
  await expect(mood(page)).toHaveAttribute('aria-checked', 'true');
  await mood(page).click();
  await expect(mood(page)).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByTestId('jar-hat')).toHaveCount(0);
  expect(await nameSnow(page)).toBe('none');
  await expect(page.getByTestId('snowfall')).toHaveCount(0);

  await page.reload();
  await expect(page.locator('.recipe-card').first()).toBeVisible();
  await expect(page.getByTestId('jar-hat')).toHaveCount(0);
  expect(await nameSnow(page)).toBe('none');

  await openAccount(page);
  await mood(page).click();
  await expect(page.getByTestId('snowfall')).toBeAttached();
  await expect(page.getByTestId('jar-hat').first()).toBeAttached();
});

test('in summer there is no trace of it, not even the switch', async ({ page }) => {
  await open(page, new Date(2027, 6, 14, 12));
  await expect(page.getByTestId('jar-hat')).toHaveCount(0);
  expect(await nameSnow(page)).toBe('none');
  await expect(page.getByTestId('snowfall')).toHaveCount(0);
  await openAccount(page);
  await expect(page.getByRole('switch', { name: 'Dark mode' })).toBeVisible();
  await expect(mood(page)).toHaveCount(0);
});

test('the jar in About Speisekammer is a snow globe: more flakes with every tap, and it still opens', async ({ page }) => {
  await open(page, EVE);
  await openAccount(page);
  await page.getByRole('button', { name: 'About Speisekammer' }).click();
  const sheet = page.getByRole('dialog', { name: 'About Speisekammer' });
  const jar = sheet.getByRole('button', { name: 'Speisekammer jar' });
  const snow = sheet.getByTestId('jar-snow');
  await expect(snow).toHaveAttribute('data-flakes', '8');
  // The hat stands above the drawing: not cut off by the sheet's scrolling body.
  const top = await sheet.locator('[data-sheet-body]').evaluate((el) => el.getBoundingClientRect().top);
  expect((await sheet.getByTestId('jar-hat').boundingBox())!.y).toBeGreaterThanOrEqual(top);
  await jar.click();
  await jar.click();
  await expect(snow).toHaveAttribute('data-flakes', '16');
  for (let i = 0; i < 3; i++) await jar.click();
  await expect(page.getByTestId('jar-note')).toContainText('Merry Christmas!');
});

test('under Reduce motion nothing falls; the hat stays', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, EVE);
  await expect(page.getByTestId('snowfall')).toBeHidden();
  await expect(hat(page)).toBeVisible();
});
