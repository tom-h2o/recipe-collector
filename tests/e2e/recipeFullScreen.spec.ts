import { test, expect, type Page } from '@playwright/test';
import { installMockBackend } from './support/mockBackend';

/**
 * An open recipe on a phone is a sheet over the list: from just below the
 * status bar to the bottom edge, rounded on top, with a handle, like the
 * app's other sheets. It was a card 95 % wide with the recipe list showing
 * above and below, then the whole screen edge to edge. From `sm` it stays the
 * card over the list. On a phone it closes when pulled down by its handle or
 * from the top of its content.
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

  test('the recipe is a sheet, rounded on top, with a handle', async ({ page }) => {
    const recipe = await openRecipe(page);
    const box = (await recipe.boundingBox())!;
    expect(Math.round(box.x)).toBe(0);
    expect(Math.round(box.width)).toBe(PHONE.width);
    // A strip of the list stays in view above it, and it reaches the bottom.
    expect(box.y).toBeGreaterThan(4);
    expect(box.y).toBeLessThan(30);
    expect(Math.round(box.y + box.height)).toBe(PHONE.height);
    expect(await recipe.evaluate((el) => getComputedStyle(el).borderTopLeftRadius)).not.toBe('0px');
    expect(await recipe.evaluate((el) => getComputedStyle(el).borderBottomLeftRadius)).toBe('0px');
    // The handle sits at the top, in the middle.
    const handle = (await recipe.locator('[data-sheet-grab]').boundingBox())!;
    expect(Math.abs(handle.x + handle.width / 2 - PHONE.width / 2)).toBeLessThan(2);
    expect(handle.y - box.y).toBeLessThan(4);
    // Its own content scrolls, not the page behind.
    const body = recipe.locator('[data-sheet-body]');
    expect(await body.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
  });

  test('pulled by its handle it closes, even scrolled down', async ({ page }) => {
    const recipe = await openRecipe(page);
    await recipe.locator('[data-sheet-body]').evaluate((el) => { el.scrollTop = el.scrollHeight; });
    const handle = (await recipe.locator('[data-sheet-grab]').boundingBox())!;
    await page.mouse.move(0, 0);
    const x = handle.x + handle.width / 2;
    const y = handle.y + handle.height / 2;
    await recipe.locator('[data-sheet-grab]').dispatchEvent('pointerdown', { pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y });
    for (let moved = 20; moved <= 240; moved += 20) {
      await recipe.locator('[data-sheet-grab]').dispatchEvent('pointermove', { pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y + moved });
      await page.waitForTimeout(20);
    }
    await recipe.locator('[data-sheet-grab]').dispatchEvent('pointerup', { pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y + 240 });
    await expect(recipe).toHaveCount(0);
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

/**
 * The close button over the picture was the full glass recipe on a 36 px
 * circle: a 1 px border, a hairline, a light line inside the top edge and a
 * dark one inside the bottom. At that size they read as four rings of
 * different shades and two crescents, which looked like rendering faults.
 * It is now a plain smoked disc with a soft shadow, a whole number of pixels
 * across, its cross centred, in the top right as in every other sheet.
 */
for (const [name, viewport] of [['phone', PHONE], ['computer', { width: 1280, height: 900 }]] as const) {
  test(`the close button is a clean round disc in the top right (${name})`, async ({ browser }) => {
    const context = await browser.newContext({ viewport });
    const page = await context.newPage();
    const recipe = await openRecipe(page);
    const close = recipe.getByRole('button', { name: 'Close' }).first();
    const look = await close.evaluate((el) => {
      const s = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      const icon = el.querySelector('svg')!.getBoundingClientRect();
      return {
        width: r.width,
        height: r.height,
        border: s.borderTopWidth,
        image: s.backgroundImage,
        shadow: s.boxShadow,
        iconOffsetX: icon.left + icon.width / 2 - (r.left + r.width / 2),
        iconOffsetY: icon.top + icon.height / 2 - (r.top + r.height / 2),
      };
    });
    expect(look.width).toBe(36);
    expect(look.height).toBe(36);
    expect(look.border).toBe('0px');
    expect(look.image).toBe('none');
    expect(look.shadow).not.toContain('inset');
    expect(Math.abs(look.iconOffsetX)).toBeLessThan(0.5);
    expect(Math.abs(look.iconOffsetY)).toBeLessThan(0.5);

    const box = (await close.boundingBox())!;
    const sheet = (await recipe.boundingBox())!;
    expect(box.x + box.width).toBeGreaterThan(sheet.x + sheet.width - 60);
    expect(box.y).toBeLessThan(sheet.y + 24);
    await context.close();
  });
}
