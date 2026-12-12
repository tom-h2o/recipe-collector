import { test, expect, type Page } from '@playwright/test';
import { installMockBackend } from './support/mockBackend';

/**
 * Notifications (AppToaster): one smoked-glass capsule at a time, centred at
 * the bottom — above the tab bar on a phone, near the edge on a computer —
 * with a ✕ that works while a dialog is open. They used to be sonner's cards
 * in the top right corner, which on a phone is where a dialog keeps its ✕,
 * with no visible way to close them and a spinner that stood still under
 * "Reduce motion".
 */

const PHONE = { width: 390, height: 844 };
const toasts = (page: Page) => page.locator('[data-sonner-toast]');

async function openAvocadoToast(page: Page) {
  await page.getByText('Avocado Toast').first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('button', { name: 'Add to meal plan' })).toBeVisible();
  return dialog;
}

/** "Added to … on …": a notification any recipe can raise. */
async function addToPlan(page: Page) {
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Add to meal plan' }).click();
  await dialog.getByRole('button', { name: 'Add', exact: true }).click();
}

/** The notification has slid in and nothing is moving any more. */
async function settle(page: Page) {
  await expect(page.locator('[data-sonner-toast][data-mounted="true"]').first()).toBeVisible();
  await page.evaluate(() =>
    Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))).then(() => undefined));
}

test.describe('on a phone', () => {
  test.use({ viewport: PHONE });

  test('a notification sits centred above the tab bar, not over a corner', async ({ page }) => {
    await installMockBackend(page);
    await page.goto('/');
    await openAvocadoToast(page);
    await addToPlan(page);
    await expect(toasts(page)).toHaveCount(1);
    // Back to the list: the notification stays while the recipe closes.
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await settle(page);

    const toast = (await toasts(page).boundingBox())!;
    const tabBar = (await page.locator('nav.tab-bar-floating').boundingBox())!;
    expect(toast.y + toast.height, 'ends above the tab bar').toBeLessThanOrEqual(tabBar.y - 8);
    expect(Math.abs(toast.x + toast.width / 2 - PHONE.width / 2), 'centred').toBeLessThan(2);
    expect(toast.y, 'in the lower half, away from the header and a dialog’s ✕').toBeGreaterThan(PHONE.height / 2);
  });

  test('its ✕ closes it while the recipe is open, and the recipe stays', async ({ page }) => {
    await installMockBackend(page);
    await page.goto('/');
    const dialog = await openAvocadoToast(page);
    await addToPlan(page);
    await expect(toasts(page)).toHaveCount(1);
    await page.getByRole('button', { name: 'Close notification' }).click();
    await expect(toasts(page)).toHaveCount(0);
    await expect(dialog).toBeVisible();
  });

  test('one at a time: a newer notification replaces the one showing', async ({ page }) => {
    await installMockBackend(page);
    await page.goto('/');
    await openAvocadoToast(page);
    await addToPlan(page);
    await expect(toasts(page)).toHaveCount(1);
    await addToPlan(page);
    await expect(toasts(page)).toHaveCount(2);
    await expect(page.locator('[data-sonner-toast][data-visible="true"]')).toHaveCount(1);
    await expect(page.locator('[data-sonner-toast][data-front="true"]')).toHaveAttribute('data-visible', 'true');
  });

  test('swiping it down takes it away', async ({ page }) => {
    await installMockBackend(page);
    await page.goto('/');
    await openAvocadoToast(page);
    await addToPlan(page);
    await settle(page);
    const box = (await toasts(page).boundingBox())!;
    // On the text, not the ✕.
    await page.mouse.move(box.x + 60, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + 60, box.y + box.height / 2 + 40, { steps: 4 });
    await page.mouse.move(box.x + 60, box.y + box.height / 2 + 90, { steps: 4 });
    await page.mouse.up();
    await expect(toasts(page)).toHaveCount(0);
  });

  test('the loading spinner keeps turning under "Reduce motion"', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await installMockBackend(page);
    // An upload that never finishes, so "Adding photo…" stays.
    await page.route((url) => url.pathname.includes('/storage/v1/object/recipe-images/'), () => new Promise(() => {}));
    await page.goto('/');
    const dialog = await openAvocadoToast(page);
    await dialog.locator('#recipe-gallery input[type=file]').setInputFiles({
      name: 'p.png',
      mimeType: 'image/png',
      buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'),
    });
    await expect(toasts(page)).toContainText('Adding photo…');
    const spinner = toasts(page).locator('.app-toast-spinner');
    await expect(spinner).toBeVisible();
    expect(await spinner.evaluate((el) => getComputedStyle(el).animationName)).toBe('app-toast-spin');
    // A loading notification has no ✕: it is replaced by its outcome.
    await expect(page.getByRole('button', { name: 'Close notification' })).toHaveCount(0);
  });

  test('in cook mode a notification leaves the step buttons free', async ({ page }) => {
    await installMockBackend(page);
    await page.goto('/');
    const dialog = await openAvocadoToast(page);
    await addToPlan(page);
    await dialog.getByRole('button', { name: 'Cook', exact: true }).click();
    const next = page.getByRole('button', { name: /Next|Done/ });
    await expect(next).toBeVisible();
    await settle(page);
    await expect(toasts(page)).toHaveCount(1);
    const toast = (await toasts(page).boundingBox())!;
    const button = (await next.boundingBox())!;
    expect(toast.y + toast.height, 'the notification ends above the step buttons').toBeLessThanOrEqual(button.y);
  });
});

test('on a computer a notification sits centred near the bottom edge', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await installMockBackend(page);
  await page.goto('/');
  await openAvocadoToast(page);
  await addToPlan(page);
  await settle(page);
  const toast = (await toasts(page).boundingBox())!;
  expect(Math.abs(toast.x + toast.width / 2 - 640)).toBeLessThan(2);
  expect(800 - (toast.y + toast.height)).toBeGreaterThanOrEqual(20);
  expect(800 - (toast.y + toast.height)).toBeLessThanOrEqual(32);
  await expect(page.getByRole('button', { name: 'Close notification' })).toBeVisible();
});
