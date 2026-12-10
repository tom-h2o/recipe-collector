import { test, expect, type Page } from '@playwright/test';
import { installMockBackend, MOCK_RECIPES } from './support/mockBackend';

/**
 * Two things about how a recipe fills a phone screen.
 *
 * 1. The steps come straight after the ingredients. The nutrition tiles used
 *    to sit between them, so a cook scrolled past four tiles of numbers to
 *    reach the method. From `md` the ingredients and the nutrition stay in
 *    the left column beside the method.
 * 2. A recipe without a photo gets a short band with its first letter, not a
 *    full-height picture: on a phone the placeholder filled most of the
 *    screen and only one recipe fitted on it. A photo keeps its height.
 */
const PHONE = { width: 393, height: 852 };
const DESKTOP = { width: 1280, height: 900 };

// A 1×1 PNG, so the photo case needs no network.
const PHOTO = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

async function withPhotoOnFirstRecipe(page: Page) {
  // Registered after the mock backend's, so it is asked first.
  await page.route('**/rest/v1/recipes*', async (route) => {
    const rows = MOCK_RECIPES.map((r, i) => (i === 0 ? { ...r, image_url: PHOTO } : r));
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rows) });
  });
}

async function openPizza(page: Page) {
  await page.getByText('Classic Margherita Pizza').first().click();
  const recipe = page.locator('[data-slot="dialog-content"]').filter({ has: page.getByRole('heading', { name: 'Classic Margherita Pizza' }) });
  await expect(recipe).toBeVisible();
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
  return recipe;
}

async function partBoxes(recipe: ReturnType<Page['locator']>) {
  const box = async (part: string) => (await recipe.locator(`[data-recipe-part="${part}"]`).boundingBox())!;
  return { ingredients: await box('ingredients'), method: await box('method'), nutrition: await box('nutrition') };
}

test.describe('on a phone', () => {
  test.use({ viewport: PHONE });

  test('the steps come after the ingredients, the nutrition after the steps', async ({ page }) => {
    await installMockBackend(page);
    await page.goto('/');
    const recipe = await openPizza(page);
    const { ingredients, method, nutrition } = await partBoxes(recipe);
    expect(method.y).toBeGreaterThanOrEqual(ingredients.y + ingredients.height);
    expect(nutrition.y).toBeGreaterThanOrEqual(method.y + method.height);
    // The "Ask about this recipe" card stays with the ingredients.
    const ask = (await recipe.getByRole('button', { name: /Ask about this recipe/ }).boundingBox())!;
    expect(ask.y).toBeLessThan(method.y);
  });

  test('a recipe without a photo has a short placeholder, in the list and open', async ({ page }) => {
    await installMockBackend(page);
    await page.goto('/');
    const cardPicture = page.locator('[data-card-picture]').first();
    await expect(cardPicture).toHaveAttribute('data-card-picture', 'placeholder');
    const card = (await cardPicture.boundingBox())!;
    expect(card.height).toBeLessThan(card.width / 2.5);
    // Two recipes begin within one phone screen.
    const second = (await page.locator('.recipe-card[data-pressable="surface"]').nth(1).boundingBox())!;
    expect(second.y).toBeLessThan(PHONE.height);

    const recipe = await openPizza(page);
    const hero = (await recipe.locator('[data-hero]').boundingBox())!;
    await expect(recipe.locator('[data-hero]')).toHaveAttribute('data-hero', 'placeholder');
    expect(hero.height).toBeLessThanOrEqual(100);
    // The handle and the close button still sit on it.
    const close = (await recipe.getByRole('button', { name: /close/i }).first().boundingBox())!;
    expect(close.y + close.height).toBeLessThanOrEqual(hero.y + hero.height);
  });

  test('a recipe with a photo keeps its full picture', async ({ page }) => {
    await installMockBackend(page);
    await withPhotoOnFirstRecipe(page);
    await page.goto('/');
    const cardPicture = page.locator('[data-card-picture="photo"]');
    await expect(cardPicture).toHaveCount(1);
    const card = (await cardPicture.boundingBox())!;
    expect(Math.abs(card.height - (card.width * 3) / 4)).toBeLessThan(2);

    const recipe = await openPizza(page);
    const hero = (await recipe.locator('[data-hero="photo"]').boundingBox())!;
    expect(Math.round(hero.height)).toBe(192);
  });
});

test.describe('on a desktop', () => {
  test.use({ viewport: DESKTOP });

  test('ingredients and nutrition share the left column beside the steps', async ({ page }) => {
    await installMockBackend(page);
    await page.goto('/');
    const recipe = await openPizza(page);
    const { ingredients, method, nutrition } = await partBoxes(recipe);
    expect(method.x).toBeGreaterThan(ingredients.x + ingredients.width);
    expect(Math.abs(method.y - ingredients.y)).toBeLessThan(2);
    expect(Math.abs(nutrition.x - ingredients.x)).toBeLessThan(2);
    // No gap opens between the ingredients and the nutrition below them.
    expect(nutrition.y - (ingredients.y + ingredients.height)).toBeLessThan(4);
  });

  test('cards keep 4:3 side by side, with or without a photo', async ({ page }) => {
    await installMockBackend(page);
    await withPhotoOnFirstRecipe(page);
    await page.goto('/');
    const pictures = page.locator('[data-card-picture]');
    await expect(pictures).toHaveCount(2);
    const [a, b] = [(await pictures.nth(0).boundingBox())!, (await pictures.nth(1).boundingBox())!];
    expect(Math.abs(a.height - b.height)).toBeLessThan(1);
    expect(Math.abs(b.height - (b.width * 3) / 4)).toBeLessThan(2);
  });
});
