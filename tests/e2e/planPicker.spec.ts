import { test, expect, type Page } from '@playwright/test';
import { installMockBackend, MOCK_RECIPES } from './support/mockBackend';

/**
 * The meal planner's recipe picker on a phone, from a report on an iPhone:
 * the search field was focused on opening, so the keyboard came up at once
 * and covered the list the person wanted to choose from.
 *
 * Now: nothing is focused on opening; the recipes tagged for the meal come
 * first; the picker asks the table itself (every recipe, not the vault's
 * loaded pages under its filters); and it is a Sheet, which sits on the
 * keyboard once the search field is used.
 */
test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

/** A recipe the vault list does not hold: past its first page, or filtered out. */
const DAL = { ...MOCK_RECIPES[0], id: 'recipe-dal', title: 'Lentil Dal', tags: ['Dinner', 'Vegan'], is_favourite: false };

/** Answers the picker's own query (it names its columns) and records what it asked. */
async function servePicker(page: Page) {
  const asked: string[] = [];
  await page.route('**/rest/v1/recipes?*', async (route) => {
    const url = decodeURIComponent(route.request().url());
    if (!url.includes('select=id,title,image_url,sketch_url,cover_shows_dish,servings,yield_unit,tags,is_favourite')) return route.fallback();
    asked.push(url);
    const rows = [...MOCK_RECIPES, DAL]
      .filter((r) => !url.includes('search_text=ilike') || /mozz|dal/i.test(url) && (url.includes('dal') ? r.id === 'recipe-dal' : r.id === 'recipe-a'))
      .map(({ id, title, image_url, servings, tags, is_favourite, preferred_language, user_id }) => ({ id, title, image_url, servings, tags, is_favourite, preferred_language, user_id }));
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rows) });
  });
  return asked;
}

async function openBreakfast(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Planner' }).filter({ visible: true }).first().click();
  await page.getByRole('button', { name: /^Add a recipe to Breakfast on / }).first().click();
  const sheet = page.getByRole('dialog', { name: 'Add to Breakfast' });
  await expect(sheet).toBeVisible();
  return sheet;
}

test('opens with the list in view and no keyboard: nothing is focused to type in', async ({ page }) => {
  await installMockBackend(page);
  await servePicker(page);
  const sheet = await openBreakfast(page);
  await expect(sheet.getByText('Avocado Toast')).toBeVisible();
  const focused = await page.evaluate(() => document.activeElement?.tagName);
  expect(focused, 'a focused field brings up the keyboard on a phone').not.toBe('INPUT');
});

test('the recipes tagged for the meal come first, then all the others with favourites first', async ({ page }) => {
  await installMockBackend(page);
  await servePicker(page);
  const sheet = await openBreakfast(page);

  const suits = sheet.getByRole('region', { name: 'Suits Breakfast' });
  await expect(suits.getByRole('button')).toHaveText([/Avocado Toast/]);
  const rest = sheet.getByRole('region', { name: 'All other recipes' });
  // The pizza is a favourite, so it leads the rest; the dal is not.
  await expect(rest.getByRole('button')).toHaveText([/Classic Margherita Pizza/, /Lentil Dal/]);
});

test('lists every recipe from the table, and searches it there', async ({ page }) => {
  await installMockBackend(page);
  const asked = await servePicker(page);
  const sheet = await openBreakfast(page);
  // Not one of the vault's loaded recipes: the picker used to offer only those.
  await expect(sheet.getByText('Lentil Dal')).toBeVisible();

  await sheet.getByLabel('Search recipes…').fill('Dal');
  await expect(sheet.getByRole('button', { name: /Lentil Dal/ })).toBeVisible();
  await expect(sheet.getByText('Avocado Toast')).toHaveCount(0);
  expect(asked.some((url) => url.includes('search_text=ilike') && url.includes('dal')), 'searched with the vault\'s search, in the table').toBe(true);
});

test('with the keyboard open the picker sits on top of it, its field and list above it', async ({ page }) => {
  await installMockBackend(page);
  await servePicker(page);
  const sheet = await openBreakfast(page);
  await sheet.getByLabel('Search recipes…').tap();
  await expect(sheet.getByLabel('Search recipes…')).toBeFocused();

  // What an iPhone reports with its keyboard up: a shorter visual viewport.
  await page.evaluate((h) => {
    const vv = window.visualViewport!;
    Object.defineProperty(vv, 'height', { configurable: true, get: () => window.innerHeight - h });
    vv.dispatchEvent(new Event('resize'));
  }, 336);
  await expect.poll(async () => { const b = (await sheet.boundingBox())!; return Math.round(b.y + b.height); }).toBe(844 - 336);
  expect((await sheet.boundingBox())!.y).toBeGreaterThanOrEqual(0);
  await expect(sheet.getByLabel('Search recipes…')).toBeInViewport();
  await expect(sheet.getByText('Avocado Toast')).toBeInViewport();
});

test('choosing a recipe plans it and closes the picker', async ({ page }) => {
  await installMockBackend(page);
  await servePicker(page);
  const planned: unknown[] = [];
  await page.route('**/rest/v1/meal_plan*', async (route) => {
    if (route.request().method() === 'POST') planned.push(route.request().postDataJSON());
    return route.fallback();
  });
  const sheet = await openBreakfast(page);
  await sheet.getByRole('button', { name: /Avocado Toast/ }).click();
  await expect(sheet).toBeHidden();
  expect(JSON.stringify(planned)).toContain('recipe-b');
});

test('an open recipe does not put a focus ring on its ✕ after a tap', async ({ page }) => {
  // The browser's ring around the ✕, amber in Chromium, read as a favourite
  // button lying behind it. A tap now focuses the dialog itself.
  await installMockBackend(page);
  await page.goto('/');
  await page.getByText('Classic Margherita Pizza').first().tap();
  const close = page.getByTitle('Close').first();
  await expect(close).toBeVisible();
  await expect(close).not.toBeFocused();
  const ring = await close.evaluate((el) => el.matches(':focus-visible'));
  expect(ring).toBe(false);
  // Escape still closes it.
  await page.keyboard.press('Escape');
  await expect(close).toBeHidden();
});

test('on a computer, the list to drag from holds every recipe too', async ({ browser }) => {
  // The desktop's draggable list was the vault's loaded pages as well.
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, hasTouch: false, isMobile: false });
  const page = await context.newPage();
  await installMockBackend(page);
  await servePicker(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Meal Planner' }).filter({ visible: true }).first().click();
  await expect(page.locator('[draggable="true"]').filter({ hasText: 'Lentil Dal' })).toBeVisible();
  await context.close();
});

test('one serving is "1 Portion", not "1 Portionen"', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'de-DE', hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await installMockBackend(page);
  await servePicker(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Plan', exact: true }).filter({ visible: true }).first().click();
  await page.getByRole('button', { name: /^Rezept hinzufügen: Frühstück/ }).first().click();
  const sheet = page.getByRole('dialog', { name: 'Hinzufügen: Frühstück' });
  // Avocado Toast serves one; the pizza two.
  await expect(sheet.getByRole('button', { name: /Avocado Toast/ })).toContainText('Für 1 Portion');
  await expect(sheet.getByRole('button', { name: /Avocado Toast/ })).not.toContainText('Portionen');
  await expect(sheet.getByRole('button', { name: /Classic Margherita Pizza/ })).toContainText('Für 2 Portionen');
  await context.close();
});
