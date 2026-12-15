import { test, expect, type Page } from '@playwright/test';
import { installMockBackend, MOCK_RECIPES, MOCK_USER } from './support/mockBackend';
import type { MockPictures, PictureFixture } from './support/mockPictures';

/**
 * A recipe's photos on a phone.
 *
 * Making a photo the cover and deleting it were two 20 px icons on each
 * thumbnail, shown on mouse hover: on a phone they appeared only after a first
 * tap, and were hard to hit (reported by the owner on an iPhone). Now a
 * thumbnail only opens the photo, full screen, and the two actions are a bar
 * of labelled buttons under it; deleting asks in the same bar. A sideways
 * swipe turns to the next photo.
 *
 * Paintings of the dish are not among the photos (migration 0093): they end
 * the grid as one collage (pictureStyles.spec.ts).
 */
test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

/** A picture that says which one it is, so nothing needs the network. */
const svg = (label: string, fill: string, w: number, h: number) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="${fill}"/>` +
  `<text x="50%" y="50%" font-size="${h / 3}" fill="white" text-anchor="middle" dominant-baseline="middle">${label}</text></svg>`;

const PHOTOS = [
  { id: 'img-1', url: 'https://photos.test/1.svg', storage_path: 'one.jpg', source: 'upload', picture: svg('1', '#7a4b2a', 800, 600) },
  { id: 'img-2', url: 'https://photos.test/2.svg', storage_path: null, source: 'website', picture: svg('2', '#2a5d7a', 600, 900) },
  { id: 'img-3', url: 'https://photos.test/3.svg', storage_path: 'three.jpg', source: 'upload', picture: svg('3', '#3d7a2a', 800, 600) },
].map((p, i) => ({ ...p, recipe_id: 'recipe-a', user_id: MOCK_USER.id, sort_order: i, created_at: '2026-12-01T10:00:00Z' }));

interface Backend {
  /** Bodies of the updates sent for the recipe. */
  patches: Record<string, unknown>[];
  /** Ids of the gallery rows deleted. */
  deleted: string[];
  /** Requests that removed a file from storage; the browser must send none. */
  storageDeletes: number;
  /** The pictures of the dish, when the recipe has some. */
  pictures?: MockPictures;
}

async function openRecipe(
  page: Page,
  { owner = MOCK_USER.id, gallery = PHOTOS, fields = {}, pictures }: {
    owner?: string; gallery?: typeof PHOTOS; fields?: Record<string, unknown>;
    /** Scenes of paintings; the recipe row below still answers for the recipe. */
    pictures?: PictureFixture;
  } = {},
): Promise<Backend> {
  const backend: Backend = { patches: [], deleted: [], storageDeletes: 0 };
  if (pictures) backend.pictures = await installMockBackend(page, { pictures });
  else await installMockBackend(page);
  let photos = gallery.map((p) => ({ ...p, picture: undefined }));
  const recipe = { ...MOCK_RECIPES[0], user_id: owner, image_url: gallery[0].url, ...fields };

  await page.route('https://photos.test/**', (route) => {
    const photo = gallery.find((p) => p.url === route.request().url());
    return route.fulfill({ status: 200, contentType: 'image/svg+xml', body: photo?.picture ?? '' });
  });
  await page.route('**/storage/v1/**', (route) => {
    if (route.request().method() === 'DELETE') backend.storageDeletes += 1;
    return route.fulfill({ status: 200, json: [] });
  });
  // Without pictures of the dish the person's own choice row is still written (Use as cover), and comes back.
  if (!pictures) {
    await page.route('**/rest/v1/recipe_picture_choices*', (route) =>
      route.fulfill({ status: 201, json: route.request().method() === 'POST' ? [route.request().postDataJSON()] : [] }));
  }
  // Deleting goes through the server, which removes the file only if nothing else shows it.
  await page.route('**/api/account?action=delete-photo', (route) => {
    const { imageId } = route.request().postDataJSON() as { imageId: string };
    backend.deleted.push(imageId);
    photos = photos.filter((p) => p.id !== imageId);
    return route.fulfill({ status: 200, json: { removedFile: true } });
  });
  await page.route('**/rest/v1/recipe_images*', (route) => route.fulfill({ status: 200, json: photos }));
  await page.route('**/rest/v1/recipes*', (route) => {
    const request = route.request();
    if (request.method() === 'PATCH') {
      const changes = request.postDataJSON() as Record<string, unknown>;
      backend.patches.push(changes);
      Object.assign(recipe, changes);
      return route.fulfill({ status: 200, json: [{ id: recipe.id }] });
    }
    return route.fulfill({ status: 200, json: [recipe, MOCK_RECIPES[1]] });
  });

  await page.goto('/');
  await page.getByText('Classic Margherita Pizza').first().click();
  await expect(page.getByRole('button', { name: `View photo 1 of ${gallery.length}` })).toBeAttached();
  return backend;
}

const viewer = (page: Page) => page.locator('[data-photo-viewer]');
/** Waits for the viewer's zoom-in to end, so what is measured is its real size. */
const settle = (page: Page) => page.evaluate(() =>
  Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))).then(() => undefined));
const counter = (page: Page) => viewer(page).getByText(/^\d+ \/ \d+$/);

test('a thumbnail carries no small buttons; tapped, it opens the photo with large ones', async ({ page }) => {
  await openRecipe(page);
  const gallery = page.locator('#recipe-gallery');
  await gallery.scrollIntoViewIfNeeded();
  // The only buttons in the gallery: Add photo and one per thumbnail.
  await expect(gallery.getByRole('button')).toHaveCount(1 + PHOTOS.length);

  await page.getByRole('button', { name: 'View photo 2 of 3' }).click();
  await expect(viewer(page)).toBeVisible();
  await expect(counter(page)).toHaveText('2 / 3');
  await settle(page);

  for (const name of ['Use as cover', 'Delete photo', 'Close photo']) {
    const box = (await viewer(page).getByRole('button', { name }).boundingBox())!;
    expect(box.height, `${name} is tall enough for a thumb`).toBeGreaterThanOrEqual(44);
    expect(box.y + box.height, `${name} is on screen`).toBeLessThanOrEqual(844);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
  }
});

test('Use as cover makes this photo the recipe image', async ({ page }) => {
  const backend = await openRecipe(page);
  await page.getByRole('button', { name: 'View photo 2 of 3' }).click();
  await viewer(page).getByRole('button', { name: 'Use as cover' }).click();

  await expect.poll(() => backend.patches).toEqual([expect.objectContaining({ image_url: PHOTOS[1].url })]);
  await expect(viewer(page).getByText('This is the cover')).toBeVisible();
  await expect(viewer(page).getByRole('button', { name: 'Use as cover' })).toHaveCount(0);
});

test('Delete asks first, in the same bar, then shows the next photo', async ({ page }) => {
  const backend = await openRecipe(page);
  await page.getByRole('button', { name: 'View photo 2 of 3' }).click();

  await viewer(page).getByRole('button', { name: 'Delete photo' }).click();
  await expect(viewer(page).getByText('Delete this photo?')).toBeVisible();
  // A photo from a website: only the link goes.
  await expect(viewer(page).getByText('The original stays on the website')).toBeVisible();
  await viewer(page).getByRole('button', { name: 'Cancel' }).click();
  await expect(viewer(page).getByText('Delete this photo?')).toHaveCount(0);
  expect(backend.deleted).toEqual([]);

  await viewer(page).getByRole('button', { name: 'Delete photo' }).click();
  await viewer(page).getByRole('button', { name: 'Delete', exact: true }).click();
  await expect.poll(() => backend.deleted).toEqual(['img-2']);
  await expect(viewer(page)).toBeVisible();
  await expect(counter(page)).toHaveText('2 / 2');
  await expect(viewer(page).locator('img')).toHaveAttribute('src', PHOTOS[2].url);
});

test('deleting a photo goes to the server and never removes a file from the browser', async ({ page }) => {
  const backend = await openRecipe(page);
  await page.getByRole('button', { name: 'View photo 3 of 3' }).click();
  await viewer(page).getByRole('button', { name: 'Delete photo' }).click();
  await viewer(page).getByRole('button', { name: 'Delete', exact: true }).click();
  await expect.poll(() => backend.deleted).toEqual(['img-3']);
  expect(backend.storageDeletes).toBe(0);
});

test('a photo already deleted elsewhere (404) leaves the list without an error', async ({ page }) => {
  await openRecipe(page);
  // Registered later, so it answers first: another tab or device deleted the row already.
  await page.route('**/api/account?action=delete-photo', (route) =>
    route.fulfill({ status: 404, json: { error: 'Photo not found.' } }));
  await page.getByRole('button', { name: 'View photo 3 of 3' }).click();
  await viewer(page).getByRole('button', { name: 'Delete photo' }).click();
  await viewer(page).getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByText('Photo removed')).toBeVisible();
  await expect(page.getByText('Could not remove the photo.')).toHaveCount(0);
  await expect(counter(page)).toHaveText('2 / 2');
});

test('deleting the cover says so', async ({ page }) => {
  await openRecipe(page);
  await page.getByRole('button', { name: 'View photo 1 of 3' }).click();
  await expect(viewer(page).getByText('This is the cover')).toBeVisible();
  await viewer(page).getByRole('button', { name: 'Delete photo' }).click();
  await expect(viewer(page).getByText('It is currently the recipe image')).toBeVisible();
  await expect(viewer(page).getByText('cannot be brought back')).toBeVisible();
});

test('the paintings end the grid as one collage, and the photo viewer turns through photos only', async ({ page }) => {
  const at = '2026-12-13T10:00:00Z';
  await page.route('https://pictures.test/**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/svg+xml', body: svg('P', '#5d2a7a', 800, 600) }));
  await openRecipe(page, {
    pictures: {
      scenes: [{ id: 'scene-1', recipe_id: 'recipe-a', title_en: 'On the windowsill', title_de: 'Auf der Fensterbank', created_at: at }],
      pictures: ['cezanne', 'baroque'].map((style) => ({ id: `p-${style}`, scene_id: 'scene-1', style, url: `https://pictures.test/${style}.svg`, created_at: at })),
    },
  });
  const gallery = page.locator('#recipe-gallery');
  await gallery.scrollIntoViewIfNeeded();
  // Add photo, one per photo, and the collage, last; no tile per painting.
  await expect(gallery.getByRole('button')).toHaveCount(2 + PHOTOS.length);
  await expect(gallery.getByRole('button').last()).toHaveAccessibleName(/Paintings/);

  await page.getByRole('button', { name: `View photo ${PHOTOS.length} of ${PHOTOS.length}` }).click();
  await expect(counter(page)).toHaveText(`${PHOTOS.length} / ${PHOTOS.length}`);
});

/** A finger dragged sideways across the photo, through the browser's own touch input. */
async function swipe(page: Page, from: number, to: number) {
  const stage = (await viewer(page).locator('[data-photo-stage]').boundingBox())!;
  const y = stage.y + stage.height / 2;
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: from, y }] });
  const steps = 12;
  for (let i = 1; i <= steps; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: from + ((to - from) * i) / steps, y }] });
    await page.waitForTimeout(16);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}

test('swiping sideways turns to the next and the previous photo; a short swipe does not', async ({ page }) => {
  await openRecipe(page);
  await page.getByRole('button', { name: 'View photo 1 of 3' }).click();
  await expect(counter(page)).toHaveText('1 / 3');

  await swipe(page, 320, 120);
  await expect(counter(page)).toHaveText('2 / 3');
  await swipe(page, 120, 320);
  await expect(counter(page)).toHaveText('1 / 3');
  await swipe(page, 200, 170);
  await expect(counter(page)).toHaveText('1 / 3');
  // A swipe is not a tap beside the photo: the viewer stays open.
  await expect(viewer(page)).toBeVisible();
});

test('Escape closes the photo and leaves the recipe open', async ({ page }) => {
  await openRecipe(page);
  await page.getByRole('button', { name: 'View photo 1 of 3' }).click();
  await expect(viewer(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(viewer(page)).toHaveCount(0);
  await expect(page.getByRole('dialog').getByRole('heading', { name: 'Classic Margherita Pizza' })).toBeVisible();
});

test("a connected account's recipe shows its photos without the controls", async ({ page }) => {
  await openRecipe(page, { owner: 'someone-else' });
  const gallery = page.locator('#recipe-gallery');
  await gallery.scrollIntoViewIfNeeded();
  await expect(gallery.getByRole('button', { name: 'Add photo' })).toHaveCount(0);

  await page.getByRole('button', { name: 'View photo 2 of 3' }).click();
  await expect(viewer(page)).toBeVisible();
  await expect(viewer(page).getByRole('button', { name: 'Use as cover' })).toBeVisible();
  await expect(viewer(page).getByRole('button', { name: 'Delete photo' })).toHaveCount(0);
  await expect(viewer(page).getByRole('link', { name: 'Open original' })).toBeVisible();
});

const SCENE_AT = '2026-12-13T10:00:00Z';
const paintings = (owner?: string): PictureFixture => ({
  ...(owner ? { owner } : {}),
  scenes: [{ id: 'scene-1', recipe_id: 'recipe-a', title_en: 'On the windowsill', title_de: 'Auf der Fensterbank', created_at: SCENE_AT }],
  pictures: ['cezanne', 'baroque'].map((style) => ({ id: `p-${style}`, scene_id: 'scene-1', style, url: `https://pictures.test/${style}.svg`, created_at: SCENE_AT })),
});
const routePaintings = (page: Page) => page.route('https://pictures.test/**', (route) =>
  route.fulfill({ status: 200, contentType: 'image/svg+xml', body: svg('P', '#5d2a7a', 800, 600) }));
const badges = (page: Page) => page.locator('#recipe-gallery').getByText('Cover', { exact: true });

test('the Cover badge sits on the Paintings tile while the painting is shown, and on the photo otherwise', async ({ page }) => {
  await routePaintings(page);
  // A cover that is not the dish: the painting is shown.
  await openRecipe(page, { pictures: paintings(), fields: { cover_shows_dish: false } });
  const gallery = page.locator('#recipe-gallery');
  await gallery.scrollIntoViewIfNeeded();
  const tile = gallery.locator('[data-picture-collage]');
  await expect(tile).toContainText('Paintings');
  await expect(tile).not.toContainText('On the windowsill');
  await expect(tile.getByText('Cover', { exact: true })).toBeVisible();
  await expect(badges(page)).toHaveCount(1);
});

test('the Cover badge is on the photo when the photo is shown', async ({ page }) => {
  await routePaintings(page);
  await openRecipe(page, { pictures: paintings(), fields: { cover_shows_dish: true } });
  const gallery = page.locator('#recipe-gallery');
  await gallery.scrollIntoViewIfNeeded();
  await expect(gallery.locator('[data-picture-collage]').getByText('Cover', { exact: true })).toHaveCount(0);
  await expect(gallery.getByRole('button', { name: 'View photo 1 of 3' }).locator('xpath=..').getByText('Cover', { exact: true })).toBeVisible();
});

test('Use as cover on a photo while the painting is shown switches the recipe to that photo', async ({ page }) => {
  await routePaintings(page);
  const backend = await openRecipe(page, { pictures: paintings(), fields: { cover_shows_dish: false } });
  const gallery = page.locator('#recipe-gallery');
  await gallery.scrollIntoViewIfNeeded();
  await page.getByRole('button', { name: 'View photo 2 of 3' }).click();
  await viewer(page).getByRole('button', { name: 'Use as cover' }).click();
  await expect.poll(() => backend.patches).toContainEqual({ image_url: PHOTOS[1].url, cover_shows_dish: true });
  await page.keyboard.press('Escape');
  await expect(gallery.locator('[data-picture-collage]').getByText('Cover', { exact: true })).toHaveCount(0);
  await expect(gallery.getByRole('button', { name: 'View photo 2 of 3' }).locator('xpath=..').getByText('Cover', { exact: true })).toBeVisible();
});

test("a connected account's recipe: Use as cover on another photo writes the reader's own choice, never the recipe", async ({ page }) => {
  await routePaintings(page);
  const backend = await openRecipe(page, { owner: 'someone-else', pictures: paintings('someone-else') });
  const gallery = page.locator('#recipe-gallery');
  await gallery.scrollIntoViewIfNeeded();
  await page.getByRole('button', { name: 'View photo 2 of 3' }).click();
  await viewer(page).getByRole('button', { name: 'Use as cover' }).click();
  await expect(page.getByText('Recipe image updated').first()).toBeVisible();
  expect(backend.patches).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(gallery.getByRole('button', { name: 'View photo 2 of 3' }).locator('xpath=..').getByText('Cover', { exact: true })).toBeVisible();
});

test('deleting the photo that is the recipe image warns, also while the painting is shown', async ({ page }) => {
  await routePaintings(page);
  // A cover that is not the dish: the painting is shown, the first photo is still the recipe's image.
  await openRecipe(page, { pictures: paintings(), fields: { cover_shows_dish: false } });
  await page.locator('#recipe-gallery').scrollIntoViewIfNeeded();
  await page.getByRole('button', { name: 'View photo 1 of 3' }).click();
  await expect(viewer(page).getByRole('button', { name: 'Use as cover' })).toBeVisible();
  await viewer(page).getByRole('button', { name: 'Delete photo' }).click();
  await expect(viewer(page).getByText('It is currently the recipe image')).toBeVisible();

  // Any other photo: no such warning.
  await viewer(page).getByRole('button', { name: 'Cancel' }).click();
  await viewer(page).getByRole('button', { name: 'Next photo' }).click();
  await viewer(page).getByRole('button', { name: 'Delete photo' }).click();
  await expect(viewer(page).getByText('Delete this photo?')).toBeVisible();
  await expect(viewer(page).getByText('It is currently the recipe image')).toHaveCount(0);
});

test('Use as cover while a new scene is being painted changes neither the recipe nor the choice', async ({ page }) => {
  await routePaintings(page);
  const backend = await openRecipe(page, { pictures: { ...paintings(), drawingOn: true }, fields: { cover_shows_dish: false } });
  const pictures = backend.pictures!;
  pictures.hold();
  await page.locator('#recipe-gallery').getByRole('button', { name: /Paintings/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Paintings', exact: true });
  await sheet.getByRole('button', { name: 'New scene' }).click();
  await expect.poll(() => pictures.requests.map((r) => r.action)).toContain('new-scene');
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);

  await page.getByRole('button', { name: 'View photo 2 of 3' }).click();
  await viewer(page).getByRole('button', { name: 'Use as cover' }).click();
  await expect(page.getByText('Could not save your choice.').first()).toBeVisible();
  await page.waitForTimeout(300);
  // The recipe's cover is not moved while its choice could not be saved.
  expect(backend.patches).toEqual([]);
  expect(pictures.writes).toEqual([]);
  pictures.release();
});
