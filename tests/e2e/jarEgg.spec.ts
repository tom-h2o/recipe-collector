import { test, expect, type Page } from '@playwright/test';
import { installMockBackend } from './support/mockBackend';

/**
 * The jar in the header is an easter egg: five taps in a row open it and it
 * tells a food fact. On a few days of the year the app greets once by itself.
 */

const jar = (page: Page) => page.getByRole('banner').getByRole('button', { name: 'Speisekammer jar' });
const notice = (page: Page) => page.locator('[data-sonner-toast]');

async function open(page: Page, at?: Date) {
  if (at) await page.clock.setFixedTime(at);
  await installMockBackend(page);
  await page.goto('/');
  await expect(page.getByText('Classic Margherita Pizza').first()).toBeVisible();
}

test('four taps do nothing, and a pause starts the count again', async ({ page }) => {
  await open(page, new Date(2027, 6, 14, 12));
  for (let i = 0; i < 4; i++) await jar(page).click();
  await page.waitForTimeout(1200);
  await expect(notice(page)).toHaveCount(0);

  // The clock is fixed, so the pause is made by moving it.
  await page.clock.setFixedTime(new Date(2027, 6, 14, 12, 0, 5));
  await jar(page).click();
  await page.waitForTimeout(1200);
  await expect(notice(page)).toHaveCount(0);
});

test('five taps open the jar and it tells a food fact', async ({ page }) => {
  await open(page, new Date(2027, 6, 14, 12));
  for (let i = 0; i < 5; i++) await jar(page).click();
  // The lid pops first; the words follow, so they do not cover it on a phone.
  await expect(jar(page).locator('svg')).toHaveAttribute('data-open', 'true');
  await expect(notice(page)).toHaveCount(1);
  await expect(notice(page).locator('[data-title]')).toHaveText(/Did you know\?|Speisekammer/);
  await expect(notice(page).locator('[data-description]')).not.toBeEmpty();
  await expect(jar(page).locator('svg')).not.toHaveAttribute('data-open', 'true', { timeout: 3000 });
});

test('the jar fits the header on a 320 px phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await open(page, new Date(2027, 6, 14, 12));
  const box = (await jar(page).boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test.describe('on a day with a greeting', () => {
  const christmas = new Date(2026, 11, 25, 10);

  test('the app greets once, and not again that day', async ({ page }) => {
    await page.clock.setFixedTime(christmas);
    await installMockBackend(page);
    await page.addInitScript(() => {
      if (!window.sessionStorage.getItem('greeting-reset')) {
        for (const key of Object.keys(window.localStorage)) {
          if (key.startsWith('sk-greeting-seen')) window.localStorage.removeItem(key);
        }
        window.sessionStorage.setItem('greeting-reset', '1');
      }
    });
    await page.goto('/');
    await expect(notice(page)).toHaveText(/Merry Christmas!/);

    await page.reload();
    await expect(page.getByText('Classic Margherita Pizza').first()).toBeVisible();
    await expect(notice(page)).toHaveCount(0);
  });

  test('the opened jar greets above its fact', async ({ page }) => {
    await open(page, christmas);
    await expect(notice(page)).toHaveCount(0);
    for (let i = 0; i < 5; i++) await jar(page).click();
    await expect(notice(page).locator('[data-title]')).toHaveText('Merry Christmas!');
    await expect(notice(page).locator('[data-description]')).not.toBeEmpty();
  });
});

test.describe('in German', () => {
  test.use({ locale: 'de-DE' });

  test('the greeting and the fact are German', async ({ page }) => {
    await open(page, new Date(2026, 10, 29, 10));
    const germanJar = page.getByRole('banner').getByRole('button', { name: 'Speisekammer-Glas' });
    for (let i = 0; i < 5; i++) await germanJar.click();
    await expect(notice(page).locator('[data-title]')).toHaveText('Einen schönen ersten Advent!');
  });
});
