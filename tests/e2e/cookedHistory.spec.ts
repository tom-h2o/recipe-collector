import { test, expect, type Page } from '@playwright/test';
import { installMockBackend, MOCK_RECIPES } from './support/mockBackend';

/**
 * Cooked history (migration 0097): the reader marks the days they cooked a
 * recipe. Under the title one line says when and how often, with Cooked
 * today; the same button sits after the last step; the line opens the days;
 * closing cook mode after its last step offers it once.
 *
 * `recipe_cooked` here behaves like the table: rows are stored and removed,
 * one per recipe and day, and the list's computed fields come from them.
 */
interface Row { recipe_id: string; cooked_on: string }

function day(offset = 0): string {
  const now = new Date();
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

async function setUp(page: Page, { rows: initial = [] as Row[], width = 390, locale }: { rows?: Row[]; width?: number; locale?: 'de' } = {}) {
  await page.setViewportSize({ width, height: 844 });
  await installMockBackend(page);
  if (locale) await page.addInitScript(() => window.localStorage.setItem('sk-language', 'de'));
  const rows: Row[] = [...initial];
  const lists: string[] = [];

  // The list, with each recipe's last_cooked and cooked_count from the rows.
  await page.route(
    (url) => url.pathname.endsWith('/rest/v1/recipes') && (url.searchParams.get('select') ?? '').includes('last_cooked'),
    async (route) => {
      lists.push(route.request().url());
      const body = MOCK_RECIPES.map((r) => {
        const mine = rows.filter((x) => x.recipe_id === r.id).map((x) => x.cooked_on).sort().reverse();
        return { ...r, last_cooked: mine[0] ?? null, cooked_count: mine.length };
      });
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    },
  );
  await page.route('**/rest/v1/recipe_cooked*', async (route) => {
    const request = route.request();
    const params = new URL(request.url()).searchParams;
    const json = (body: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    const recipeId = params.get('recipe_id')?.replace('eq.', '');
    if (request.method() === 'POST') {
      const row = request.postDataJSON() as Row;
      if (rows.some((r) => r.recipe_id === row.recipe_id && r.cooked_on === row.cooked_on)) return json([], 201);
      rows.push(row);
      return json([{ cooked_on: row.cooked_on }], 201);
    }
    if (request.method() === 'DELETE') {
      const on = params.get('cooked_on')?.replace('eq.', '');
      const at = rows.findIndex((r) => r.recipe_id === recipeId && r.cooked_on === on);
      if (at < 0) return json([]);
      rows.splice(at, 1);
      return json([{ cooked_on: on }]);
    }
    return json(rows.filter((r) => r.recipe_id === recipeId).map((r) => ({ cooked_on: r.cooked_on })).sort((a, b) => (a.cooked_on < b.cooked_on ? 1 : -1)));
  });

  await page.goto('/');
  await expect(page.locator('.recipe-card').first()).toBeVisible();
  return { rows, lists };
}

async function openPizza(page: Page) {
  await page.getByText('Classic Margherita Pizza').first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.locator('[data-cooked-line]')).toBeVisible();
  return dialog;
}

const toast = (page: Page) => page.locator('[data-sonner-toast]');

test('marks a recipe cooked from the line, and Undo takes it back', async ({ page }) => {
  const { rows } = await setUp(page);
  const dialog = await openPizza(page);
  const line = dialog.locator('[data-cooked-line]');
  await expect(line).toContainText('Never cooked');

  await line.getByRole('button', { name: 'Cooked today', exact: true }).click();
  await expect(line).toContainText('Cooked today · 1×');
  await expect(line.getByRole('button', { name: 'Cooked today', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => rows).toEqual([{ recipe_id: 'recipe-a', cooked_on: day() }]);

  await toast(page).getByRole('button', { name: 'Undo' }).click();
  await expect(line).toContainText('Never cooked');
  await expect.poll(() => rows).toEqual([]);
});

test('a second tap says it is marked and stores nothing', async ({ page }) => {
  const { rows } = await setUp(page, { rows: [{ recipe_id: 'recipe-a', cooked_on: day() }, { recipe_id: 'recipe-a', cooked_on: day(-21) }] });
  const dialog = await openPizza(page);
  const line = dialog.locator('[data-cooked-line]');
  await expect(line).toContainText('Cooked today · 2×');
  await line.getByRole('button', { name: 'Cooked today', exact: true }).click();
  await expect(toast(page)).toContainText('Already marked as cooked today.');
  await expect.poll(() => rows).toHaveLength(2);
  // Marked today: the button after the steps shows the same done state.
  await expect(dialog.locator('[data-cooked-after-steps]').getByRole('button', { name: 'Cooked today', exact: true })).toHaveAttribute('aria-pressed', 'true');
});

test('"Done? Cooked today" after the last step marks it', async ({ page }) => {
  const { rows } = await setUp(page, { rows: [{ recipe_id: 'recipe-a', cooked_on: day(-21) }] });
  const dialog = await openPizza(page);
  await expect(dialog.locator('[data-cooked-line]')).toContainText('Last cooked 3 weeks ago · 1×');
  const after = dialog.locator('[data-cooked-after-steps]');
  await expect(after).toContainText('Done?');
  await after.getByRole('button', { name: 'Cooked today', exact: true }).click();
  await expect(dialog.locator('[data-cooked-line]')).toContainText('Cooked today · 2×');
  // Same behaviour, same state: it stays, done.
  await expect(after.getByRole('button', { name: 'Cooked today', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => rows.map((r) => r.cooked_on)).toEqual([day(-21), day()]);
});

test('the line opens the days: one removed, one added', async ({ page }) => {
  const { rows } = await setUp(page, { rows: [{ recipe_id: 'recipe-a', cooked_on: day(-3) }, { recipe_id: 'recipe-a', cooked_on: day(-40) }] });
  const dialog = await openPizza(page);
  await dialog.locator('[data-cooked-line]').getByRole('button', { name: /Show the days cooked/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Cooked' });
  const list = sheet.getByRole('list', { name: 'Days cooked' });
  await expect(list.getByRole('listitem')).toHaveCount(2);

  await list.getByRole('button', { name: /^Remove/ }).first().click();
  await expect(list.getByRole('listitem')).toHaveCount(1);
  await expect.poll(() => rows.map((r) => r.cooked_on)).toEqual([day(-40)]);

  await sheet.getByRole('button', { name: 'Add another day' }).click();
  await sheet.getByLabel('Day cooked').fill(day(-1));
  await sheet.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(list.getByRole('listitem')).toHaveCount(2);
  await expect.poll(() => rows.map((r) => r.cooked_on).sort()).toEqual([day(-40), day(-1)]);

  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await expect(dialog.locator('[data-cooked-line]')).toContainText('Last cooked yesterday · 2×');
});

test('closing cook mode after the last step offers to mark it', async ({ page }) => {
  const { rows } = await setUp(page);
  const dialog = await openPizza(page);
  await dialog.getByRole('button', { name: 'Bake', exact: true }).click();
  await page.getByRole('button', { name: 'Exit baking mode' }).click();
  await expect(toast(page)).toContainText('Mark as cooked today?');
  await toast(page).getByRole('button', { name: 'Cooked today', exact: true }).click();
  await expect(dialog.locator('[data-cooked-line]')).toContainText('Cooked today · 1×');
  await expect.poll(() => rows).toEqual([{ recipe_id: 'recipe-a', cooked_on: day() }]);
});

test('fits a 320 px phone, in German', async ({ page }) => {
  await setUp(page, { width: 320, locale: 'de', rows: [{ recipe_id: 'recipe-a', cooked_on: day(-90) }] });
  await page.getByText('Classic Margherita Pizza').first().click();
  const dialog = page.getByRole('dialog');
  const line = dialog.locator('[data-cooked-line]');
  await expect(line).toContainText('Zuletzt vor 3 Monaten gekocht · 1×');
  await expect(line.getByRole('button', { name: 'Heute gekocht', exact: true })).toBeVisible();
  const box = await line.boundingBox();
  const width = await dialog.evaluate((el) => el.getBoundingClientRect().width);
  expect(box!.x + box!.width).toBeLessThanOrEqual(width);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test('a card says when it was cooked, and follows a new mark without a reload', async ({ page }) => {
  await setUp(page, { rows: [{ recipe_id: 'recipe-b', cooked_on: day(-21) }] });
  const toast = page.locator('.recipe-card').filter({ hasText: 'Avocado Toast' });
  const pizza = page.locator('.recipe-card').filter({ hasText: 'Classic Margherita Pizza' });
  await expect(toast.locator('[data-cooked-ago]')).toHaveText('cooked 3 wk. ago');
  // Never cooked: the card says nothing.
  await expect(pizza.locator('[data-cooked-ago]')).toHaveCount(0);

  const dialog = await openPizza(page);
  await dialog.locator('[data-cooked-line]').getByRole('button', { name: 'Cooked today', exact: true }).click();
  await expect(dialog.locator('[data-cooked-line]')).toContainText('Cooked today · 1×');
  await page.keyboard.press('Escape');
  await expect(pizza.locator('[data-cooked-ago]')).toHaveText('cooked today');
});

test('the Filters sheet has a Cooked group, and the sort a Recently cooked order', async ({ page }) => {
  const { lists } = await setUp(page);
  await page.getByRole('button', { name: /^Filters/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Filters' });
  const group = sheet.getByRole('group', { name: 'Cooked' });
  await group.getByRole('button', { name: 'Never cooked' }).click();
  await expect.poll(() => lists.at(-1) ?? '').toContain('last_cooked=is.null');
  await group.getByRole('button', { name: 'Not cooked for a while' }).click();
  await expect.poll(() => decodeURIComponent(lists.at(-1) ?? '')).toMatch(/or=\(last_cooked\.is\.null,last_cooked\.lt\.\d{4}-\d{2}-\d{2}\)/);
  expect(decodeURIComponent(lists.at(-1)!)).not.toContain('last_cooked=is.null');
  await sheet.getByRole('button', { name: 'Show recipes' }).click();
  // The choice shows in the row, by itself.
  await expect(page.getByRole('button', { name: 'Cooked: Not cooked for a while' })).toBeVisible();

  await page.getByRole('button', { name: /^Sort recipes/ }).click();
  await page.getByRole('menuitemradio', { name: 'Recently cooked' }).click();
  await expect.poll(() => decodeURIComponent(lists.at(-1) ?? '')).toContain('order=last_cooked.desc.nullslast,created_at.desc');
});
