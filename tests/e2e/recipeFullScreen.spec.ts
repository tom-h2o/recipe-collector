import { test, expect, type Page } from '@playwright/test';
import { installMockBackend } from './support/mockBackend';

/**
 * An open recipe on a phone is the whole screen, as a page of an app. It was a
 * card 95 % wide with the recipe list showing above and below it, which gave
 * nothing and took room from the recipe. From `sm` it stays the card over the
 * list. On a phone it closes when pulled down from its top, like the sheets.
 */
const PHONE = { width: 393, height: 852 };

async function openRecipe(page: Page) {
  await installMockBackend(page);
  await page.goto('/');
  await page.getByText('Classic Margherita Pizza').first().click();
  const recipe = page.locator('[data-slot="dialog-content"]').filter({ has: page.getByRole('heading', { name: 'Classic Margherita Pizza' }) });
  await expect(recipe).toBeVisible();
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
  return recipe;
}

async function touchDrag(page: Page, x: number, y: number, distance: number) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let moved = 10; moved <= distance; moved += 10) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + moved }] });
    await page.waitForTimeout(25);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}

test.describe('on a phone', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: PHONE });

  test('the recipe fills the screen, edge to edge', async ({ page }) => {
    const recipe = await openRecipe(page);
    const box = (await recipe.boundingBox())!;
    expect(Math.round(box.x)).toBe(0);
    expect(Math.round(box.y)).toBe(0);
    expect(Math.round(box.width)).toBe(PHONE.width);
    expect(Math.round(box.height)).toBe(PHONE.height);
    expect(await recipe.evaluate((el) => getComputedStyle(el).borderTopLeftRadius)).toBe('0px');
    // Its own content scrolls, not the page behind.
    const body = recipe.locator('[data-sheet-body]');
    expect(await body.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
  });

  test('pulled down a little it settles back; far enough it closes', async ({ page }) => {
    const recipe = await openRecipe(page);
    const title = (await recipe.getByRole('heading', { name: 'Classic Margherita Pizza' }).boundingBox())!;

    await touchDrag(page, title.x + 20, title.y + 10, 40);
    await expect(recipe).toBeVisible();
    await expect.poll(() => recipe.evaluate((el) => (el as HTMLElement).style.translate)).toBe('');

    await touchDrag(page, title.x + 20, title.y + 10, 200);
    await expect(recipe).toHaveCount(0);
    await expect(page.locator('.recipe-card').first()).toBeVisible();
  });

  test('scrolled down, a pull scrolls the recipe back instead of closing it', async ({ page }) => {
    const recipe = await openRecipe(page);
    const body = recipe.locator('[data-sheet-body]');
    await body.evaluate((el) => { el.scrollTop = el.scrollHeight; });
    const scrolled = await body.evaluate((el) => el.scrollTop);
    expect(scrolled).toBeGreaterThan(0);

    await touchDrag(page, 200, 300, 160);
    await page.waitForTimeout(300);
    await expect(recipe).toBeVisible();
    expect(await body.evaluate((el) => el.scrollTop)).toBeLessThan(scrolled);
  });

  test('the ✕ still closes it, and a form opened over it closes on its own', async ({ page }) => {
    const recipe = await openRecipe(page);
    await recipe.getByRole('button', { name: /Ask about this recipe/ }).click();
    const ask = page.getByRole('dialog', { name: 'Ask about this recipe' });
    await expect(ask).toBeVisible();
    await ask.getByRole('button', { name: 'Close' }).click();
    await expect(ask).toHaveCount(0);
    await expect(recipe).toBeVisible();
    await recipe.getByTitle('Close').click();
    await expect(recipe).toHaveCount(0);
  });
});

test('on a computer it stays a card over the list', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  const page = await context.newPage();
  const recipe = await openRecipe(page);
  const box = (await recipe.boundingBox())!;
  expect(box.width).toBeLessThanOrEqual(780);
  expect(box.x).toBeGreaterThan(200);
  expect(box.y).toBeGreaterThan(0);
  expect(box.y + box.height).toBeLessThan(860);
  expect(await recipe.evaluate((el) => getComputedStyle(el).borderTopLeftRadius)).not.toBe('0px');
  await context.close();
});
