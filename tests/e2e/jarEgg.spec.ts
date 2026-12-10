import { test, expect, type Page } from '@playwright/test';
import { installMockBackend } from './support/mockBackend';
import { openAccount } from './support/nav';

/**
 * About Speisekammer, from the account list, and its easter egg: the jar.
 * Each of the first four taps shakes it a little and lifts the lid; the fifth
 * opens it, a note rises out and unfolds with a food fact, right under the
 * jar. One note per opening; the next one only after the lid is back on. On a few days of
 * the year the first note is a greeting. It used to live on the header's
 * logo and speak through a toast.
 */

const sheet = (page: Page) => page.getByRole('dialog', { name: 'About Speisekammer' });
const jar = (page: Page) => sheet(page).getByRole('button', { name: 'Speisekammer jar' });
const note = (page: Page) => page.getByTestId('jar-note');

async function openAbout(page: Page, at?: Date, viewport = { width: 390, height: 844 }) {
  await page.setViewportSize(viewport);
  if (at) await page.clock.setFixedTime(at);
  await installMockBackend(page);
  await page.goto('/');
  await expect(page.getByText('Classic Margherita Pizza').first()).toBeVisible();
  await openAccount(page);
  await page.getByRole('button', { name: 'About Speisekammer' }).click();
  await expect(sheet(page)).toBeVisible();
}

async function tapJar(page: Page, times = 5) {
  for (let i = 0; i < times; i++) await jar(page).click();
}

test('the account list opens About Speisekammer: the jar, since when, who made it, the build', async ({ page }) => {
  await openAbout(page, new Date(2027, 6, 14, 12));
  await expect(sheet(page).getByRole('heading', { name: 'Speisekammer', exact: true })).toBeVisible();
  await expect(sheet(page)).toContainText('Est. 2026');
  await expect(sheet(page)).toContainText('Saved is not cooked.');
  await expect(sheet(page).getByRole('link', { name: /Thomas Holder/ })).toHaveAttribute('href', 'https://github.com/tom-h2o');
  await expect(sheet(page)).toContainText('App version');
  await expect(sheet(page).getByRole('link', { name: 'Your data' })).toHaveAttribute('href', '/about#your-data');

  // The header's logo is a picture again, not a button.
  await page.keyboard.press('Escape');
  await expect(page.getByRole('banner').getByRole('button', { name: 'Speisekammer jar' })).toHaveCount(0);
});

test('four taps only shake the jar and lift the lid; a pause starts the count again', async ({ page }) => {
  await openAbout(page, new Date(2027, 6, 14, 12));
  const svg = jar(page).locator('svg');
  await tapJar(page, 1);
  await expect(svg).toHaveAttribute('data-hint', '1');
  await tapJar(page, 3);
  await expect(svg).toHaveAttribute('data-hint', '4');
  await expect(note(page)).toHaveCount(0);

  // The clock is fixed, so the pause is made by moving it.
  await page.clock.setFixedTime(new Date(2027, 6, 14, 12, 0, 5));
  await tapJar(page, 1);
  await expect(svg).toHaveAttribute('data-hint', '1');
  await page.waitForTimeout(1500);
  await expect(note(page)).toHaveCount(0);
});

test('five taps: the jar shakes, the lid flies off, a note unfolds with a food fact', async ({ page }) => {
  await openAbout(page, new Date(2027, 6, 14, 12));
  await tapJar(page);
  const svg = sheet(page).locator('svg.jar');
  await expect(svg).toHaveAttribute('data-state', 'shaking');
  await expect(svg).toHaveAttribute('data-state', 'open');
  await expect(note(page)).toBeVisible();
  await expect(note(page).locator('figcaption')).toHaveText(/Did you know\?|Speisekammer/);
  await expect(note(page).locator('blockquote')).not.toBeEmpty();

  // The note sits right under the jar, over the text below it.
  await note(page).evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
  const jarBox = (await jar(page).boundingBox())!;
  const noteBox = (await note(page).boundingBox())!;
  expect(noteBox.y).toBeGreaterThan(jarBox.y + jarBox.height - 30);
  expect(noteBox.y).toBeLessThan(jarBox.y + jarBox.height + 10);

  // One note per opening: taps on the open jar (one too many while
  // counting) change nothing, and there is no button for another.
  const first = await note(page).locator('blockquote').textContent();
  await tapJar(page, 3);
  await page.waitForTimeout(800);
  await expect(note(page).locator('blockquote')).toHaveText(first ?? '');
  await expect(svg).toHaveAttribute('data-state', 'open');
  await expect(note(page).getByRole('button')).toHaveText(['Put the lid back']);

  await note(page).getByRole('button', { name: 'Put the lid back' }).click();
  await expect(note(page)).toHaveCount(0);
  await expect(svg).not.toHaveAttribute('data-state', /.+/);
  await expect(jar(page)).toBeVisible();

  // Opened again, the next note.
  await tapJar(page);
  await expect(note(page).locator('blockquote')).not.toHaveText(first ?? '');
});

test('the two links open the page inside the app; Back returns to the sheet', async ({ page }) => {
  await openAbout(page, new Date(2027, 6, 14, 12));
  // What's new has its own entry in the account list, so it is not here.
  await expect(sheet(page).getByRole('button', { name: "What's new" })).toHaveCount(0);

  await tapJar(page);
  await expect(note(page)).toBeVisible();

  await sheet(page).getByRole('link', { name: 'Your data' }).click();
  await expect(page).toHaveURL(/\/$/);
  const data = page.getByRole('heading', { name: 'What happens to your data' });
  await expect(data).toBeInViewport();
  // Not hidden under the sticky bar.
  const bar = (await page.getByRole('navigation', { name: 'Back' }).last().boundingBox())!;
  expect((await data.boundingBox())!.y).toBeGreaterThanOrEqual(bar.y + bar.height - 1);

  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(data).toHaveCount(0);
  await expect(sheet(page)).toBeVisible();
  // The jar as it was left.
  await expect(note(page)).toBeVisible();

  await sheet(page).getByRole('link', { name: 'What Speisekammer can do' }).click();
  await expect(page.getByRole('heading', { name: 'Why it exists' })).toBeInViewport();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading', { name: 'Why it exists' })).toHaveCount(0);
  await expect(sheet(page)).toBeVisible();
});

test('/about#your-data, opened as an address, starts at the data section', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/about#your-data');
  await expect(page.getByRole('heading', { name: 'What happens to your data' })).toBeInViewport();
});

test('closing the sheet puts the lid back', async ({ page }) => {
  await openAbout(page, new Date(2027, 6, 14, 12));
  await tapJar(page);
  await expect(note(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toHaveCount(0);
  await openAccount(page);
  await page.getByRole('button', { name: 'About Speisekammer' }).click();
  await expect(jar(page)).toBeVisible();
  await expect(note(page)).toHaveCount(0);
});

test('the sheet fits a 320 px phone, the note included', async ({ page }) => {
  await openAbout(page, new Date(2027, 6, 14, 12), { width: 320, height: 640 });
  await tapJar(page);
  await expect(note(page)).toBeVisible();
  // Measured once it has unfolded: on its way it is turned further.
  await note(page).evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
  const box = (await note(page).boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(320);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test.describe('on a day with a greeting', () => {
  const christmas = new Date(2026, 11, 25, 10);

  test('the first opening gives the greeting, the next ones facts, also after a reload', async ({ page }) => {
    await openAbout(page, christmas);
    await tapJar(page);
    await expect(note(page).locator('figcaption')).toHaveText('Merry Christmas!');
    await expect(note(page).locator('blockquote')).toHaveCount(0);

    await note(page).getByRole('button', { name: 'Put the lid back' }).click();
    await expect(note(page)).toHaveCount(0);
    await expect(sheet(page).locator('svg.jar')).not.toHaveAttribute('data-state', /.+/);
    await tapJar(page);
    await expect(note(page).locator('figcaption')).toHaveText(/Did you know\?|Speisekammer/);

    await page.reload();
    await expect(page.getByText('Classic Margherita Pizza').first()).toBeVisible();
    await openAccount(page);
    await page.getByRole('button', { name: 'About Speisekammer' }).click();
    await tapJar(page);
    await expect(note(page).locator('figcaption')).toHaveText(/Did you know\?|Speisekammer/);
  });
});

test.describe('in German', () => {
  test.use({ locale: 'de-DE' });

  test('the sheet, the greeting and the buttons are German', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.clock.setFixedTime(new Date(2026, 10, 29, 10));
    await installMockBackend(page);
    await page.goto('/');
    await page.getByRole('button', { name: /^Kontomenü|^Konto/ }).click();
    await page.getByRole('button', { name: 'Über Speisekammer' }).click();
    const about = page.getByRole('dialog', { name: 'Über Speisekammer' });
    await expect(about).toContainText('Seit 2026');
    await expect(about).toContainText('Gespeichert ist nicht gekocht. Speisekammer holt deine Rezepte aus Screenshots, Notizen und vergessenen Links an einen Ort, damit du nicht immer dasselbe kochst.');
    for (let i = 0; i < 5; i++) await about.getByRole('button', { name: 'Speisekammer-Glas' }).click();
    await expect(note(page).locator('figcaption')).toHaveText('Einen schönen ersten Advent!');
    await expect(note(page).getByRole('button', { name: 'Deckel drauf' })).toBeVisible();
  });
});
