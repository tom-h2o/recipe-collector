import { test, expect, type Page } from '@playwright/test';
import { installMockBackend, MOCK_RECIPES } from './support/mockBackend';

/**
 * The planner on a phone: a list per day (PlanWeekList), not the desktop's
 * grid squeezed into two columns. From the owner's report that the page did
 * not work on a phone: titles cut to "Avocado T…", 28 dashed boxes, a tiny +
 * as the only way to add, and a red ✕ that removed a dish at once.
 */
test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

const day = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().split('T')[0]; };
const LONG = 'Lentil dal with spinach, coconut milk and a squeeze of lime';

/** A meal_plan table that keeps rows: GET lists them, DELETE takes one out (and is recorded). */
async function servePlan(page: Page, extra: object[] = []) {
  const plans = [
    { id: 'p-dinner', date: day(0), meal_type: 'Dinner', recipe_id: 'recipe-a', recipe: MOCK_RECIPES[0], servings: null, in_shopping: true, user_id: 'mock-user-123' },
    { id: 'p-lunch', date: day(1), meal_type: 'Lunch', recipe_id: 'recipe-a', recipe: { ...MOCK_RECIPES[0], title: LONG }, servings: 4, in_shopping: true, user_id: 'mock-user-123' },
    ...extra,
  ] as Array<{ id: string }>;
  const deleted: string[] = [];
  const inserted: Record<string, unknown>[] = [];
  await page.route('**/rest/v1/meal_plan*', (route) => {
    const request = route.request();
    const json = (body: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (request.method() === 'POST') {
      const row = request.postDataJSON() as Record<string, unknown>;
      inserted.push(row);
      plans.push({ id: `p-new-${inserted.length}`, ...row, recipe: MOCK_RECIPES.find((r) => r.id === row.recipe_id), servings: null, in_shopping: true } as { id: string });
      return json([], 201);
    }
    if (request.method() === 'PATCH') {
      const id = new URL(request.url()).searchParams.get('id')?.replace('eq.', '') ?? '';
      const plan = plans.find((p) => p.id === id);
      if (plan) Object.assign(plan, request.postDataJSON());
      // `.select('id')` asks for the changed row back.
      return json(plan ? [{ id }] : []);
    }
    if (request.method() === 'DELETE') {
      const id = new URL(request.url()).searchParams.get('id')?.replace('eq.', '') ?? '';
      deleted.push(id);
      const at = plans.findIndex((p) => p.id === id);
      if (at >= 0) plans.splice(at, 1);
      return route.fulfill({ status: 204, body: '' });
    }
    if (request.method() !== 'GET') return route.fallback();
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(plans) });
  });
  return { deleted, inserted, plans: plans as Array<{ id: string; date?: string | null; meal_type?: string | null }> };
}

async function openPlanner(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Planner' }).filter({ visible: true }).first().click();
  await expect(page.locator('[data-plan-entry="p-dinner"]')).toBeVisible();
}

/** A finger on the screen through the browser's own touch input, moved sideways by `dx`. */
async function swipe(page: Page, selector: string, dx: number) {
  const box = (await page.locator(selector).boundingBox())!;
  const y = box.y + box.height / 2;
  const x = box.x + box.width - 50;
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let moved = 10; moved <= Math.abs(dx); moved += 10) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + Math.sign(dx) * moved, y }] });
    await page.waitForTimeout(16);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}

test('a planned dish is a full-width row with its whole title', async ({ page }) => {
  await installMockBackend(page);
  await servePlan(page);
  await openPlanner(page);
  const row = page.locator('[data-plan-entry="p-lunch"]');
  await expect(row).toContainText(LONG);
  // Not cut short: the title is two lines at most and fits them.
  const fits = await row.locator('.line-clamp-2').evaluate((el) => el.scrollHeight <= el.clientHeight + 1);
  expect(fits).toBe(true);
  // The desktop grid is not rendered alongside.
  await expect(page.getByText('Draggable Recipes')).toHaveCount(0);
});

test('an empty meal is one button that opens the picker for that meal', async ({ page }) => {
  await installMockBackend(page);
  await servePlan(page);
  await openPlanner(page);
  const today = page.locator(`[data-plan-day="${day(0)}"]`);
  // Dinner is planned, so only the other three are offered.
  await expect(today.getByRole('button', { name: /^Add a recipe to / })).toHaveCount(3);
  const lunch = today.getByRole('button', { name: /^Add a recipe to Lunch on / });
  const box = (await lunch.boundingBox())!;
  expect(box.height, 'a target a thumb can hit').toBeGreaterThanOrEqual(36);
  await lunch.click();
  await expect(page.getByRole('dialog', { name: 'Add to Lunch' })).toBeVisible();
});

test('tapping a dish opens its recipe', async ({ page }) => {
  await installMockBackend(page);
  await servePlan(page);
  await openPlanner(page);
  await page.locator('[data-plan-entry="p-dinner"]').getByRole('button', { name: /^Dinner Classic Margherita Pizza/ }).click();
  await expect(page.getByRole('dialog').getByRole('heading', { name: 'Classic Margherita Pizza' })).toBeVisible();
});

test('removing from the menu can be undone, and nothing is deleted then', async ({ page }) => {
  await installMockBackend(page);
  const { deleted } = await servePlan(page);
  await openPlanner(page);
  await page.getByRole('button', { name: 'Options for Classic Margherita Pizza' }).click();
  await page.getByRole('menuitem', { name: 'Remove from the plan' }).click();
  await expect(page.locator('[data-plan-entry="p-dinner"]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('[data-plan-entry="p-dinner"]')).toBeVisible();
  await page.waitForTimeout(5500);
  expect(deleted).toEqual([]);
});

test('without Undo the dish is deleted once the notice has run out', async ({ page }) => {
  await installMockBackend(page);
  const { deleted } = await servePlan(page);
  await openPlanner(page);
  await page.getByRole('button', { name: 'Options for Classic Margherita Pizza' }).click();
  await page.getByRole('menuitem', { name: 'Remove from the plan' }).click();
  await expect(page.locator('[data-plan-entry="p-dinner"]')).toHaveCount(0);
  expect(deleted, 'not before the Undo has had its time').toEqual([]);
  await expect.poll(() => deleted, { timeout: 8000 }).toEqual(['p-dinner']);
});

test('pulled far to the left a dish is removed; pulled a little it settles back', async ({ page }) => {
  await installMockBackend(page);
  await servePlan(page);
  await openPlanner(page);
  const row = '[data-plan-entry="p-dinner"]';

  await swipe(page, row, -40);
  await expect(page.locator(row)).toBeVisible();
  await expect.poll(() => page.locator(row).locator(':scope > div').last().evaluate((el) => (el as HTMLElement).style.translate)).toBe('');

  await swipe(page, row, -160);
  await expect(page.locator(row)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Undo' })).toBeVisible();
});

test('a connected account\'s dish can be read and opened, not changed', async ({ page }) => {
  await installMockBackend(page);
  await servePlan(page, [
    { id: 'p-theirs', date: day(2), meal_type: 'Breakfast', recipe_id: 'recipe-b', recipe: MOCK_RECIPES[1], servings: null, in_shopping: true, user_id: 'someone-else' },
  ]);
  await openPlanner(page);
  const theirs = page.locator('[data-plan-entry="p-theirs"]');
  await expect(theirs).toContainText('Avocado Toast');
  await expect(theirs.getByRole('button', { name: /^Options for / })).toHaveCount(0);
  await expect(theirs.getByRole('button', { name: /portions? of .*: change/ })).toHaveCount(0);
});

test('the week is much shorter than the grid was', async ({ page }) => {
  await installMockBackend(page);
  await servePlan(page);
  await openPlanner(page);
  // The grid made this page about 1940 px tall with two dishes planned.
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  expect(height).toBeLessThan(1600);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('on a computer the grid stays, with recipes to drag', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, hasTouch: false, isMobile: false });
  const page = await context.newPage();
  await installMockBackend(page);
  await servePlan(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Meal Planner' }).filter({ visible: true }).first().click();
  await expect(page.getByText('Draggable Recipes')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Add a recipe to / })).toHaveCount(28);
  await context.close();
});

test('a dish can be planned without a day, from the planner', async ({ page }) => {
  await installMockBackend(page);
  const { inserted } = await servePlan(page);
  await openPlanner(page);
  const noDay = page.locator('[data-plan-no-day]');
  await expect(noDay).toContainText('No day yet');
  await noDay.getByRole('button', { name: 'Plan without a day' }).click();
  const picker = page.getByRole('dialog', { name: 'Plan without a day' });
  await picker.getByRole('button', { name: /Avocado Toast/ }).click();
  await expect.poll(() => inserted).toEqual([{ date: null, meal_type: null, recipe_id: MOCK_RECIPES[1].id, user_id: 'mock-user-123' }]);
  await expect(noDay.getByRole('button', { name: 'Avocado Toast', exact: true })).toBeVisible();
});

test('a dish without a day is given one from its menu, and can go back', async ({ page }) => {
  await installMockBackend(page);
  const { plans } = await servePlan(page, [
    { id: 'p-open', date: null, meal_type: null, recipe_id: 'recipe-b', recipe: MOCK_RECIPES[1], servings: null, in_shopping: true, user_id: 'mock-user-123' },
  ]);
  await openPlanner(page);
  const noDay = page.locator('[data-plan-no-day]');
  await expect(noDay.locator('[data-plan-entry="p-open"]')).toContainText('Avocado Toast');

  await noDay.getByRole('button', { name: 'Options for Avocado Toast' }).click();
  await page.getByRole('menuitem', { name: 'Choose a day' }).click();
  const sheet = page.getByRole('dialog', { name: 'Choose a day' });
  await sheet.getByRole('radio', { name: 'Lunch' }).click();
  await sheet.getByRole('button', { name: /^Tomorrow/ }).click();
  await expect.poll(() => plans.find((p) => p.id === 'p-open')).toMatchObject({ date: day(1), meal_type: 'Lunch' });
  await expect(page.locator(`[data-plan-day="${day(1)}"] [data-plan-entry="p-open"]`)).toBeVisible();
  await expect(noDay.locator('[data-plan-entry="p-open"]')).toHaveCount(0);

  // And back: "Move to another day" offers "No day yet".
  await page.locator('[data-plan-entry="p-open"]').getByRole('button', { name: 'Options for Avocado Toast' }).click();
  await page.getByRole('menuitem', { name: 'Move to another day' }).click();
  await page.getByRole('dialog', { name: 'Choose a day' }).getByRole('button', { name: 'No day yet' }).click();
  await expect.poll(() => plans.find((p) => p.id === 'p-open')).toMatchObject({ date: null, meal_type: null });
  await expect(noDay.locator('[data-plan-entry="p-open"]')).toBeVisible();
});

test('from a recipe, "No day yet" plans it without a day', async ({ page }) => {
  await installMockBackend(page);
  const { inserted } = await servePlan(page);
  await page.goto('/');
  await page.getByText(MOCK_RECIPES[1].title).first().click();
  const recipe = page.getByRole('dialog');
  await recipe.getByRole('button', { name: 'Add to meal plan' }).click();
  await recipe.getByRole('combobox').first().selectOption({ label: 'No day yet' });
  await expect(recipe.getByRole('combobox', { name: 'Mealtime' })).toBeDisabled();
  await recipe.getByRole('button', { name: 'Add', exact: true }).click();
  await expect.poll(() => inserted).toEqual([{ date: null, meal_type: null, recipe_id: MOCK_RECIPES[1].id, user_id: 'mock-user-123' }]);
  await expect(page.getByText('Added to the plan, without a day yet')).toBeVisible();
});
