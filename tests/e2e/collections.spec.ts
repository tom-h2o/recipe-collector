import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { installMockBackend, MOCK_RECIPES } from './support/mockBackend';

/**
 * Collections: a shelf of cards above the filters, each with up to four of its
 * recipes' pictures, that folds away and stays folded on the device; an open
 * collection's own head; and in a recipe one row that opens a sheet with a
 * tick per collection. They used to be a row of chips, with rename and delete
 * as icons that only appeared on mouse hover.
 *
 * The tables here behave like tables: rows are stored, changed and removed.
 */
interface Row { id: string; name: string; user_id: string; created_at: string }
interface Link { collection_id: string; recipe_id: string }

/** A recipe in a collection that is not in the loaded list (an older one). */
const OLDER = { id: 'recipe-old', image_url: 'https://pictures.test/old.jpg', sketch_url: null, cover_shows_dish: null };

async function open(
  page: Page,
  { names = ['Weeknight', 'Baking', 'For guests'], links: initialLinks = [] as Link[], width = 390 } = {},
) {
  await page.setViewportSize({ width, height: 844 });
  await installMockBackend(page);
  const rows: Row[] = names.map((name, i) => ({ id: `c${i + 1}`, name, user_id: 'u', created_at: `2026-01-0${i + 1}` }));
  const links: Link[] = [...initialLinks];
  let next = rows.length + 1;

  await page.route('https://pictures.test/**', (route) => route.fulfill({ status: 404, body: '' }));
  await page.route('**/rest/v1/collections*', async (route) => {
    const request = route.request();
    const id = new URL(request.url()).searchParams.get('id')?.replace('eq.', '');
    const json = (body: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (request.method() === 'POST') {
      const row: Row = { id: `c${next++}`, name: (request.postDataJSON() as { name: string }).name, user_id: 'u', created_at: '2026-02-01' };
      rows.push(row);
      return json(row, 201);
    }
    if (request.method() === 'PATCH') {
      const row = rows.find((r) => r.id === id);
      if (row) row.name = (request.postDataJSON() as { name: string }).name;
      return json([]);
    }
    if (request.method() === 'DELETE') {
      const at = rows.findIndex((r) => r.id === id);
      if (at >= 0) rows.splice(at, 1);
      return json([]);
    }
    return json(rows);
  });
  await page.route('**/rest/v1/recipe_collections*', async (route) => {
    const request = route.request();
    if (request.method() === 'POST') {
      links.unshift(request.postDataJSON() as Link);
      return route.fulfill({ status: 201, contentType: 'application/json', body: '[]' });
    }
    if (request.method() === 'DELETE') {
      const params = new URL(request.url()).searchParams;
      const at = links.findIndex((l) => `eq.${l.collection_id}` === params.get('collection_id') && `eq.${l.recipe_id}` === params.get('recipe_id'));
      if (at >= 0) links.splice(at, 1);
      return route.fulfill({ status: 204, body: '' });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(links) });
  });
  // The covers' own query: the pictures of every recipe in a collection. A
  // recipe id it does not answer for counts as deleted.
  const pictureQueries: string[] = [];
  await page.route(
    (url) => url.pathname.endsWith('/rest/v1/recipes') && (url.searchParams.get('select') ?? '').startsWith('id,image_url'),
    async (route) => {
      pictureQueries.push(route.request().url());
      const asked = (new URL(route.request().url()).searchParams.get('id') ?? '').replace(/^in\.\(|\)$/g, '').split(',');
      const known = [...MOCK_RECIPES.map((r) => ({ id: r.id, image_url: r.image_url, sketch_url: null, cover_shows_dish: null })), OLDER];
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(known.filter((r) => asked.includes(r.id))) });
    },
  );

  await page.goto('/');
  await expect(page.locator('.recipe-card').first()).toBeVisible();
  return { rows, links, pictureQueries, shelf: page.getByRole('region', { name: /Collections/ }) };
}

test.beforeEach(async ({ page }) => {
  // Each test starts with the shelf open; folding is remembered per device.
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('kept-fold')) localStorage.removeItem('sk-collections-folded');
  });
});

test('the shelf shows a card per collection with its size, and a card to make one, inside a phone screen', async ({ page }) => {
  const { shelf } = await open(page, { links: [{ collection_id: 'c1', recipe_id: 'recipe-a' }, { collection_id: 'c1', recipe_id: 'recipe-b' }] });
  await expect(shelf.getByRole('heading', { name: 'Collections' })).toBeVisible();
  const cards = shelf.locator('#collections-shelf > button');
  await expect(cards).toHaveText([/^Weeknight2 recipes$/, /^Baking0 recipes$/, /^For guests0 recipes$/, /^New collection$/]);
  // One row, scrolling sideways inside the shelf, never the page.
  const tops = await cards.evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top)));
  expect(new Set(tops).size, 'the shelf wraps').toBe(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  // Rename and delete are not on the cards.
  await expect(shelf.getByRole('button', { name: /^Rename|^Delete/ })).toHaveCount(0);
});

test('a cover shows recipes the list has not loaded, and a deleted recipe is not counted', async ({ page }) => {
  const { shelf, pictureQueries } = await open(page, {
    links: [
      { collection_id: 'c1', recipe_id: 'recipe-old' },
      { collection_id: 'c1', recipe_id: 'deleted-long-ago' },
    ],
  });
  const card = shelf.getByRole('button', { name: /^Weeknight/ });
  await expect(card).toHaveText(/1 recipe$/);
  await expect(card.locator('img')).toHaveAttribute('src', OLDER.image_url);
  expect(pictureQueries).toHaveLength(1);
});

test('with no collections there is no shelf, and a recipe offers to start one', async ({ page }) => {
  const { shelf } = await open(page, { names: [] });
  await expect(shelf).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'New collection' })).toHaveCount(0);
  await page.locator('.recipe-card').first().getByText('Classic Margherita Pizza').click();
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Add to a collection' })).toBeVisible();
});

test('the heading folds the shelf away, and it stays folded after a reload', async ({ page }) => {
  const { shelf } = await open(page);
  const toggle = shelf.getByRole('button', { name: /^Collections/ });
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  // From the top of the page, not of the window: a scroll between the two
  // measurements (a click scrolls its target into view) must not count.
  const firstCardTop = async () => page.locator('.recipe-card').first().evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
  // Measured once the list has settled: a card read while the list is redrawn
  // has no box (top 0), which made this test fail about one run in six.
  let openTop = 0;
  await expect(async () => {
    const first = await firstCardTop();
    await page.waitForTimeout(100);
    const second = await firstCardTop();
    expect(first).toBeGreaterThan(0);
    expect(second).toBe(first);
    openTop = second;
  }).toPass({ timeout: 10000 });

  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(toggle).toHaveText('Collections3');
  await expect(shelf.getByRole('button', { name: /^Weeknight/ })).toBeHidden();
  await expect(shelf.getByRole('button', { name: 'Edit collections' })).toHaveCount(0);
  await expect.poll(async () => {
    const top = await firstCardTop();
    return top > 0 ? openTop - top : -1;
  }, { message: 'folding should give the recipes the room' }).toBeGreaterThan(150);

  await page.evaluate(() => sessionStorage.setItem('kept-fold', '1'));
  await page.reload();
  await expect(page.locator('.recipe-card').first()).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');

  await toggle.click();
  await expect(shelf.getByRole('button', { name: /^Weeknight/ })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('sk-collections-folded'))).toBeNull();
});

test('a card opens the collection with its own head; the arrow goes back to all recipes', async ({ page }) => {
  const { shelf } = await open(page, { links: [{ collection_id: 'c2', recipe_id: 'recipe-a' }] });
  await shelf.getByRole('button', { name: /^Baking/ }).click();
  await expect(page.getByRole('heading', { name: 'Baking' })).toBeVisible();
  await expect(page.getByText('1 recipe', { exact: true })).toBeVisible();
  await expect(shelf).toHaveCount(0);
  await page.getByRole('button', { name: 'All recipes' }).click();
  await expect(shelf.getByRole('button', { name: /^Baking/ })).toBeVisible();
});

test('the + card asks for the name in a sheet and adds the card', async ({ page }) => {
  const { rows, shelf } = await open(page);
  await shelf.getByRole('button', { name: 'New collection' }).click();
  const sheet = page.getByRole('dialog', { name: 'New collection' });
  await expect(sheet.getByRole('button', { name: 'Create' })).toBeDisabled();
  await sheet.getByLabel('Collection name').fill('Summer');
  await sheet.getByRole('button', { name: 'Create' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(shelf.getByRole('button', { name: /^Summer/ })).toBeVisible();
  expect(rows.map((r) => r.name)).toContain('Summer');
});

test('Edit renames a collection', async ({ page }) => {
  const { rows, shelf } = await open(page);
  await shelf.getByRole('button', { name: 'Edit collections' }).click();
  const sheet = page.getByRole('dialog', { name: 'Collections' });
  await sheet.getByRole('button', { name: 'Rename Baking' }).click();
  await sheet.getByLabel('New name for Baking').fill('Bread and cake');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet.getByText('Bread and cake')).toBeVisible();
  expect(rows.find((r) => r.id === 'c2')?.name).toBe('Bread and cake');
  await page.keyboard.press('Escape');
  await expect(shelf.getByRole('button', { name: /^Bread and cake/ })).toBeVisible();
});

test('deleting asks first: "Keep it" keeps it, "Delete" removes it', async ({ page }) => {
  const { rows, shelf } = await open(page);
  await shelf.getByRole('button', { name: 'Edit collections' }).click();
  const list = page.getByRole('dialog', { name: 'Collections' });
  await list.getByRole('button', { name: 'Delete Baking' }).click();

  const confirm = page.getByRole('dialog', { name: 'Delete “Baking”?' });
  await expect(confirm).toBeVisible();
  expect(rows).toHaveLength(3);
  await confirm.getByRole('button', { name: 'Keep it' }).click();
  await expect(list.getByText('Baking')).toBeVisible();
  expect(rows).toHaveLength(3);

  await list.getByRole('button', { name: 'Delete Baking' }).click();
  await confirm.getByRole('button', { name: 'Delete', exact: true }).click();
  // Back on the list once the delete has gone through.
  await expect(list.getByRole('button', { name: 'Rename Weeknight' })).toBeVisible();
  await expect(list.getByText('Baking')).toHaveCount(0);
  expect(rows.map((r) => r.name)).toEqual(['Weeknight', 'For guests']);
  await page.keyboard.press('Escape');
  await expect(shelf.getByRole('button', { name: /^Baking/ })).toHaveCount(0);
});

test('deleting the open collection goes back to all recipes', async ({ page }) => {
  const { shelf } = await open(page);
  await shelf.getByRole('button', { name: /^Baking/ }).click();
  await page.getByRole('button', { name: 'Edit collections' }).click();
  const list = page.getByRole('dialog', { name: 'Collections' });
  await list.getByRole('button', { name: 'Delete Baking' }).click();
  await page.getByRole('dialog', { name: 'Delete “Baking”?' }).getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(list.getByText('Baking')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'All recipes' })).toHaveCount(0);
  await expect(shelf.getByRole('button', { name: /^Weeknight/ })).toBeVisible();
});

test('in a recipe, one row opens a sheet of ticks: a tap puts it in or takes it out at once', async ({ page }) => {
  const { links, shelf } = await open(page);
  await page.locator('.recipe-card').first().getByText('Classic Margherita Pizza').click();
  const recipe = page.getByRole('dialog').first();
  await recipe.getByRole('button', { name: 'Add to a collection' }).click();

  const sheet = page.getByRole('dialog', { name: 'Collections' });
  const baking = sheet.getByRole('button', { name: /^Baking/ });
  await expect(baking).toHaveAttribute('aria-pressed', 'false');
  await baking.click();
  await expect(baking).toHaveAttribute('aria-pressed', 'true');
  await expect(baking).toHaveText(/1 recipe/);
  expect(links).toEqual([{ collection_id: 'c2', recipe_id: 'recipe-a' }]);

  await sheet.getByRole('button', { name: /^For guests/ }).click();
  await expect.poll(() => links.length).toBe(2);
  await baking.click();
  await expect(baking).toHaveAttribute('aria-pressed', 'false');
  expect(links).toEqual([{ collection_id: 'c3', recipe_id: 'recipe-a' }]);

  // Escape closes the sheet, not the recipe, which now says where it is.
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await expect(recipe.getByRole('button', { name: /In collections\s*For guests/ })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(shelf.getByRole('button', { name: /^For guests/ })).toHaveText(/1 recipe$/);
});

test('a recipe can start a new collection from its sheet, and is put into it', async ({ page }) => {
  const { rows, links } = await open(page, { names: [] });
  await page.locator('.recipe-card').first().getByText('Classic Margherita Pizza').click();
  const recipe = page.getByRole('dialog').first();
  await recipe.getByRole('button', { name: 'Add to a collection' }).click();
  const sheet = page.getByRole('dialog', { name: 'Collections' });
  await expect(sheet.getByText('Give your first collection a name, and this recipe goes into it.')).toBeVisible();
  await sheet.getByRole('button', { name: 'New collection' }).click();
  await sheet.getByLabel('New collection name').fill('Pizza night');
  await sheet.getByRole('button', { name: 'Add', exact: true }).click();

  await expect.poll(() => rows.map((r) => r.name)).toEqual(['Pizza night']);
  await expect.poll(() => links.length).toBe(1);
  expect(links[0].collection_id).toBe(rows[0].id);
  await expect(sheet.getByRole('button', { name: /^Pizza night/ })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await expect(recipe.getByRole('button', { name: /In collections\s*Pizza night/ })).toBeVisible();
});

test('a tick that cannot be saved says so and stays as it was', async ({ page }) => {
  await open(page);
  await page.route('**/rest/v1/recipe_collections*', (route) =>
    route.request().method() === 'POST' ? route.fulfill({ status: 500, body: '{}' }) : route.fallback());
  await page.locator('.recipe-card').first().getByText('Classic Margherita Pizza').click();
  await page.getByRole('dialog').first().getByRole('button', { name: 'Add to a collection' }).click();
  const baking = page.getByRole('dialog', { name: 'Collections' }).getByRole('button', { name: /^Baking/ });
  await baking.click();
  await expect(page.getByText('The collection could not be changed. Check the connection and try again.')).toBeVisible();
  await expect(baking).toHaveAttribute('aria-pressed', 'false');
});

test('the shelf and an open collection pass the accessibility audit', async ({ page }) => {
  const { shelf } = await open(page, { links: [{ collection_id: 'c1', recipe_id: 'recipe-old' }] });
  const audit = async () => {
    await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    return violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id);
  };
  expect(await audit()).toEqual([]);
  await shelf.getByRole('button', { name: /^Weeknight/ }).click();
  await expect(page.getByRole('heading', { name: 'Weeknight' })).toBeVisible();
  expect(await audit()).toEqual([]);
});
