import { test, expect, type Page } from '@playwright/test';
import { installMockBackend, MOCK_RECIPES } from './support/mockBackend';

/**
 * A recipe in parts (dough, filling): each ingredient's `group` gives the
 * ingredient list a heading per part, in the recipe, in cook mode and on
 * paper, and the editor can set it. Before, the part sat in each
 * ingredient's details ("für den Teig") and the butter for the dough and the
 * butter for the filling were two lines told apart by the small print.
 */

const COOKIES = {
  ...MOCK_RECIPES[0],
  id: 'recipe-cookies',
  title: 'Franzbrötchen-Plätzchen',
  description: 'Mit Zimtfüllung.',
  servings: 4,
  original_servings: 4,
  ingredients: [
    { amount: '250 g', name: 'Mehl', details: '', group: 'Teig' },
    { amount: '80 g', name: 'weiche Butter', details: 'Zimmertemperatur', group: 'Teig' },
    { amount: '60 ml', name: 'Milch', details: '', group: 'Teig' },
    { amount: '75 g', name: 'weiche Butter', details: '', group: 'Füllung' },
    { amount: '75 g', name: 'brauner Zucker', details: '', group: 'Füllung' },
    { amount: '1 EL', name: 'Zimt', details: '', group: 'Füllung' },
  ],
  instructions: 'Für die Füllung Butter, Zucker und Zimt verrühren.\nAlle Zutaten für den Teig verkneten.\nDen Teig ausrollen und mit der Füllung bestreichen.',
  tags: [],
};

async function openRecipe(page: Page, width = 1280) {
  await page.setViewportSize({ width, height: 860 });
  await installMockBackend(page);
  await page.route('**/rest/v1/recipes?*', (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([COOKIES]) });
  });
  await page.goto('/');
  await page.locator('.recipe-card', { hasText: COOKIES.title }).getByText(COOKIES.title).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: COOKIES.title })).toBeVisible();
  return dialog;
}

test('the ingredient list has a heading per part, with that part\'s ingredients under it', async ({ page }) => {
  const dialog = await openRecipe(page);
  await expect(dialog.getByRole('heading', { level: 4 })).toHaveText(['Teig', 'Füllung']);
  const dough = dialog.getByRole('region', { name: 'Teig' });
  const filling = dialog.getByRole('region', { name: 'Füllung' });
  await expect(dough.getByRole('row')).toHaveCount(3);
  await expect(dough).toContainText('80 g');
  await expect(filling.getByRole('row')).toHaveCount(3);
  await expect(filling).toContainText('Zimt');

  // And on paper, under the same headings.
  const sheet = page.locator('.print-sheet');
  await expect(sheet.locator('.print-sheet-part-heading')).toHaveText(['Teig', 'Füllung']);
});

test('cook mode: the step takes the filling\'s butter, says so, and the list is in parts', async ({ page }) => {
  const dialog = await openRecipe(page);
  await dialog.getByRole('button', { name: 'Cook', exact: true }).click();
  const forStep = page.getByRole('region', { name: 'For this step' });
  // Butter is in both parts, so its chip names the part; the dough's butter is not offered.
  await expect(forStep.getByRole('button')).toHaveText(['75 gweiche Butter· Füllung', '75 gbrauner Zucker', '1 ELZimt']);

  await page.getByRole('button', { name: /Next/ }).click();
  await expect(forStep.getByRole('button')).toHaveText(['250 gMehl', '80 gweiche Butter· Teig', '60 mlMilch']);

  await page.getByRole('button', { name: /Next/ }).click();
  await expect(forStep).toHaveCount(0);

  await page.getByRole('button', { name: 'Show ingredients' }).click();
  const list = page.getByRole('region', { name: 'Ingredients' });
  await expect(list.getByRole('heading', { level: 3 })).toHaveText(['Teig', 'Füllung']);
});

test('the editor shows each ingredient\'s part, keeps it when saving, and a new row continues the last part', async ({ page }) => {
  const dialog = await openRecipe(page, 390);
  const patches: unknown[] = [];
  page.on('request', (request) => {
    if (request.method() === 'PATCH' && request.url().includes('/rest/v1/recipes')) patches.push(request.postDataJSON());
  });
  await dialog.getByTitle('More options').click();
  await page.getByRole('button', { name: 'Edit recipe' }).click();

  const part = (n: number) => page.getByLabel(`Part of the dish for ingredient ${n}`);
  await expect(part(1)).toHaveValue('Teig');
  await expect(part(4)).toHaveValue('Füllung');
  // Inside the form on a phone, not past its edge.
  const form = await page.getByLabel('Title').evaluate((el) => el.closest('[data-slot="dialog-content"]')!.getBoundingClientRect().right);
  const box = await part(4).boundingBox();
  expect(box!.x + box!.width).toBeLessThanOrEqual(form);

  await part(3).fill('Zum Bepinseln');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(part(7)).toHaveValue('Füllung');

  await page.getByRole('button', { name: 'Update Recipe' }).click();
  await expect(page.getByLabel('Title')).toBeHidden();
  const sent = patches.find((p) => Array.isArray((p as { ingredients?: unknown }).ingredients)) as { ingredients: { name: string; group?: string }[] };
  // The empty new row is left out; every kept row has its part.
  expect(sent.ingredients.map((i) => i.group)).toEqual(['Teig', 'Teig', 'Zum Bepinseln', 'Füllung', 'Füllung', 'Füllung']);
});

test('ingredients of no part in a recipe with parts are headed "Other ingredients", not left under the part above', async ({ page }) => {
  const noodles = {
    ...COOKIES,
    id: 'recipe-noodles',
    title: 'Dan Dan Nudeln',
    description: '',
    ingredients: [
      { amount: '5 EL', name: 'Tahini', details: '', group: 'Soße' },
      { amount: '2 EL', name: 'Sojasauce', details: '', group: 'Soße' },
      { amount: '200 g', name: 'Naturtofu', details: '' },
      { amount: '250 g', name: 'Nudeln', details: '' },
    ],
    instructions: 'Die Soße verrühren.\nDen Tofu anbraten.',
  };
  await page.setViewportSize({ width: 390, height: 844 });
  await installMockBackend(page);
  await page.route('**/rest/v1/recipes?*', (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([noodles]) });
  });
  await page.goto('/');
  await page.locator('.recipe-card', { hasText: noodles.title }).getByText(noodles.title).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { level: 4 })).toHaveText(['Soße', 'Other ingredients']);
  await expect(dialog.getByRole('region', { name: 'Other ingredients' }).getByRole('row')).toHaveCount(2);
  await expect(page.locator('.print-sheet-part-heading')).toHaveText(['Soße', 'Other ingredients']);

  await dialog.getByRole('button', { name: 'Cook', exact: true }).click();
  await page.getByRole('button', { name: 'Show ingredients' }).click();
  const list = page.getByRole('region', { name: 'Ingredients' });
  await expect(list.getByRole('heading', { level: 3 })).toHaveText(['Soße', 'Other ingredients']);
});

test('a recipe without parts looks as it always did', async ({ page }) => {
  await installMockBackend(page);
  await page.goto('/');
  await page.getByText('Classic Margherita Pizza').first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('table')).toHaveCount(1);
  await expect(dialog.getByRole('heading', { level: 4 })).toHaveCount(0);
});
