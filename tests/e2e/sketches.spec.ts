import { test, expect, type Locator, type Page } from '@playwright/test';
import { installMockBackend, MOCK_RECIPES } from './support/mockBackend';
import type { PictureFixture } from './support/mockPictures';
import { openAdmin } from './support/nav';

/**
 * Drawings of dishes (migration 0085): a drawing takes the place of a cover
 * that is a handwritten card, and the admin turns drawing on in System.
 * Since migration 0093 the picture is the painting the viewer sees
 * (`recipes.painting`), made as a scene in every style: the first one from
 * the recipe's menu, through the new-scene route, and it shows in the
 * gallery as one collage (pictureStyles.spec.ts has the rest).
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

test('a handwritten card gives way to its painting, on the card and in the recipe', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await installMockBackend(page);
  await withPictures(page, { image_url: CARD, cover_shows_dish: false, painting: SKETCH });
  await page.goto('/');
  const card = page.locator('.recipe-card', { hasText: 'Classic Margherita Pizza' });
  await expect(card.locator('[data-card-picture="sketch"] img')).toHaveAttribute('src', SKETCH);
  await card.click();
  await expect(page.getByRole('dialog').locator('[data-hero="photo"] img')).toHaveAttribute('src', SKETCH);
});

test('without a painting yet, the card is still shown, and a photo of the dish always is', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await installMockBackend(page);
  // A stale sketch_url is not used once the row says there is no painting.
  await withPictures(page, { image_url: CARD, cover_shows_dish: false, painting: null, sketch_url: SKETCH });
  await page.goto('/');
  const card = page.locator('.recipe-card', { hasText: 'Classic Margherita Pizza' });
  await expect(card.locator('[data-card-picture="photo"] img')).toHaveAttribute('src', CARD);
});

interface Counts {
  model: string | null; style?: string; candidates: number; missing: number; waiting: number; failed: number;
  arrived?: number; timed?: number; averageSeconds?: number | null;
}

/**
 * Admin → System → Pictures of dishes (migration 0093). The counts are what
 * GET ?tab=sketches answers, kept in `state.counts` so a test can change what
 * the next reading says.
 */
async function openSystem(page: Page, counts: Counts) {
  await page.setViewportSize({ width: 1280, height: 900 });
  await installMockBackend(page);
  const state = { counts: { ...counts } as Partial<Counts>, calls: [] as string[], collected: [] as unknown[] };
  // The rest of the System tab is not what this file is about.
  await page.route((url) => url.pathname === '/api/account' && url.searchParams.get('tab') === 'health', (route) =>
    route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'Request failed.' }) }));
  await page.route((url) => url.pathname === '/api/account' && url.searchParams.get('tab') === 'sketches', (route) => {
    state.calls.push(`${route.request().method()} tab=sketches`);
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(state.counts) });
  });
  await page.route((url) => url.pathname === '/api/account' && url.searchParams.get('action') === 'collect-pictures', (route) => {
    state.calls.push('POST collect-pictures');
    state.collected.push(route.request().postDataJSON());
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ done: 0, failed: 0, waiting: state.counts.waiting ?? 0 }) });
  });
  await page.goto('/');
  await expect(page.getByText('Classic Margherita Pizza')).toBeVisible();
  await openAdmin(page);
  await page.getByRole('tab', { name: 'System' }).click();
  const card = page.getByRole('region', { name: 'Pictures of dishes' });
  await expect(card).toBeVisible();
  return { card, state };
}

const ID = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
/** The four numbers about Batch mode: ordered, arrived, failed, Gemini's average time. */
const figures = (card: Locator) => card.getByRole('group', { name: 'Batch mode' }).getByRole('definition');

test('the pictures card counts and collects once on opening, and cannot paint until a model is chosen', async ({ page }) => {
  const { card, state } = await openSystem(page, { model: null, style: 'cezanne', candidates: 27, missing: 0, waiting: 0, failed: 0 });
  await expect(card.getByRole('status').first()).toHaveText('27 recipes without a scene');
  await expect(card.getByLabel('Image model')).toHaveValue('');
  await expect(card.getByRole('button', { name: 'Paint scenes in every style (batch)' })).toBeDisabled();
  await expect(card.getByRole('button', { name: 'Collect finished pictures' })).toBeEnabled();
  // Every style is painted with each scene: nothing is offered to paint again.
  await expect(card.getByRole('button', { name: 'Paint again in this style' })).toHaveCount(0);
  await expect(card.getByText('in another style', { exact: false })).toHaveCount(0);
  // Counting, and collecting what Batch mode finished, once; no other call
  // (the count twice in development, where React runs effects twice).
  await expect.poll(() => state.calls.filter((c) => c === 'POST collect-pictures').length).toBe(1);
  expect(new Set(state.calls)).toEqual(new Set(['GET tab=sketches', 'POST collect-pictures']));
  expect(state.collected).toEqual([{}]);

  const posted: unknown[] = [];
  await page.route((url) => url.searchParams.get('action') === 'sketch-model', (route) => {
    posted.push(route.request().postDataJSON());
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ model: 'gemini-nano-banana-3' }) });
  });
  await card.getByLabel('Image model').selectOption('gemini-nano-banana-3');
  await expect(card.getByRole('button', { name: 'Paint scenes in every style (batch)' })).toBeEnabled();
  expect(posted).toEqual([{ model: 'gemini-nano-banana-3' }]);
});

test('the default style for everyone is one of the styles by its epoch, and a refusal is said', async ({ page }) => {
  const { card } = await openSystem(page, { model: 'gemini-nano-banana-3', style: 'cezanne', candidates: 0, missing: 0, waiting: 0, failed: 0 });
  const styles = card.getByRole('group', { name: 'Default style for everyone who has not chosen' });
  // Creative is no one's default: it is written anew for every scene.
  await expect(styles.getByRole('button')).toHaveText(['Baroque', 'Impressionism', 'Post-Impressionism', 'Cubism', 'Pop Art', 'Modern']);
  await expect(styles.getByRole('button', { name: 'Post-Impressionism' })).toHaveAttribute('aria-pressed', 'true');

  const posted: unknown[] = [];
  let refuse = false;
  await page.route((url) => url.searchParams.get('action') === 'sketch-style', (route) => {
    posted.push(route.request().postDataJSON());
    return refuse
      ? route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ error: 'Forbidden' }) })
      : route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ style: 'cubism' }) });
  });
  await styles.getByRole('button', { name: 'Cubism' }).click();
  await expect(styles.getByRole('button', { name: 'Cubism' })).toHaveAttribute('aria-pressed', 'true');
  await expect(styles.getByRole('button', { name: 'Post-Impressionism' })).toHaveAttribute('aria-pressed', 'false');
  expect(posted).toEqual([{ style: 'cubism' }]);

  refuse = true;
  await styles.getByRole('button', { name: 'Baroque' }).click();
  await expect(card.getByRole('alert')).toBeVisible();
  // Not saved: the choice stays on what is stored.
  await expect(styles.getByRole('button', { name: 'Cubism' })).toHaveAttribute('aria-pressed', 'true');
});

test('the card shows what Batch mode has ordered, delivered and failed, and how long Gemini took', async ({ page }) => {
  const { card, state } = await openSystem(page, {
    model: 'gemini-nano-banana-3', candidates: 0, missing: 0, waiting: 14, failed: 1, arrived: 22, timed: 2, averageSeconds: 3 * 3600 + 11 * 60 + 20,
  });
  const group = card.getByRole('group', { name: 'Batch mode' });
  await expect(group.getByRole('term')).toHaveText(['Ordered', 'Arrived, last 7 days', 'Failed', 'Gemini\'s average time, last 7 days']);
  // To the minute: seconds say nothing about a batch.
  await expect(figures(card)).toHaveText(['14', '22', '1', '3 hr 11 min']);
  // The pictures collected before finish times were kept are not in the average.
  await expect(group).toContainText('The average counts 2 of 22 pictures: older ones have no finish time.');

  // Nothing timed yet: no average, and nothing to explain.
  state.counts = { ...state.counts, arrived: 0, timed: 0, averageSeconds: null };
  await card.getByRole('button', { name: 'Collect finished pictures' }).click();
  await expect(figures(card)).toHaveText(['14', '0', '1', '—']);
  await expect(group).not.toContainText('The average counts');
});

test('a card answered before migration 0092 shows the default, Post-Impressionism', async ({ page }) => {
  const { card } = await openSystem(page, { model: null, candidates: 0, missing: 0, waiting: 0, failed: 0 });
  await expect(card.getByRole('group', { name: 'Default style for everyone who has not chosen' }).getByRole('button', { name: 'Post-Impressionism' }))
    .toHaveAttribute('aria-pressed', 'true');
});

test('painting scenes runs in batches until none are left, a failure said and left out of the rest of the run', async ({ page }) => {
  const { card, state } = await openSystem(page, { model: 'gemini-nano-banana-3', candidates: 3, missing: 1, waiting: 0, failed: 0 });
  await expect(card.getByRole('status').first()).toHaveText('3 recipes without a scene · 1 scene lacking a style');
  const answers = [
    { results: [
      { id: ID(1), title: 'Pizza', outcome: 'queued' },
      { id: ID(2), title: 'Omas Kuchen', outcome: 'failed', error: 'Billing required' },
    ], remaining: 2 },
    { results: [
      { id: ID(3), title: 'Soup', outcome: 'queued' },
      { id: ID(4), title: 'Nussecken', outcome: 'queued' },
    ], remaining: 0 },
  ];
  const bodies: unknown[] = [];
  await page.route((url) => url.searchParams.get('action') === 'sketches', (route) => {
    bodies.push(route.request().postDataJSON());
    if (answers.length === 1) state.counts = { ...state.counts, candidates: 1, missing: 0, waiting: 22 };
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(answers.shift()) });
  });
  await card.getByRole('button', { name: 'Paint scenes in every style (batch)' }).click();
  await expect(card.getByRole('status').first()).toHaveText('1 recipe without a scene');
  await expect(figures(card).first()).toHaveText('22');
  await expect(card.getByText('3 queued in this run.')).toBeVisible();
  await expect(card.getByRole('alert')).toContainText('1 could not be queued; the recipe keeps the picture it shows.');
  await expect(card.getByRole('alert')).toContainText('Omas Kuchen: Billing required');
  // The failed recipe is left out of the rest of the run.
  expect(bodies).toEqual([{ limit: 5, skip: [] }, { limit: 5, skip: [ID(2)] }]);
  await expect(card.getByRole('button', { name: 'Paint scenes in every style (batch)' })).toBeEnabled();
});

test('a step in which Batch mode refused every batch stops the run and says why', async ({ page }) => {
  const { card, state } = await openSystem(page, { model: 'gemini-nano-banana-3', candidates: 27, missing: 0, waiting: 0, failed: 0 });
  const bodies: unknown[] = [];
  await page.route((url) => url.searchParams.get('action') === 'sketches', (route) => {
    bodies.push(route.request().postDataJSON());
    // The scenes are written; their pictures failed and are sent again by the next run.
    state.counts = { ...state.counts, candidates: 25, missing: 2, failed: 14 };
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
      results: [
        { id: ID(1), title: 'Pizza', outcome: 'failed', error: 'Billing required' },
        { id: ID(2), title: 'Soup', outcome: 'failed', error: 'Billing required' },
      ],
      remaining: 27,
      refused: 'Billing required',
    }) });
  });
  await card.getByRole('button', { name: 'Paint scenes in every style (batch)' }).click();
  await expect(card.getByRole('alert')).toContainText('Batch mode refused every batch, so the run stopped: Billing required');
  await expect(card.getByRole('alert')).toContainText('2 could not be queued; the recipes keep the pictures they show.');
  await expect(card.getByRole('status').first()).toHaveText('25 recipes without a scene · 2 scenes lacking a style');
  await expect(figures(card).nth(2)).toHaveText('14');
  // One step only, although 27 were left.
  expect(bodies).toEqual([{ limit: 5, skip: [] }]);
  await expect(card.getByRole('button', { name: 'Paint scenes in every style (batch)' })).toBeEnabled();
});

test('collecting finished pictures says what came back and counts again', async ({ page }) => {
  const { card, state } = await openSystem(page, { model: 'gemini-nano-banana-3', candidates: 0, missing: 0, waiting: 14, failed: 0 });
  await expect(card.getByRole('status').first()).toHaveText('0 recipes without a scene');
  await expect(figures(card).first()).toHaveText('14');
  await expect.poll(() => state.collected.length).toBe(1);
  await page.route((url) => url.pathname === '/api/account' && url.searchParams.get('action') === 'collect-pictures', (route) => {
    state.collected.push(route.request().postDataJSON());
    state.counts = { ...state.counts, waiting: 6, failed: 1 };
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ done: 7, failed: 1, waiting: 6 }) });
  });
  await card.getByRole('button', { name: 'Collect finished pictures' }).click();
  await expect(card.getByText('7 collected, 1 failed, 6 still waiting.')).toBeVisible();
  await expect(card.getByRole('status').first()).toHaveText('0 recipes without a scene');
  await expect(figures(card)).toHaveText(['6', '0', '1', '—']);
  expect(state.collected).toEqual([{}, {}]);
});

test('Shrink stored pictures posts until nothing is left, then says how many were shrunk and how much was saved', async ({ page }) => {
  const { card } = await openSystem(page, { model: 'gemini-nano-banana-3', candidates: 0, missing: 0, waiting: 0, failed: 0 });
  const answers = [
    { checked: 5, shrunk: 5, savedBytes: 5 * 1024 * 1024, failed: [], next: 'sketches/e.jpg' },
    { checked: 5, shrunk: 4, savedBytes: 3.1 * 1024 * 1024, failed: ['sketches/j.jpg'], next: 'sketches/j.jpg' },
    { checked: 3, shrunk: 3, savedBytes: 0, failed: [], next: 'sketches/m.jpg' },
    { checked: 0, shrunk: 0, savedBytes: 0, failed: [], next: null },
  ];
  const bodies: unknown[] = [];
  await page.route((url) => url.pathname === '/api/account' && url.searchParams.get('action') === 'shrink-pictures', (route) => {
    bodies.push(route.request().postDataJSON());
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(answers.shift()) });
  });
  await card.getByRole('button', { name: 'Shrink stored pictures' }).click();
  await expect(card.getByText('12 pictures shrunk, 8.1 MB saved.')).toBeVisible();
  await expect(card.getByText('1 file could not be shrunk and was left as it was.')).toBeVisible();
  expect(bodies).toEqual([{ after: null }, { after: 'sketches/e.jpg' }, { after: 'sketches/j.jpg' }, { after: 'sketches/m.jpg' }]);
  await expect(card.getByRole('button', { name: 'Shrink stored pictures' })).toBeEnabled();
});

const PAINTED = 'https://pictures.test/p-new-1.svg';

/** recipe-a with no scene yet; painting on or off. The new scene is painted in Post-Impressionism. */
async function withoutScene(page: Page, drawingOn: boolean, refuse?: PictureFixture['refuse']) {
  const pictures = await installMockBackend(page, { pictures: { drawingOn, refuse } });
  await page.route('https://pictures.test/**', (route) => route.fulfill({ status: 200, contentType: 'image/png', body: PNG }));
  return pictures;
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

test('the recipe menu offers no picture while painting is off', async ({ page }) => {
  await withoutScene(page, false);
  const { menu } = await openPizza(page);
  await expect(menu.getByRole('button', { name: 'Regenerate tags' })).toBeVisible();
  await expect(menu.getByRole('button', { name: /picture/ })).toHaveCount(0);
});

test('"Create a picture" paints the first scene, which becomes the picture of a recipe without one', async ({ page }) => {
  const pictures = await withoutScene(page, true);
  const { dialog, menu } = await openPizza(page);
  await menu.getByRole('button', { name: 'Create a picture' }).click();
  // The painting shows where it lands, at the end of the photos and on the
  // recipe; no notification while the recipe is open.
  await expect(dialog.locator('[data-hero="photo"] img')).toHaveAttribute('src', PAINTED);
  await expect(dialog.locator('#recipe-gallery').getByRole('button', { name: /Paintings/ })).toBeVisible();
  expect(pictures.requests).toEqual([{ action: 'new-scene', body: { recipeId: 'recipe-a' } }]);
  await expect(page.locator('[data-sonner-toast]')).toHaveCount(0);
  // A recipe with a scene has its next ones in the overview, not the menu.
  await dialog.getByTitle('More options').click();
  await expect(menu.getByRole('button', { name: 'Regenerate tags' })).toBeVisible();
  await expect(menu.getByRole('button', { name: /picture/ })).toHaveCount(0);
});

test('a picture that fails is said under the photos, and the recipe stays as it was', async ({ page }) => {
  await withoutScene(page, true, { 'new-scene': { status: 502, error: 'The picture could not be created. The recipe stays as it was.' } });
  const { dialog, menu } = await openPizza(page);
  await menu.getByRole('button', { name: 'Create a picture' }).click();
  await expect(dialog.locator('#recipe-gallery').getByRole('alert')).toHaveText('The picture could not be created. The recipe stays as it was.');
  await expect(dialog.locator('[data-hero="placeholder"]')).toBeVisible();
  await expect(page.locator('[data-sonner-toast]')).toHaveCount(0);
});

test('while a picture is painted, the photos show it coming, the menu says so, and nothing is announced', async ({ page }) => {
  const pictures = await withoutScene(page, true);
  pictures.hold();
  const { dialog, menu } = await openPizza(page);
  await menu.getByRole('button', { name: 'Create a picture' }).click();

  // The sheet goes to the photos, where the picture will appear.
  const tile = dialog.getByRole('status').filter({ hasText: 'Creating the picture…' });
  await expect(tile).toBeVisible();
  await expect(tile).toBeInViewport();
  await expect(page.locator('[data-sonner-toast]')).toHaveCount(0);
  await dialog.getByTitle('More options').click();
  await expect(menu.getByRole('button', { name: 'Creating the picture…' })).toBeDisabled();

  pictures.release();
  await expect(tile).toHaveCount(0);
  await expect(dialog.locator('[data-hero="photo"] img')).toHaveAttribute('src', PAINTED);
  await expect(page.locator('[data-sonner-toast]')).toHaveCount(0);
});

test('a picture refused after the recipe was closed says why, in the server\'s words', async ({ page }) => {
  const LIMIT = 'Daily AI call limit reached (100 calls/day). Resets at midnight UTC.';
  const pictures = await withoutScene(page, true, { 'new-scene': { status: 429, error: LIMIT } });
  pictures.hold();
  const { dialog, menu } = await openPizza(page);
  await menu.getByRole('button', { name: 'Create a picture' }).click();
  await expect(dialog.getByRole('status').filter({ hasText: 'Creating the picture…' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  pictures.release();
  const toast = page.locator('[data-sonner-toast]');
  await expect(toast).toContainText(LIMIT);
  await expect(toast).not.toContainText('could not be created');
});

test('a picture that finishes after the recipe was closed is announced, and Show opens the recipe', async ({ page }) => {
  const pictures = await withoutScene(page, true);
  pictures.hold();
  const { dialog, menu } = await openPizza(page);
  await menu.getByRole('button', { name: 'Create a picture' }).click();
  await expect(dialog.getByRole('status').filter({ hasText: 'Creating the picture…' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  pictures.release();
  const toast = page.locator('[data-sonner-toast]');
  await expect(toast).toContainText('The picture for “Classic Margherita Pizza” is ready.');
  // The card follows at once, with nothing read again.
  await expect(page.locator('.recipe-card', { hasText: 'Classic Margherita Pizza' }).locator('[data-card-picture="sketch"] img')).toHaveAttribute('src', PAINTED);
  await toast.getByRole('button', { name: 'Show' }).click();
  await expect(page.getByRole('dialog').getByText('Prepare dough.', { exact: false })).toBeVisible();
  await expect(page.getByRole('dialog').locator('[data-hero="photo"] img')).toHaveAttribute('src', PAINTED);
});
