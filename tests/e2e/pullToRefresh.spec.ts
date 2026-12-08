import { test, expect, type Page } from '@playwright/test';
import { installMockBackend, MOCK_RECIPES } from './support/mockBackend';

/**
 * Pull to refresh on the recipe list (PullToRefresh): at the top of the page,
 * pulling the list down past the threshold loads it again, with a spinner and
 * without the list going blank. An installed Home Screen app has no reload of
 * its own, so a recipe sent from the iPhone appeared only when the app was
 * next brought back into view.
 */
test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

const NEW_RECIPE = {
  ...MOCK_RECIPES[1],
  id: 'recipe-new',
  title: 'Linsensuppe vom iPhone',
  created_at: new Date().toISOString(),
};

/** Enough recipes for the page to scroll. */
const MANY = Array.from({ length: 10 }, (_, i) => ({ ...MOCK_RECIPES[i % 2], id: `recipe-${i}`, title: `Rezept ${i + 1}` }));

async function open(page: Page, { list = [MOCK_RECIPES[0]] as unknown[], fail = false } = {}) {
  await installMockBackend(page);
  const state = { loads: 0, answer: list, fail: false };
  await page.route('**/rest/v1/recipes?*', (route) => {
    if (route.request().method() !== 'GET' || !route.request().url().includes('select=*')) return route.fallback();
    state.loads += 1;
    if (state.fail) return route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"down"}' });
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(state.answer) });
  });
  await page.goto('/');
  await expect(page.locator('.recipe-card').first()).toBeVisible();
  // The first load is debounced; let it settle before counting.
  await page.waitForTimeout(600);
  state.fail = fail;
  return state;
}

/** A finger down at (x, y), moved down by `distance` in steps, and lifted. */
async function pullDown(page: Page, x: number, y: number, distance: number, { holdAtEnd = false } = {}) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let moved = 10; moved <= distance; moved += 10) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + moved }] });
    await page.waitForTimeout(20);
  }
  if (!holdAtEnd) await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  return cdp;
}

test('pulled down far enough at the top, the list loads again and shows what is new', async ({ page }) => {
  const state = await open(page);
  const before = state.loads;
  state.answer = [NEW_RECIPE, MOCK_RECIPES[0]];

  // While the finger is down the list follows it and the arrow shows.
  const cdp = await pullDown(page, 195, 420, 200, { holdAtEnd: true });
  const indicator = page.locator('[data-pull-indicator]');
  expect((await indicator.boundingBox())?.height ?? 0).toBeGreaterThan(60);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });

  await expect(page.locator('.recipe-card', { hasText: NEW_RECIPE.title })).toBeVisible();
  expect(state.loads).toBe(before + 1);
  // The list never made way for the loading placeholders.
  await expect(page.locator('.recipe-card.animate-pulse')).toHaveCount(0);
  // And it settles back.
  await expect.poll(async () => (await indicator.boundingBox())?.height ?? 0).toBe(0);
});

test('pulled only a little, it settles back without loading', async ({ page }) => {
  const state = await open(page);
  const before = state.loads;
  await pullDown(page, 195, 420, 60);
  await page.waitForTimeout(400);
  expect(state.loads).toBe(before);
  expect((await page.locator('[data-pull-indicator]').boundingBox())?.height ?? 0).toBe(0);
});

test('below the top of the page, pulling down scrolls and does not refresh', async ({ page }) => {
  const state = await open(page, { list: MANY });
  await page.evaluate(() => window.scrollTo(0, 600));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(500);
  const before = state.loads;
  await pullDown(page, 195, 300, 200);
  await page.waitForTimeout(600);
  expect(state.loads).toBe(before);
  expect(await page.evaluate(() => window.scrollY)).toBeLessThan(600);
});

test('when the refresh fails, the list stays and a message says so', async ({ page }) => {
  const state = await open(page, { fail: true });
  const before = state.loads;
  await pullDown(page, 195, 420, 200);
  await expect(page.getByText('The recipes could not be refreshed.', { exact: false })).toBeVisible();
  expect(state.loads).toBe(before + 1);
  await expect(page.locator('.recipe-card', { hasText: MOCK_RECIPES[0].title })).toBeVisible();
  await expect(page.getByText('The recipes could not be loaded')).toHaveCount(0);
});
