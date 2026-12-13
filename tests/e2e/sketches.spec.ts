import { test, expect, type Page } from '@playwright/test';
import { installMockBackend, MOCK_RECIPES } from './support/mockBackend';
import { openAdmin } from './support/nav';

/**
 * Drawings of dishes (migration 0085): a drawing takes the place of a cover
 * that is a handwritten card, and the admin turns drawing on in System.
 */

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const CARD = 'https://proj.supabase.co/storage/v1/object/public/recipe-images/card.jpg';
const SKETCH = 'https://proj.supabase.co/storage/v1/object/public/recipe-images/sketches/recipe-a-1.png';

async function withPictures(page: Page, fields: Record<string, unknown>) {
  await page.route('**/storage/v1/object/public/recipe-images/**', (route) => route.fulfill({ status: 200, contentType: 'image/png', body: PNG }));
  const recipes = MOCK_RECIPES.map((r, i) => (i === 0 ? { ...r, ...fields } : r));
  await page.route((url) => url.pathname.endsWith('/rest/v1/recipes'), (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(recipes) }));
}

test('a handwritten card gives way to its drawing, on the card and in the recipe', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await installMockBackend(page);
  await withPictures(page, { image_url: CARD, cover_shows_dish: false, sketch_url: SKETCH });
  await page.goto('/');
  const card = page.locator('.recipe-card', { hasText: 'Classic Margherita Pizza' });
  await expect(card.locator('[data-card-picture="sketch"] img')).toHaveAttribute('src', SKETCH);
  await card.click();
  await expect(page.getByRole('dialog').locator('[data-hero="photo"] img')).toHaveAttribute('src', SKETCH);
});

test('without a drawing yet, the card is still shown, and a photo of the dish always is', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await installMockBackend(page);
  await withPictures(page, { image_url: CARD, cover_shows_dish: false, sketch_url: null });
  await page.goto('/');
  const card = page.locator('.recipe-card', { hasText: 'Classic Margherita Pizza' });
  await expect(card.locator('[data-card-picture="photo"] img')).toHaveAttribute('src', CARD);
});

async function openSystem(page: Page, sketches: { model: string | null; style?: string; drawn: number; restyle?: number; remaining: number }) {
  await page.setViewportSize({ width: 1280, height: 900 });
  await installMockBackend(page);
  const calls: string[] = [];
  // The rest of the System tab is not what this file is about.
  await page.route((url) => url.pathname === '/api/account' && url.searchParams.get('tab') === 'health', (route) =>
    route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'Request failed.' }) }));
  await page.route((url) => url.pathname === '/api/account' && url.searchParams.get('tab') === 'sketches', (route) => {
    calls.push(`${route.request().method()} tab=sketches`);
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ...sketches, results: [] }) });
  });
  await page.goto('/');
  await expect(page.getByText('Classic Margherita Pizza')).toBeVisible();
  await openAdmin(page);
  await page.getByRole('tab', { name: 'System' }).click();
  const card = page.getByRole('region', { name: 'Drawings of dishes' });
  await expect(card).toBeVisible();
  return { card, calls };
}

test('the drawings card opens off, by counting only, and cannot draw until a model is chosen', async ({ page }) => {
  const { card, calls } = await openSystem(page, { model: null, drawn: 0, remaining: 14 });
  await expect(card.getByRole('status')).toHaveText('0 drawn so far, 14 recipes to look at.');
  await expect(card.getByLabel('Image model')).toHaveValue('');
  await expect(card.getByRole('button', { name: 'Draw missing pictures' })).toBeDisabled();
  // Counting only: a GET (twice in development, where React runs effects twice).
  expect(calls.length).toBeGreaterThan(0);
  expect(new Set(calls)).toEqual(new Set(['GET tab=sketches']));

  const posted: unknown[] = [];
  await page.route((url) => url.searchParams.get('action') === 'sketch-model', (route) => {
    posted.push(route.request().postDataJSON());
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ model: 'gemini-nano-banana-3' }) });
  });
  await card.getByLabel('Image model').selectOption('gemini-nano-banana-3');
  await expect(card.getByRole('button', { name: 'Draw missing pictures' })).toBeEnabled();
  expect(posted).toEqual([{ model: 'gemini-nano-banana-3' }]);
});

// Migration 0092: the style every new picture is made in, chosen beside the model.
test('the style of new pictures is chosen in the same card, and a refusal is said', async ({ page }) => {
  const { card } = await openSystem(page, { model: 'gemini-nano-banana-3', style: 'cezanne', drawn: 3, remaining: 0 });
  // The styles are offered in order; Surprise me comes later.
  await expect(card.getByLabel('Picture style').locator('option')).toHaveText(['Baroque', 'Impressionism', 'Post-Impressionism', 'Cubism', 'Pop Art', 'Modern']);
  const style = card.getByLabel('Picture style');
  await expect(style).toHaveValue('cezanne');
  await expect(style.locator('option:checked')).toHaveText('Post-Impressionism');
  await expect(card.getByText('New pictures are made in this style, each dish in a setting of its own.', { exact: false })).toBeVisible();

  const posted: unknown[] = [];
  let refuse = false;
  await page.route((url) => url.searchParams.get('action') === 'sketch-style', (route) => {
    posted.push(route.request().postDataJSON());
    return refuse
      ? route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ error: 'Forbidden' }) })
      : route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ style: 'baroque' }) });
  });
  await style.selectOption({ label: 'Baroque' });
  await expect(style).toHaveValue('baroque');
  await expect(style).toBeEnabled();
  expect(posted).toEqual([{ style: 'baroque' }]);

  refuse = true;
  await style.selectOption('cezanne');
  await expect(card.getByRole('alert')).toBeVisible();
  // Not saved: the menu goes back to what is stored.
  await expect(style).toHaveValue('baroque');
});

test('a card answered before migration 0092 shows the default, the still life', async ({ page }) => {
  const { card } = await openSystem(page, { model: null, drawn: 0, remaining: 0 });
  await expect(card.getByLabel('Picture style')).toHaveValue('cezanne');
});

test('drawing runs until none are left, and a refused drawing is said, the recipe keeping its photo', async ({ page }) => {
  const { card } = await openSystem(page, { model: 'gemini-nano-banana-3', drawn: 0, remaining: 3 });
  const answers = [
    { model: 'gemini-nano-banana-3', drawn: 1, remaining: 1, results: [
      { id: '00000000-0000-4000-8000-000000000001', title: 'Pizza', outcome: 'drawn' },
      { id: '00000000-0000-4000-8000-000000000002', title: 'Omas Kuchen', outcome: 'failed', error: 'Billing required' },
    ] },
    { model: 'gemini-nano-banana-3', drawn: 1, remaining: 0, results: [
      { id: '00000000-0000-4000-8000-000000000003', title: 'Soup', outcome: 'cover-shows-dish' },
    ] },
  ];
  const bodies: unknown[] = [];
  await page.route((url) => url.searchParams.get('action') === 'sketches', (route) => {
    bodies.push(route.request().postDataJSON());
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(answers.shift()) });
  });
  await card.getByRole('button', { name: 'Draw missing pictures' }).click();
  await expect(card.getByRole('status')).toHaveText('1 drawn so far, 0 recipes to look at. 1 new in this run.');
  await expect(card.getByRole('alert')).toContainText('1 could not be drawn; they keep their photo.');
  await expect(card.getByRole('alert')).toContainText('Omas Kuchen: Billing required');
  // The failed recipe is left out of the rest of the run.
  expect(bodies).toEqual([{ limit: 2, skip: [] }, { limit: 2, skip: ['00000000-0000-4000-8000-000000000002'] }]);
});

// Recipes whose picture is a drawing in another style are painted again in the
// chosen one, the old picture staying among their photos.
test('recipes shown with a picture in another style can be painted again, until none are left', async ({ page }) => {
  const { card } = await openSystem(page, { model: 'gemini-nano-banana-3', style: 'cezanne', drawn: 11, restyle: 3, remaining: 0 });
  await expect(card.getByText('3 recipes show a picture in another style.', { exact: false })).toBeVisible();
  const answers = [
    { results: [
      { id: '00000000-0000-4000-8000-000000000001', title: 'Nussecken', outcome: 'drawn' },
      { id: '00000000-0000-4000-8000-000000000002', title: 'Mousse', outcome: 'failed', error: 'IMAGE_SAFETY' },
    ], remaining: 2 },
    // The server counts without the recipes this run skips.
    { results: [{ id: '00000000-0000-4000-8000-000000000003', title: 'Zimtsterne', outcome: 'drawn' }], remaining: 0 },
  ];
  const bodies: unknown[] = [];
  await page.route((url) => url.searchParams.get('action') === 'restyle', (route) => {
    bodies.push(route.request().postDataJSON());
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(answers.shift()) });
  });
  await card.getByRole('button', { name: 'Paint again in this style' }).click();
  await expect(card.getByRole('status').filter({ hasText: '2 new in this run.' })).toBeVisible();
  await expect(card.getByText('in another style', { exact: false })).toHaveCount(0);
  await expect(card.getByRole('alert')).toContainText('1 could not be painted again; they keep their picture.');
  await expect(card.getByRole('alert')).toContainText('Mousse: IMAGE_SAFETY');
  // The failed recipe is left out of the rest of the run.
  expect(bodies).toEqual([{ limit: 2, skip: [] }, { limit: 2, skip: ['00000000-0000-4000-8000-000000000002'] }]);
  await expect(card.getByRole('button', { name: 'Paint again in this style' })).toHaveCount(0);
});

test('with every picture in the chosen style, nothing is offered to paint again', async ({ page }) => {
  const { card } = await openSystem(page, { model: 'gemini-nano-banana-3', style: 'cezanne', drawn: 11, restyle: 0, remaining: 0 });
  await expect(card.getByLabel('Picture style')).toHaveValue('cezanne');
  await expect(card.getByRole('button', { name: 'Paint again in this style' })).toHaveCount(0);
  await expect(card.getByText('in another style', { exact: false })).toHaveCount(0);
});

async function drawingSwitchedOn(page: Page, on: boolean) {
  await page.route((url) => url.pathname.endsWith('/rest/v1/settings') && (url.searchParams.get('select') ?? '').includes('sketch_model'), (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ sketch_model: on ? 'gemini-nano-banana-3' : null }) }));
}

async function openPizza(page: Page) {
  await page.goto('/');
  await page.getByText('Classic Margherita Pizza').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Prepare dough.', { exact: false })).toBeVisible();
  await dialog.getByTitle('More options').click();
  // The ⋯ menu is drawn outside the dialog (AnchoredMenu, a portal).
  return { dialog, menu: page.getByRole('menu') };
}

test('the recipe menu offers no drawing while drawing is off', async ({ page }) => {
  await installMockBackend(page);
  await drawingSwitchedOn(page, false);
  const { menu } = await openPizza(page);
  await expect(menu.getByRole('button', { name: 'Regenerate tags' })).toBeVisible();
  await expect(menu.getByRole('button', { name: /Draw/ })).toHaveCount(0);
});

test('"Create a picture" draws the dish, and the drawing becomes the picture of a recipe without one', async ({ page }) => {
  await installMockBackend(page);
  await drawingSwitchedOn(page, true);
  await page.route('**/storage/v1/object/public/recipe-images/**', (route) => route.fulfill({ status: 200, contentType: 'image/png', body: PNG }));
  const sent: unknown[] = [];
  await page.route((url) => url.pathname === '/api/account' && url.searchParams.get('action') === 'draw', (route) => {
    sent.push(route.request().postDataJSON());
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ sketch_url: SKETCH, image_url: '' }) });
  });
  const { dialog, menu } = await openPizza(page);
  await menu.getByRole('button', { name: 'Create a picture' }).click();
  // The drawing shows where it lands, among the photos; no notification
  // while the recipe is open.
  await expect(dialog.locator('[data-hero="photo"] img')).toHaveAttribute('src', SKETCH);
  expect(sent).toEqual([{ recipeId: 'recipe-a' }]);
  await expect(page.locator('[data-sonner-toast]')).toHaveCount(0);
  await dialog.getByTitle('More options').click();
  await expect(menu.getByRole('button', { name: 'New picture' })).toBeVisible();
});

test('a drawing that fails is said, and the recipe stays as it was', async ({ page }) => {
  await installMockBackend(page);
  await drawingSwitchedOn(page, true);
  await page.route((url) => url.pathname === '/api/account' && url.searchParams.get('action') === 'draw', (route) =>
    route.fulfill({ status: 502, contentType: 'application/json', body: JSON.stringify({ error: 'The picture could not be created. The recipe stays as it was.' }) }));
  const { dialog, menu } = await openPizza(page);
  await menu.getByRole('button', { name: 'Create a picture' }).click();
  await expect(page.getByText('The picture could not be created. The recipe stays as it was.')).toBeVisible();
  await expect(dialog.locator('[data-hero="placeholder"]')).toBeVisible();
});

/** A drawing that answers only when `finish` is called. */
async function slowDrawing(page: Page) {
  let finish!: () => void;
  const answered = new Promise<void>((resolve) => { finish = resolve; });
  await page.route('**/storage/v1/object/public/recipe-images/**', (route) => route.fulfill({ status: 200, contentType: 'image/png', body: PNG }));
  await page.route((url) => url.pathname === '/api/account' && url.searchParams.get('action') === 'draw', async (route) => {
    await answered;
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ sketch_url: SKETCH, image_url: '' }) });
  });
  return () => finish();
}

test('while a drawing is made, the photos show it coming, the menu says so, and nothing is announced', async ({ page }) => {
  await installMockBackend(page);
  await drawingSwitchedOn(page, true);
  const finish = await slowDrawing(page);
  const { dialog, menu } = await openPizza(page);
  await menu.getByRole('button', { name: 'Create a picture' }).click();

  // The sheet goes to the photos, where the drawing will appear.
  const tile = dialog.getByRole('status').filter({ hasText: 'Creating the picture…' });
  await expect(tile).toBeVisible();
  await expect(tile).toBeInViewport();
  await expect(page.locator('[data-sonner-toast]')).toHaveCount(0);
  await dialog.getByTitle('More options').click();
  await expect(menu.getByRole('button', { name: 'Creating the picture…' })).toBeDisabled();

  finish();
  await expect(tile).toHaveCount(0);
  await expect(dialog.locator('[data-hero="photo"] img')).toHaveAttribute('src', SKETCH);
  await expect(page.locator('[data-sonner-toast]')).toHaveCount(0);
});

test('a drawing that finishes after the recipe was closed is announced, and Show opens the recipe', async ({ page }) => {
  await installMockBackend(page);
  await drawingSwitchedOn(page, true);
  const finish = await slowDrawing(page);
  const { dialog, menu } = await openPizza(page);
  await menu.getByRole('button', { name: 'Create a picture' }).click();
  await expect(dialog.getByRole('status').filter({ hasText: 'Creating the picture…' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  finish();
  const toast = page.locator('[data-sonner-toast]');
  await expect(toast).toContainText('The picture for “Classic Margherita Pizza” is ready.');
  await toast.getByRole('button', { name: 'Show' }).click();
  await expect(page.getByRole('dialog').getByText('Prepare dough.', { exact: false })).toBeVisible();
  await expect(page.getByRole('dialog').locator('[data-hero="photo"] img')).toHaveAttribute('src', SKETCH);
});
