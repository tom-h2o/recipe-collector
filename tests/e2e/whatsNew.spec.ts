import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { installMockBackend } from './support/mockBackend';

/**
 * Pretend the reader last saw an ancient release, so the notes count as unread.
 *
 * Only seeds when unset: addInitScript runs on every navigation, so writing
 * unconditionally would restore the stale value after a reload and defeat the
 * persistence assertion below.
 */
async function asReturningReader(page: import('@playwright/test').Page) {
  await page.addInitScript(() => {
    if (!window.localStorage.getItem('changelog-seen')) {
      window.localStorage.setItem('changelog-seen', '2000-01-01');
    }
  });
}

test('a returning reader sees a badge and can read what changed', async ({ page }) => {
  await installMockBackend(page);
  await asReturningReader(page);
  await page.goto('/');

  await page.getByRole('button', { name: /account menu, new updates available/i }).click();
  const entry = page.getByRole('button', { name: /what's new/i });
  await expect(entry).toBeVisible();
  await entry.click();

  const dialog = page.getByRole('dialog', { name: /what's new/i });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText(/updates? since your last visit/i)).toBeVisible();

  const violations = (await new AxeBuilder({ page }).include('[role="dialog"]').analyze()).violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(violations.map((v) => v.id)).toEqual([]);

  await dialog.getByRole('button', { name: /got it/i }).click();
  await expect(dialog).toBeHidden();

  // The acknowledgement sticks across a reload: the badge does not come back.
  await page.reload();
  await expect(page.getByRole('button', { name: /^account menu$/i })).toBeVisible();
  await expect(page.getByRole('button', { name: /new updates available/i })).toHaveCount(0);
});

test('someone up to date gets no badge but can still open the notes', async ({ page }) => {
  await installMockBackend(page);
  await page.goto('/');

  await expect(page.getByRole('button', { name: /^account menu$/i })).toBeVisible();
  await page.getByRole('button', { name: /^account menu$/i }).click();
  await page.getByRole('button', { name: /what's new/i }).click();
  await expect(page.getByRole('dialog', { name: /what's new/i })).toBeVisible();
});

test('each release shows the day it shipped, not its id', async ({ page }) => {
  // The ids ran ahead of the calendar, and the dialog showed them: the newest
  // release read "January 2, 2027" when it shipped on December 6, 2026.
  const { RELEASES } = await import('../../src/lib/changelog');
  await installMockBackend(page);
  await asReturningReader(page);
  await page.goto('/');
  await page.getByRole('button', { name: /account menu, new updates available/i }).click();
  await page.getByRole('button', { name: /what's new/i }).click();
  const dialog = page.getByRole('dialog', { name: /what's new/i });
  await expect(dialog).toBeVisible();

  const shipped = new Date(`${RELEASES[0].date}T00:00:00Z`).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
  await expect(dialog.getByText(shipped).first()).toBeVisible();
  // An id that happens to equal another release's real date cannot be told
  // apart on screen, so only the ids no release shipped on are checked.
  const realDays = new Set(RELEASES.map((x) => x.date));
  for (const r of RELEASES.filter((x) => !realDays.has(x.id))) {
    const asId = new Date(`${r.id}T00:00:00Z`).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
    await expect(dialog.getByText(asId, { exact: true })).toHaveCount(0);
  }
});
