import { test, expect, type Page } from '@playwright/test';
import { installMockBackend, MOCK_USER } from './support/mockBackend';
import { openSettings } from './support/nav';
import { randomStyleFor, type MockPicture, type MockScene, type PictureFixture } from './support/mockPictures';
import { PICTURE_STYLES } from '../../shared/sketchPrompt';

/**
 * Pictures of dishes in every style (migration 0093). A recipe's gallery ends
 * with one collage of the scene the person sees, never a tile per style; it
 * opens the overview, "Paintings": the large picture, where its style comes
 * from, the styles in one row, the variants, and This picture. Tapping a
 * style only previews it; Use as cover is a choice of the person's own,
 * written to their own rows, never an AI call. Painting (New scene, Paint
 * now, Paint as, New idea) goes through /api/account, once per tap. A recipe
 * shown in a style other than the person's own says so on its picture.
 */

const at = (minute: number) => new Date(Date.UTC(2026, 11, 13, 10, minute)).toISOString();

const SCENE: MockScene = {
  id: 'scene-1', recipe_id: 'recipe-a', kind: 'scene', created_at: at(30), created_by: null,
  title_en: 'Fresh from the oven on the windowsill', title_de: 'Frisch aus dem Ofen auf der Fensterbank',
};
const CHARLOTTES: MockScene = {
  id: 'scene-0', recipe_id: 'recipe-a', kind: 'scene', created_at: at(10), created_by: 'charlotte-id',
  title_en: 'On a picnic blanket in the sun', title_de: 'Auf einer Picknickdecke in der Sonne',
};

const picture = (id: string, scene: string, style: string, minute: number, variant: string | null = null): MockPicture => ({
  id, scene_id: scene, style, variant, url: `https://pictures.test/${id}.svg`, created_at: at(minute), created_by: null,
});
const PICTURES: MockPicture[] = [
  picture('p-cezanne', 'scene-1', 'cezanne', 31),
  picture('p-baroque', 'scene-1', 'baroque', 32),
  picture('p-impressionism', 'scene-1', 'impressionism', 33),
  picture('p-pop-1', 'scene-1', 'pop', 34, 'frosting'),
  picture('p-pop-2', 'scene-1', 'pop', 35, 'screen-print'),
  picture('p-pop-3', 'scene-1', 'pop', 36, 'sculpture'),
  picture('p-modern', 'scene-1', 'modern', 37, 'abstract'),
  picture('p-picnic', 'scene-0', 'cezanne', 11),
];

const CHARLOTTE = { id: 'charlotte-id', name: 'Charlotte', email: 'charlotte@example.com' };

/** A picture that says which one it is, so nothing needs the network. */
const svg = (label: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="100%" height="100%" fill="#7a4b2a"/>` +
  `<text x="50%" y="50%" font-size="80" fill="white" text-anchor="middle">${label}</text></svg>`;

async function openPizza(page: Page, fixture: Partial<PictureFixture> = {}) {
  const pictures = await installMockBackend(page, {
    pictures: {
      scenes: [SCENE, CHARLOTTES],
      pictures: PICTURES,
      // Cubism is still in the batch; Creative was never asked for.
      waiting: [{ scene_id: 'scene-1', style: 'cubism' }],
      drawingOn: true,
      people: [CHARLOTTE],
      ...fixture,
    },
  });
  await page.route('https://pictures.test/**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/svg+xml', body: svg(new URL(route.request().url()).pathname) }));
  await page.goto('/');
  await page.getByText('Classic Margherita Pizza').first().click();
  const recipe = page.getByRole('dialog', { name: 'Classic Margherita Pizza', exact: true });
  await expect(recipe.getByText('Prepare dough.', { exact: false })).toBeVisible();
  return { pictures, recipe };
}

const collage = (page: Page) => page.locator('#recipe-gallery').getByRole('button', { name: /Paintings/ });
const overview = (page: Page) => page.getByRole('dialog', { name: 'Paintings', exact: true });
const styles = (page: Page) => overview(page).getByRole('group', { name: 'Styles' });
const tile = (page: Page, name: string) => styles(page).getByRole('button', { name: new RegExp(`^${name}`) });
const large = (page: Page) => overview(page).locator('[data-large-picture]');
const thisPicture = (page: Page) => overview(page).getByRole('region', { name: 'This picture' });
const currentScene = (page: Page) => overview(page).locator('[data-current-scene]');
const scenesBlock = (page: Page) => overview(page).getByRole('region', { name: 'Scenes', exact: true });
const sceneRow = (page: Page, title: RegExp) => scenesBlock(page).getByRole('button', { name: title });
const deletes = (pictures: { requests: { action: string; body: Record<string, unknown> }[] }) =>
  pictures.requests.filter((r) => r.action === 'delete-pictures');

/**
 * Stops the page's clock, installed before the page loaded: from here on only
 * `runFor` moves it, so the 5 s a delete waits for its Undo pass exactly when
 * the test says, however slow the machine (with the clock running, real time
 * spent on the steps between ate into the 5 s). A second ahead of the page's
 * time, since the clock runs on until this call arrives and cannot go back.
 */
async function stopClock(page: Page) {
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
}

async function openOverview(page: Page) {
  await collage(page).click();
  await expect(overview(page)).toBeVisible();
  return overview(page);
}

test('the gallery shows one collage of the scene seen, not a tile per style', async ({ page }) => {
  const { recipe } = await openPizza(page);
  await expect(recipe.locator('[data-hero="photo"] img')).toHaveAttribute('src', 'https://pictures.test/p-cezanne.svg');

  const gallery = page.locator('#recipe-gallery');
  await gallery.scrollIntoViewIfNeeded();
  // Add photo and the collage; no tile of its own for any style.
  await expect(gallery.getByRole('button')).toHaveCount(2);
  await expect(collage(page)).toHaveCount(1);
  await expect(collage(page)).toContainText('Paintings');
  await expect(collage(page).locator('img')).toHaveCount(4);
  // The style seen comes first.
  await expect(collage(page).locator('img').first()).toHaveAttribute('src', 'https://pictures.test/p-cezanne.svg');
});

test('the overview is titled Paintings with the recipe under it, and at 390 px the large picture stays in view after tapping the last style', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openPizza(page);
  const sheet = await openOverview(page);
  await expect(sheet).toHaveAccessibleDescription('Classic Margherita Pizza');
  await expect(large(page).locator('img')).toHaveAttribute('src', 'https://pictures.test/p-cezanne.svg');

  // One row of seven styles that scrolls sideways, not a grid.
  await expect(styles(page).getByRole('button')).toHaveCount(7);
  const strip = await styles(page).boundingBox();
  const first = (await tile(page, 'Baroque').boundingBox())!;
  const last = tile(page, 'Creative');
  expect(Math.abs((await last.boundingBox())!.y - first.y)).toBeLessThan(2);
  expect(strip!.height).toBeLessThan(160);

  await last.click();
  await expect(last).toHaveAttribute('aria-pressed', 'true');
  // The tapped tile is scrolled into view, and the large picture stays on screen.
  const tapped = (await last.boundingBox())!;
  expect(tapped.x).toBeGreaterThanOrEqual(0);
  expect(tapped.x + tapped.width).toBeLessThanOrEqual(390);
  const box = (await large(page).boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(844);
  expect(box.height).toBeGreaterThan(box.width * 0.7);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('the overview marks the style wanted, says which one arrives by tomorrow, and collects once per opening', async ({ page }) => {
  const { pictures } = await openPizza(page);
  const sheet = await openOverview(page);
  await expect(currentScene(page)).toHaveText('Fresh from the oven on the windowsill');

  await expect(styles(page).getByRole('button')).toHaveCount(7);
  await expect(tile(page, 'Post-Impressionism')).toHaveAttribute('aria-current', 'true');
  await expect(tile(page, 'Post-Impressionism')).toHaveAttribute('aria-pressed', 'true');
  await expect(tile(page, 'Baroque')).not.toHaveAttribute('aria-current', 'true');
  await expect(tile(page, 'Cubism')).toHaveAccessibleName('Cubism, arrives by tomorrow');
  await expect(tile(page, 'Creative')).not.toContainText('Arrives by tomorrow');

  // A job is waiting: finished batches are collected when the overview opens, once.
  const collected = () => pictures.requests.filter((r) => r.action === 'collect-pictures').length;
  await expect.poll(collected).toBe(1);
  expect(pictures.requests.find((r) => r.action === 'collect-pictures')?.body).toEqual({ recipeId: 'recipe-a' });
  await page.waitForTimeout(500);
  expect(collected()).toBe(1);

  await page.keyboard.press('Escape');
  await expect(overview(page)).toHaveCount(0);
  await openOverview(page);
  await expect.poll(collected).toBe(2);
  void sheet;
});

test('a style ordered in Batch mode says it arrives by tomorrow, with no spinner, and Paint now paints it at once', async ({ page }) => {
  const { pictures } = await openPizza(page);
  const sheet = await openOverview(page);
  const cubism = tile(page, 'Cubism');
  await expect(cubism).toContainText('Arrives by tomorrow');
  await expect(cubism.locator('.animate-spin')).toHaveCount(0);

  await cubism.click();
  await expect(large(page)).toContainText('This picture is painted together with others and arrives by tomorrow.');
  await expect(large(page).locator('.animate-spin')).toHaveCount(0);
  await expect(large(page)).toContainText('Counts as one of your 20 pictures a day.');
  // Nothing to use as the cover yet.
  await expect(thisPicture(page)).toHaveCount(0);

  pictures.hold();
  await large(page).getByRole('button', { name: 'Paint now' }).click();
  await expect(large(page).getByRole('status')).toBeVisible();
  await expect(large(page).getByRole('button', { name: 'Paint now' })).toBeDisabled();
  await expect(tile(page, 'Baroque')).toBeDisabled();
  pictures.release();

  await expect(large(page).locator('img')).toHaveAttribute('src', 'https://pictures.test/p-repaint-1.svg');
  await expect(tile(page, 'Cubism')).toHaveAccessibleName('Cubism');
  await expect(tile(page, 'Cubism').locator('img')).toHaveAttribute('src', 'https://pictures.test/p-repaint-1.svg');
  expect(pictures.requests.filter((r) => r.action === 'repaint')).toEqual([
    { action: 'repaint', body: { recipeId: 'recipe-a', sceneId: 'scene-1', style: 'cubism' } },
  ]);
  // Painted now, not chosen: the recipe keeps its style until Use as cover.
  await expect(thisPicture(page).getByRole('button', { name: 'Use as cover' })).toBeVisible();
  await expect(sheet.getByText('Your style from Settings: Post-Impressionism')).toBeVisible();
  expect(pictures.writes).toEqual([]);
});

test('a style the scene has offers no repaint; Pop Art offers Paint as for a missing variant; Creative offers New idea', async ({ page }) => {
  const { pictures } = await openPizza(page, {
    pictures: [
      ...PICTURES.filter((p) => p.id !== 'p-pop-2'),
      picture('p-idea-1', 'scene-1', 'surprise', 38),
    ],
  });
  const sheet = await openOverview(page);
  const painting = /^(Paint|Repaint|New idea)/;

  await tile(page, 'Baroque').click();
  await expect(large(page).locator('img')).toHaveAttribute('src', 'https://pictures.test/p-baroque.svg');
  await expect(sheet.getByRole('button', { name: painting })).toHaveCount(0);
  await expect(sheet.getByRole('group', { name: 'Baroque', exact: true })).toHaveCount(0);

  await tile(page, 'Pop Art').click();
  const variants = sheet.getByRole('group', { name: 'Pop Art', exact: true });
  await expect(variants.getByRole('button')).toHaveText(['Frosting', 'Paint as Screen print', 'Sculpture']);
  // A tap on a variant shows it, and writes nothing.
  await variants.getByRole('button', { name: 'Sculpture' }).click();
  await expect(large(page).locator('img')).toHaveAttribute('src', 'https://pictures.test/p-pop-3.svg');
  await expect(variants.getByRole('button', { name: 'Sculpture' })).toHaveAttribute('aria-pressed', 'true');
  await variants.getByRole('button', { name: 'Paint as Screen print' }).click();
  await expect(large(page).locator('img')).toHaveAttribute('src', 'https://pictures.test/p-repaint-1.svg');
  await expect(large(page)).toContainText('Pop Art · Screen print');
  await expect(variants.getByRole('button')).toHaveText(['Frosting', 'Screen print', 'Sculpture']);
  await expect(variants.getByRole('button', { name: 'Screen print' })).toHaveAttribute('aria-pressed', 'true');

  await tile(page, 'Creative').click();
  const ideas = sheet.getByRole('group', { name: 'Creative', exact: true });
  await expect(ideas.getByRole('button')).toHaveText(['Picture 1', 'New idea']);
  await ideas.getByRole('button', { name: 'New idea' }).click();
  await expect(large(page).locator('img')).toHaveAttribute('src', 'https://pictures.test/p-repaint-2.svg');
  await expect(ideas.getByRole('button')).toHaveText(['Picture 1', 'Picture 2', 'New idea']);

  expect(pictures.requests.filter((r) => r.action === 'repaint').map((r) => r.body)).toEqual([
    { recipeId: 'recipe-a', sceneId: 'scene-1', style: 'pop', variant: 'screen-print' },
    { recipeId: 'recipe-a', sceneId: 'scene-1', style: 'surprise' },
  ]);
  expect(pictures.writes).toEqual([]);
});

test('tapping a style only previews it; Use as cover sets it for this recipe, the source line says so, and Back to my style takes it away', async ({ page }) => {
  const { pictures, recipe } = await openPizza(page);
  const sheet = await openOverview(page);
  await expect(sheet.getByText('Your style from Settings: Post-Impressionism')).toBeVisible();
  // The picture the recipe shows is the cover already.
  await expect(thisPicture(page)).toContainText('This is the cover');
  await expect(thisPicture(page).getByRole('button', { name: 'Use as cover' })).toHaveCount(0);

  await tile(page, 'Baroque').click();
  await expect(large(page).locator('img')).toHaveAttribute('src', 'https://pictures.test/p-baroque.svg');
  await expect(tile(page, 'Baroque')).toHaveAttribute('aria-pressed', 'true');
  await expect(tile(page, 'Post-Impressionism')).toHaveAttribute('aria-current', 'true');
  await expect(thisPicture(page)).toContainText('This recipe then shows Baroque instead of your style.');
  expect(pictures.writes).toEqual([]);

  await thisPicture(page).getByRole('button', { name: 'Use as cover' }).click();
  await expect(sheet.getByText('For this recipe only: Baroque')).toBeVisible();
  await expect(thisPicture(page)).toContainText('This is the cover');
  await expect(tile(page, 'Baroque')).toHaveAttribute('aria-current', 'true');
  expect(pictures.writes).toEqual([
    { table: 'recipe_picture_choices', row: { user_id: MOCK_USER.id, recipe_id: 'recipe-a', scene_id: 'scene-1', style: 'baroque', painting_over_photo: true, photo_url: null } },
    { table: 'scene_picture_choices', row: { user_id: MOCK_USER.id, scene_id: 'scene-1', style: 'baroque', picture_id: 'p-baroque' } },
  ]);
  // Back to my style is said once, in the source line.
  await expect(sheet.getByRole('button', { name: 'Back to my style' })).toHaveCount(1);

  await page.keyboard.press('Escape');
  await expect(overview(page)).toHaveCount(0);
  const label = recipe.getByRole('button', { name: 'Baroque · for this recipe only' });
  await expect(label).toBeVisible();
  await expect(recipe.locator('[data-hero="photo"] img')).toHaveAttribute('src', 'https://pictures.test/p-baroque.svg');

  // The label opens the overview.
  await label.click();
  await expect(overview(page)).toBeVisible();
  await overview(page).getByRole('button', { name: 'Back to my style' }).click();
  await expect(overview(page).getByText('Your style from Settings: Post-Impressionism')).toBeVisible();
  await expect(overview(page).getByRole('button', { name: 'Back to my style' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(recipe.getByRole('button', { name: 'Baroque · for this recipe only' })).toHaveCount(0);
  await expect(recipe.locator('[data-hero="photo"] img')).toHaveAttribute('src', 'https://pictures.test/p-cezanne.svg');

  // Choosing is never painting: no route but the collection was called.
  expect(pictures.requests.map((r) => r.action)).toEqual(['collect-pictures', 'collect-pictures']);
  expect(pictures.writes.at(-1)).toEqual({ table: 'recipe_picture_choices', row: { user_id: MOCK_USER.id, recipe_id: 'recipe-a', style: null } });
});

test('Use as cover on a variant chooses the one previewed', async ({ page }) => {
  const { pictures } = await openPizza(page, { ownStyle: 'pop' });
  const sheet = await openOverview(page);
  const variants = sheet.getByRole('group', { name: 'Pop Art', exact: true });
  await expect(variants.getByRole('button')).toHaveText(['Frosting', 'Screen print', 'Sculpture']);
  await expect(variants.getByRole('button', { name: 'Frosting' })).toHaveAttribute('aria-pressed', 'true');
  await expect(large(page)).toContainText('Pop Art · Frosting');

  await variants.getByRole('button', { name: 'Screen print' }).click();
  await expect(large(page)).toContainText('Pop Art · Screen print');
  // Pop Art is this person's style: nothing to warn about.
  await expect(thisPicture(page)).not.toContainText('instead of your style');
  await thisPicture(page).getByRole('button', { name: 'Use as cover' }).click();
  await expect(thisPicture(page)).toContainText('This is the cover');
  expect(pictures.writes).toEqual([
    { table: 'recipe_picture_choices', row: { user_id: MOCK_USER.id, recipe_id: 'recipe-a', scene_id: 'scene-1', style: null, painting_over_photo: true, photo_url: null } },
    { table: 'scene_picture_choices', row: { user_id: MOCK_USER.id, scene_id: 'scene-1', style: 'pop', picture_id: 'p-pop-2' } },
  ]);
  await expect(sheet.getByText('Your style from Settings: Pop Art')).toBeVisible();
});

test('Use as cover on the painting shown while the recipe shows its photo switches to the painting and writes only that choice', async ({ page }) => {
  const PHOTO = 'https://pictures.test/photo-cover.svg';
  const { pictures, recipe } = await openPizza(page, { recipe: { image_url: PHOTO, cover_shows_dish: true } });
  // A painting exists, but the recipe shows its photo.
  await expect(recipe.locator('[data-hero="photo"] img')).toHaveAttribute('src', PHOTO);

  const sheet = await openOverview(page);
  // The large picture is the painting this person sees; it is not the cover.
  await expect(large(page).locator('img')).toHaveAttribute('src', 'https://pictures.test/p-cezanne.svg');
  await expect(thisPicture(page)).not.toContainText('This is the cover');
  // Their own style: nothing to warn about.
  await expect(thisPicture(page)).not.toContainText('instead of your style');
  expect(pictures.writes).toEqual([]);

  await thisPicture(page).getByRole('button', { name: 'Use as cover' }).click();
  await expect(thisPicture(page)).toContainText('This is the cover');
  await expect(thisPicture(page).getByRole('button', { name: 'Use as cover' })).toHaveCount(0);
  // One write, the painting over the photo: no scene, no style, no picture of a style.
  expect(pictures.writes).toEqual([
    { table: 'recipe_picture_choices', row: { user_id: MOCK_USER.id, recipe_id: 'recipe-a', painting_over_photo: true, photo_url: null } },
  ]);
  await expect(sheet.getByText('Your style from Settings: Post-Impressionism')).toBeVisible();
  // Choosing is never painting.
  expect(pictures.requests.filter((r) => r.action !== 'collect-pictures')).toEqual([]);

  await page.keyboard.press('Escape');
  await expect(overview(page)).toHaveCount(0);
  await expect(recipe.locator('[data-hero="photo"] img')).toHaveAttribute('src', 'https://pictures.test/p-cezanne.svg');
  await expect(recipe.getByRole('button', { name: /for this recipe only/ })).toHaveCount(0);
});

test('an earlier scene offers no Paint now and points to New scene', async ({ page }) => {
  const EARLIER: MockScene = {
    id: 'scene-earlier', recipe_id: 'recipe-a', kind: 'legacy', created_at: at(5), created_by: null,
    title_en: 'Earlier picture', title_de: 'Früheres Bild',
  };
  const { pictures } = await openPizza(page, { scenes: [EARLIER], pictures: [picture('p-marker', 'scene-earlier', 'marker', 5)], waiting: [] });
  const sheet = await openOverview(page);
  // The earlier drawing, shown large, and as a tile of its own after the seven.
  await expect(large(page).locator('img')).toHaveAttribute('src', 'https://pictures.test/p-marker.svg');
  await expect(styles(page).getByRole('button')).toHaveCount(8);

  await tile(page, 'Baroque').click();
  await expect(large(page)).toContainText('An earlier picture exists in one style only. New scene paints every style.');
  await expect(sheet.getByRole('button', { name: 'Paint now' })).toHaveCount(0);
  await expect(sheet.getByRole('button', { name: 'New scene' })).toBeEnabled();
  await tile(page, 'Pop Art').click();
  await expect(sheet.getByRole('button', { name: /^Paint as/ })).toHaveCount(0);
  await tile(page, 'Creative').click();
  await expect(sheet.getByRole('button', { name: 'New idea' })).toHaveCount(0);
  expect(pictures.requests.map((r) => r.action)).toEqual([]);
});

test('an earlier marker picture can be looked at, but is never offered as this recipe\'s style', async ({ page }) => {
  const EARLIER: MockScene = {
    id: 'scene-earlier', recipe_id: 'recipe-a', kind: 'legacy', created_at: at(5), created_by: null,
    title_en: 'Earlier picture', title_de: 'Früheres Bild',
  };
  // An earlier drawing, painted again since in two offered styles.
  await openPizza(page, {
    scenes: [EARLIER],
    pictures: [
      picture('p-marker', 'scene-earlier', 'marker', 5),
      picture('p-earlier-cezanne', 'scene-earlier', 'cezanne', 6),
      picture('p-earlier-baroque', 'scene-earlier', 'baroque', 7),
    ],
    waiting: [],
  });
  await openOverview(page);

  await tile(page, 'Marker').click();
  await expect(large(page).locator('img')).toHaveAttribute('src', 'https://pictures.test/p-marker.svg');
  await expect(thisPicture(page).getByRole('button', { name: 'Use as cover' })).toHaveCount(0);

  // An offered style of the same scene still is.
  await tile(page, 'Baroque').click();
  await expect(thisPicture(page).getByRole('button', { name: 'Use as cover' })).toBeVisible();
});

test('New scene tapped twice quickly sends one request, paints in place of the picture, and the scene before moves down the Scenes list', async ({ page }) => {
  const { pictures } = await openPizza(page);
  const sheet = await openOverview(page);
  pictures.hold();
  await sheet.getByRole('button', { name: 'New scene' }).dblclick();
  await expect(sheet.getByRole('button', { name: 'New scene' })).toBeDisabled();
  await expect(large(page).getByRole('status')).toHaveText('Painting a new scene…');
  // The gallery shows the picture coming, behind the sheet (which keeps the
  // recipe out of the accessibility tree while it is open).
  await expect(page.locator('#recipe-gallery').getByRole('status', { includeHidden: true })).toContainText('Creating the picture…');
  pictures.release();

  await expect(currentScene(page)).toHaveText('A new scene');
  await expect(large(page).locator('img')).toHaveAttribute('src', 'https://pictures.test/p-new-1.svg');
  expect(pictures.requests.filter((r) => r.action === 'new-scene')).toEqual([{ action: 'new-scene', body: { recipeId: 'recipe-a' } }]);
  await expect(sceneRow(page, /Fresh from the oven on the windowsill/)).toBeVisible();
  // Newest first.
  await expect(scenesBlock(page).getByRole('listitem').first()).toContainText('Fresh from the oven on the windowsill');
});

test('New scene shows "Painting a new scene…" in place of the picture, and the old picture comes back if it fails', async ({ page }) => {
  const { pictures } = await openPizza(page, {
    refuse: { 'new-scene': { status: 502, error: 'The picture could not be created. The recipe stays as it was.' } },
  });
  const sheet = await openOverview(page);
  await expect(large(page).locator('img')).toHaveAttribute('src', 'https://pictures.test/p-cezanne.svg');
  pictures.hold();
  await sheet.getByRole('button', { name: 'New scene' }).click();
  const painting = large(page).getByRole('status');
  await expect(painting).toHaveText('Painting a new scene…');
  await expect(large(page).locator('img')).toHaveCount(0);
  // The dashed area keeps the picture's 4:3, so nothing below jumps.
  const box = (await painting.boundingBox())!;
  expect(Math.abs(box.width / box.height - 4 / 3)).toBeLessThan(0.02);
  // Nothing else can be painted or chosen meanwhile.
  await expect(tile(page, 'Baroque')).toBeDisabled();
  await expect(sceneRow(page, /On a picnic blanket in the sun/)).toBeDisabled();
  pictures.release();

  await expect(sheet.getByRole('alert')).toHaveText('The picture could not be created. The recipe stays as it was.');
  await expect(large(page).getByRole('status')).toHaveCount(0);
  await expect(large(page).locator('img')).toHaveAttribute('src', 'https://pictures.test/p-cezanne.svg');
  await expect(currentScene(page)).toHaveText('Fresh from the oven on the windowsill');
  await expect(sheet.getByRole('button', { name: 'New scene' })).toBeEnabled();
  await expect(page.locator('[data-sonner-toast]')).toHaveCount(0);
});

test('the Scenes list names who made a scene, and choosing one shows it', async ({ page }) => {
  const { pictures } = await openPizza(page);
  await openOverview(page);
  const block = scenesBlock(page);
  await expect(block.getByRole('heading', { name: 'Scenes' })).toBeVisible();
  const picnic = sceneRow(page, /On a picnic blanket in the sun/);
  await expect(picnic).toContainText('by Charlotte');
  // Only the other scene is listed; the one seen is its title above, and cannot be deleted.
  await expect(block.getByRole('listitem')).toHaveCount(1);
  await expect(currentScene(page)).toHaveText('Fresh from the oven on the windowsill');
  await expect(block.getByRole('button', { name: 'Delete scene' })).toHaveCount(1);

  await picnic.click();
  await expect(currentScene(page)).toHaveText('On a picnic blanket in the sun');
  await expect(large(page).locator('img')).toHaveAttribute('src', 'https://pictures.test/p-picnic.svg');
  expect(pictures.requests.find((r) => r.action === 'use-scene')?.body).toEqual({ recipeId: 'recipe-a', sceneId: 'scene-0' });
  // The scene seen before is now among the others, made by nobody named.
  const before = block.getByRole('listitem').filter({ hasText: 'Fresh from the oven on the windowsill' });
  await expect(before).toBeVisible();
  await expect(before).not.toContainText('by ');
});

test('switching to another scene shows it at once with a spinner on its row, and a double tap sends one request', async ({ page }) => {
  const { pictures } = await openPizza(page);
  const sheet = await openOverview(page);
  await expect(large(page).locator('img')).toHaveAttribute('src', 'https://pictures.test/p-cezanne.svg');
  pictures.hold();
  const picnic = sceneRow(page, /On a picnic blanket in the sun/);
  await picnic.dblclick();

  // Shown at once, while the choice is still being saved.
  await expect(large(page).locator('img')).toHaveAttribute('src', 'https://pictures.test/p-picnic.svg');
  await expect(picnic).toHaveAttribute('aria-busy', 'true');
  await expect(picnic.locator('.animate-spin')).toHaveCount(1);
  // A second tap is visibly blocked, and so is everything else that acts.
  await expect(picnic).toBeDisabled();
  await expect(sheet.getByRole('button', { name: 'New scene' })).toBeDisabled();
  await expect(sheet.getByRole('button', { name: 'Delete scene' })).toBeDisabled();
  pictures.release();

  await expect(currentScene(page)).toHaveText('On a picnic blanket in the sun');
  await expect(sceneRow(page, /On a picnic blanket in the sun/)).toHaveCount(0);
  await expect(sceneRow(page, /Fresh from the oven on the windowsill/)).toBeEnabled();
  await expect(scenesBlock(page).locator('.animate-spin')).toHaveCount(0);
  expect(pictures.requests.filter((r) => r.action === 'use-scene')).toEqual([
    { action: 'use-scene', body: { recipeId: 'recipe-a', sceneId: 'scene-0' } },
  ]);
  // Switching paints nothing; a scene of today's kind has its missing styles ordered.
  expect(pictures.requests.map((r) => r.action).filter((a) => a !== 'collect-pictures')).toEqual(['use-scene']);
  await expect(tile(page, 'Baroque')).toContainText('Arrives by tomorrow');
});

test('switching to an earlier scene sends use-scene only, and nothing paints', async ({ page }) => {
  const EARLIER: MockScene = {
    id: 'scene-earlier', recipe_id: 'recipe-a', kind: 'legacy', created_at: at(5), created_by: null,
    title_en: 'Earlier picture', title_de: 'Früheres Bild',
  };
  const { pictures } = await openPizza(page, {
    scenes: [SCENE, EARLIER],
    pictures: [...PICTURES.filter((p) => p.scene_id === 'scene-1'), picture('p-marker', 'scene-earlier', 'marker', 5)],
    waiting: [],
  });
  const sheet = await openOverview(page);
  await sceneRow(page, /Earlier picture/).click();

  await expect(currentScene(page)).toHaveText('Earlier picture');
  // The scene shows the one picture it has, labelled with its style.
  await expect(large(page).locator('img')).toHaveAttribute('src', 'https://pictures.test/p-marker.svg');
  await expect(large(page).locator('figcaption')).toHaveText('Marker');
  await expect(styles(page).getByText('Arrives by tomorrow')).toHaveCount(0);
  await expect(sheet.getByRole('button', { name: 'Paint now' })).toHaveCount(0);
  expect(pictures.requests.map((r) => r.action)).toEqual(['use-scene']);
  expect(pictures.waiting).toEqual([]);
  expect(pictures.pictures).toHaveLength(8);
});

test('deleting a scene asks nothing, offers Undo for 5 s, and Undo keeps it', async ({ page }) => {
  await page.clock.install();
  const { pictures } = await openPizza(page, { people: [] });
  const sheet = await openOverview(page);
  const block = scenesBlock(page);
  await stopClock(page);
  await block.getByRole('listitem').filter({ hasText: 'On a picnic blanket in the sun' }).getByRole('button', { name: 'Delete scene' }).click();

  // No question: the row says so in its place, with Undo.
  const undoRow = block.getByRole('status');
  await expect(undoRow).toContainText('Scene deleted');
  await expect(undoRow).not.toContainText('also for');
  await expect(undoRow.getByRole('button', { name: 'Undo' })).toBeVisible();
  await expect(sceneRow(page, /On a picnic blanket in the sun/)).toHaveCount(0);
  await expect(sheet.getByRole('button', { name: 'Delete', exact: true })).toHaveCount(0);
  await expect(sheet.getByText(/for everyone\?/)).toHaveCount(0);

  await page.clock.runFor(3000);
  await page.waitForTimeout(200);
  expect(deletes(pictures)).toEqual([]);
  await undoRow.getByRole('button', { name: 'Undo' }).click();
  await expect(sceneRow(page, /On a picnic blanket in the sun/)).toBeVisible();
  await expect(block.getByRole('status')).toHaveCount(0);
  await page.clock.runFor(10_000);
  await page.waitForTimeout(300);
  expect(deletes(pictures)).toEqual([]);

  // Deleted again and left alone: after 5 s it goes, once, and not before.
  await block.getByRole('listitem').filter({ hasText: 'On a picnic blanket in the sun' }).getByRole('button', { name: 'Delete scene' }).click();
  await page.clock.runFor(4900);
  await page.waitForTimeout(200);
  expect(deletes(pictures)).toEqual([]);
  await page.clock.runFor(100);
  await expect.poll(() => deletes(pictures)).toEqual([{ action: 'delete-pictures', body: { recipeId: 'recipe-a', sceneId: 'scene-0' } }]);
  await expect(block.getByRole('status')).toHaveCount(0);
  await expect(block.getByText('On a picnic blanket in the sun')).toHaveCount(0);
  await page.clock.runFor(10_000);
  await page.waitForTimeout(300);
  expect(deletes(pictures)).toHaveLength(1);
});

test('closing the overview within 5 s deletes at once, once', async ({ page }) => {
  await page.clock.install();
  const { pictures } = await openPizza(page, { people: [] });
  await openOverview(page);
  await stopClock(page);
  await scenesBlock(page).getByRole('listitem').filter({ hasText: 'On a picnic blanket in the sun' }).getByRole('button', { name: 'Delete scene' }).click();
  await expect(scenesBlock(page).getByRole('status')).toContainText('Scene deleted');

  await page.keyboard.press('Escape');
  // A second for the sheet to close, far short of the 5 s.
  await page.clock.runFor(1000);
  await expect(overview(page)).toHaveCount(0);
  // At once: the 5 s have not passed.
  await expect.poll(() => deletes(pictures), { timeout: 2000 }).toEqual([{ action: 'delete-pictures', body: { recipeId: 'recipe-a', sceneId: 'scene-0' } }]);
  await page.clock.runFor(10_000);
  await page.waitForTimeout(300);
  expect(deletes(pictures)).toHaveLength(1);

  // Opened again, it is gone.
  await page.clock.resume();
  await openOverview(page);
  await expect(currentScene(page)).toHaveText('Fresh from the oven on the windowsill');
  await expect(scenesBlock(page).getByText('On a picnic blanket in the sun')).toHaveCount(0);
  await expect(scenesBlock(page).getByRole('status')).toHaveCount(0);
});

test('a delete waiting behind one still being sent stays hidden, also after closing and opening again', async ({ page }) => {
  await page.clock.install();
  const MARBLE: MockScene = {
    id: 'scene-2', recipe_id: 'recipe-a', kind: 'scene', created_at: at(20), created_by: null,
    title_en: 'On a marble counter with flour dust', title_de: 'Auf einer Marmorplatte mit Mehlstaub',
  };
  const TERRACE: MockScene = {
    id: 'scene-3', recipe_id: 'recipe-a', kind: 'scene', created_at: at(15), created_by: null,
    title_en: 'On a sunny terrace table', title_de: 'Auf einem sonnigen Terrassentisch',
  };
  const { pictures } = await openPizza(page, {
    people: [],
    scenes: [SCENE, CHARLOTTES, MARBLE, TERRACE],
    pictures: [...PICTURES, picture('p-marble', 'scene-2', 'cezanne', 21), picture('p-terrace', 'scene-3', 'cezanne', 16)],
  });
  await openOverview(page);
  const block = scenesBlock(page);
  const deleteRow = (title: string) => block.getByRole('listitem').filter({ hasText: title }).getByRole('button', { name: 'Delete scene' });

  await stopClock(page);
  pictures.hold();
  // The picnic is sent (and held); the marble counter waits behind it; the terrace waits for its Undo.
  await deleteRow('On a picnic blanket in the sun').click();
  await deleteRow('On a marble counter with flour dust').click();
  await expect.poll(() => deletes(pictures).length).toBe(1);
  await deleteRow('On a sunny terrace table').click();

  await expect(sceneRow(page, /On a picnic blanket/)).toHaveCount(0);
  await expect(sceneRow(page, /On a marble counter/)).toHaveCount(0);
  await expect(block.getByRole('status')).toHaveCount(1);
  await expect(block.getByRole('button', { name: 'Delete scene' })).toHaveCount(0);

  // Closing sends the terrace too; opened again, all three stay hidden while the first is held.
  await page.keyboard.press('Escape');
  // A second for the sheet to close, far short of the terrace's 5 s.
  await page.clock.runFor(1000);
  await expect(overview(page)).toHaveCount(0);
  await page.clock.resume();
  await openOverview(page);
  await expect(currentScene(page)).toHaveText('Fresh from the oven on the windowsill');
  await expect(block.getByRole('listitem')).toHaveCount(0);

  pictures.release();
  await expect.poll(() => deletes(pictures).map((r) => r.body.sceneId)).toEqual(['scene-0', 'scene-2', 'scene-3']);
  await expect(overview(page).getByRole('alert')).toHaveCount(0);
  await expect(block.getByRole('listitem')).toHaveCount(0);
});

test('with a connected person the line names them', async ({ page }) => {
  await page.clock.install();
  const { pictures } = await openPizza(page, { people: [CHARLOTTE, { id: 'max-id', name: 'Max', email: 'max@example.com' }] });
  await openOverview(page);
  await stopClock(page);
  await scenesBlock(page).getByRole('listitem').filter({ hasText: 'On a picnic blanket in the sun' }).getByRole('button', { name: 'Delete scene' }).click();
  const undoRow = scenesBlock(page).getByRole('status');
  await expect(undoRow).toContainText('Scene deleted, also for Charlotte, Max');
  await undoRow.getByRole('button', { name: 'Undo' }).click();
  await expect(sceneRow(page, /On a picnic blanket in the sun/)).toBeVisible();
  await page.clock.runFor(10_000);
  await page.waitForTimeout(300);
  expect(deletes(pictures)).toEqual([]);
});

test('Delete this picture is offered for a variant not shown, and undone like a scene', async ({ page }) => {
  await page.clock.install();
  const { pictures } = await openPizza(page, { people: [] });
  const sheet = await openOverview(page);
  await tile(page, 'Pop Art').click();
  const variants = sheet.getByRole('group', { name: 'Pop Art', exact: true });
  // Not for the picture of the style this person sees (Frosting, the oldest).
  await expect(thisPicture(page).getByRole('button', { name: 'Delete this picture' })).toHaveCount(0);
  await variants.getByRole('button', { name: 'Screen print', exact: true }).click();
  await stopClock(page);
  await thisPicture(page).getByRole('button', { name: 'Delete this picture' }).click();

  // No question; hidden at once, the large picture back to the one seen.
  const undoRow = sheet.getByRole('status').filter({ hasText: 'Picture deleted' });
  await expect(undoRow).toBeVisible();
  await expect(undoRow).not.toContainText('also for');
  await expect(sheet.getByText(/for everyone\?/)).toHaveCount(0);
  await expect(variants.getByRole('button', { name: 'Screen print', exact: true })).toHaveCount(0);
  await expect(large(page).locator('img')).toHaveAttribute('src', 'https://pictures.test/p-pop-1.svg');

  await undoRow.getByRole('button', { name: 'Undo' }).click();
  await expect(variants.getByRole('button', { name: 'Screen print', exact: true })).toBeVisible();
  await expect(sheet.getByRole('status').filter({ hasText: 'Picture deleted' })).toHaveCount(0);
  await page.clock.runFor(10_000);
  await page.waitForTimeout(300);
  expect(deletes(pictures)).toEqual([]);

  // Deleted for real after 5 s, once.
  await variants.getByRole('button', { name: 'Screen print', exact: true }).click();
  await thisPicture(page).getByRole('button', { name: 'Delete this picture' }).click();
  await page.clock.runFor(5000);
  await expect.poll(() => deletes(pictures)).toEqual([
    { action: 'delete-pictures', body: { recipeId: 'recipe-a', sceneId: 'scene-1', pictureId: 'p-pop-2' } },
  ]);
  await expect(sheet.getByRole('status').filter({ hasText: 'Picture deleted' })).toHaveCount(0);
  await expect(variants.getByRole('button', { name: 'Paint as Screen print' })).toBeVisible();
});

test("a connected account's recipe offers New scene, and Use as cover, never Delete", async ({ page }) => {
  await openPizza(page, { owner: 'someone-else' });
  const sheet = await openOverview(page);
  await expect(sheet.getByRole('button', { name: 'New scene' })).toBeEnabled();
  // Deleting takes a picture from everyone, so it is the owner's alone.
  await tile(page, 'Pop Art').click();
  await sheet.getByRole('group', { name: 'Pop Art', exact: true }).getByRole('button', { name: 'Screen print' }).click();
  await expect(thisPicture(page).getByRole('button', { name: 'Use as cover' })).toBeEnabled();
  await expect(sheet.getByRole('button', { name: /Delete/ })).toHaveCount(0);
});

test("a connected account's recipe without a scene offers Create a picture", async ({ page }) => {
  const { pictures, recipe } = await openPizza(page, { owner: 'someone-else', scenes: [], pictures: [], waiting: [] });
  await recipe.getByTitle('More options').click();
  await page.getByRole('menu').getByRole('button', { name: 'Create a picture' }).click();
  await expect(collage(page)).toBeVisible();
  expect(pictures.requests.map((r) => r.action)).toEqual(['new-scene']);
});

test("the owner whose only scene a connected account painted is led to it, and offered no first picture", async ({ page }) => {
  // picture_view never makes someone else's scene the owner's default: Anna
  // sees none until she chooses it, and must not be asked to paint again.
  const { recipe, pictures } = await openPizza(page, { scenes: [CHARLOTTES], pictures: PICTURES.filter((p) => p.scene_id === 'scene-0'), waiting: [] });
  await expect(recipe.locator('[data-hero="placeholder"]')).toBeVisible();
  await expect(collage(page)).toContainText('Paintings');

  await recipe.getByTitle('More options').click();
  const menu = page.getByRole('menu');
  await expect(menu.getByRole('button', { name: 'Regenerate tags' })).toBeVisible();
  await expect(menu.getByRole('button', { name: /picture/ })).toHaveCount(0);
  await recipe.getByTitle('More options').click();
  await expect(menu).toHaveCount(0);

  await openOverview(page);
  await expect(currentScene(page)).toHaveCount(0);
  const picnic = sceneRow(page, /On a picnic blanket in the sun/);
  await expect(picnic).toContainText('by Charlotte');
  await picnic.click();
  await expect(currentScene(page)).toHaveText('On a picnic blanket in the sun');
  expect(pictures.requests.map((r) => r.action)).toEqual(['use-scene']);
});

test('the painting always carries its style, with the variant, and "for this recipe only" when it is not your own', async ({ page }) => {
  const { recipe } = await openPizza(page, { ownStyle: 'pop' });
  // Your own style, no choice for this recipe: the style alone says what it is, with its variant.
  const own = recipe.locator('[data-style-label]');
  await expect(own).toHaveCount(1);
  await expect(own).toHaveText(/^Pop Art · (Frosting|Screen print|Sculpture)$/);
  await expect(own).not.toContainText('for this recipe only');
  await own.click();
  await expect(overview(page)).toBeVisible();
  await tile(page, 'Baroque').click();
  await thisPicture(page).getByRole('button', { name: 'Use as cover' }).click();
  await expect(thisPicture(page)).toContainText('This is the cover');
  await page.keyboard.press('Escape');
  await expect(recipe.locator('[data-style-label]')).toHaveText('Baroque · for this recipe only');
});

test('the style marked is the one wanted: still in the batch, it says so, and the picture shown fills the gap', async ({ page }) => {
  // Cubism is this person's style and still in the batch; the scene has a
  // Post-Impressionist picture, which the recipe shows meanwhile.
  const { recipe } = await openPizza(page, { ownStyle: 'cubism' });
  await expect(recipe.locator('[data-hero="photo"] img')).toHaveAttribute('src', 'https://pictures.test/p-cezanne.svg');
  await expect(recipe.locator('[data-hero="placeholder"]')).toHaveCount(0);
  // Nothing was chosen for this recipe, so nothing says "this recipe only".
  await expect(recipe.getByRole('button', { name: /for this recipe only/ })).toHaveCount(0);

  const sheet = await openOverview(page);
  const cubism = tile(page, 'Cubism');
  await expect(cubism).toHaveAttribute('aria-current', 'true');
  await expect(cubism).toContainText('Arrives by tomorrow');
  await expect(tile(page, 'Post-Impressionism')).not.toHaveAttribute('aria-current', 'true');
  // The picture shown meanwhile is the cover, and nothing pretends it is this recipe's style.
  await expect(sheet.getByText('Your style from Settings: Cubism')).toBeVisible();
  await expect(thisPicture(page)).toContainText('This is the cover');
});

test('closed and opened again while the first picture is painted, it still shows it coming and paints once', async ({ page }) => {
  const { pictures, recipe } = await openPizza(page, { scenes: [], pictures: [], waiting: [] });
  pictures.hold();
  await recipe.getByTitle('More options').click();
  await page.getByRole('menu').getByRole('button', { name: 'Create a picture' }).click();
  await expect(recipe.getByRole('status').filter({ hasText: 'Creating the picture…' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // Opened again: a new instance of the recipe, the request still under way.
  await page.getByText('Classic Margherita Pizza').first().click();
  await expect(recipe.getByText('Prepare dough.', { exact: false })).toBeVisible();
  await expect(recipe.getByRole('status').filter({ hasText: 'Creating the picture…' })).toBeVisible();
  await recipe.getByTitle('More options').click();
  const menu = page.getByRole('menu');
  await expect(menu.getByRole('button', { name: 'Creating the picture…' })).toBeDisabled();
  await expect(menu.getByRole('button', { name: 'Create a picture' })).toHaveCount(0);
  // A tap on it does nothing.
  await menu.getByRole('button', { name: 'Creating the picture…' }).dispatchEvent('click');

  pictures.release();
  await expect(collage(page)).toContainText('Paintings');
  await expect(recipe.locator('[data-hero="photo"] img')).toHaveAttribute('src', 'https://pictures.test/p-new-1.svg');
  expect(pictures.requests.filter((r) => r.action === 'new-scene')).toHaveLength(1);
  // The recipe is open again and shows it: nothing to announce.
  await expect(page.locator('[data-sonner-toast]')).toHaveCount(0);
});

test("a picture refused on a connected account's recipe without photos is still said", async ({ page }) => {
  const { recipe } = await openPizza(page, {
    owner: 'someone-else', scenes: [], pictures: [], waiting: [],
    refuse: { 'new-scene': { status: 502, error: 'The picture could not be created. The recipe stays as it was.' } },
  });
  await recipe.getByTitle('More options').click();
  await page.getByRole('menu').getByRole('button', { name: 'Create a picture' }).click();
  await expect(recipe.locator('#recipe-gallery').getByRole('alert')).toHaveText('The picture could not be created. The recipe stays as it was.');
  await expect(page.locator('[data-sonner-toast]')).toHaveCount(0);
});

test("the owner's Delete on a picture someone else shows is refused after the 5 s, and the picture comes back", async ({ page }) => {
  await page.clock.install();
  const { pictures } = await openPizza(page, { shownElsewhere: ['p-pop-2'] });
  const sheet = await openOverview(page);
  await tile(page, 'Pop Art').click();
  const variants = sheet.getByRole('group', { name: 'Pop Art', exact: true });
  await variants.getByRole('button', { name: 'Screen print', exact: true }).click();
  await stopClock(page);
  await thisPicture(page).getByRole('button', { name: 'Delete this picture' }).click();
  await expect(variants.getByRole('button', { name: 'Screen print', exact: true })).toHaveCount(0);
  await page.clock.runFor(5000);

  await expect(sheet.getByRole('alert')).toHaveText('Someone else shows this.');
  await expect(variants.getByRole('button', { name: 'Screen print', exact: true })).toBeVisible();
  await expect(sheet.getByRole('status').filter({ hasText: 'Picture deleted' })).toHaveCount(0);
  expect(deletes(pictures).map((r) => r.body)).toEqual([{ recipeId: 'recipe-a', sceneId: 'scene-1', pictureId: 'p-pop-2' }]);
  // Said in the sheet, never in a notification.
  await expect(page.locator('[data-sonner-toast]')).toHaveCount(0);
});

test('a used-up allowance is said in the sheet', async ({ page }) => {
  await openPizza(page, {
    refuse: {
      'new-scene': { status: 429, error: 'Daily AI call limit reached (100 calls/day). Resets at midnight UTC.' },
      repaint: { status: 429, error: 'You have had 20 pictures painted today, the most for one day. More tomorrow.' },
    },
  });
  const sheet = await openOverview(page);
  await sheet.getByRole('button', { name: 'New scene' }).click();
  await expect(sheet.getByRole('alert')).toHaveText('Daily AI call limit reached (100 calls/day). Resets at midnight UTC.');
  await tile(page, 'Creative').click();
  await large(page).getByRole('button', { name: 'Paint now' }).click();
  await expect(sheet.getByRole('alert')).toHaveText('You have had 20 pictures painted today, the most for one day. More tomorrow.');
  // The large picture is back to what it was, not stuck painting.
  await expect(large(page).getByRole('button', { name: 'Paint now' })).toBeEnabled();
  await expect(page.locator('[data-sonner-toast]')).toHaveCount(0);
});

test('a style painted already is refused in the server\'s words, in the sheet', async ({ page }) => {
  // Cubism was painted meanwhile on another device: the server says why it paints nothing.
  await openPizza(page, { refuse: { repaint: { status: 409, error: 'This style is painted once per scene. A new scene paints it again.' } } });
  const sheet = await openOverview(page);
  await tile(page, 'Cubism').click();
  await large(page).getByRole('button', { name: 'Paint now' }).click();
  await expect(sheet.getByRole('alert')).toHaveText('This style is painted once per scene. A new scene paints it again.');
});

test('at 360 px the overview fits without sideways scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await openPizza(page);
  const sheet = await openOverview(page);
  await tile(page, 'Pop Art').click();
  await sheet.getByRole('group', { name: 'Pop Art', exact: true }).getByRole('button', { name: 'Screen print' }).click();
  await expect(thisPicture(page).getByRole('button', { name: 'Use as cover' })).toBeVisible();
  const body = sheet.locator('[data-sheet-body]');
  expect(await body.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  // The strip scrolls by itself; everything else lies inside the screen, at least 44 px high.
  const strip = (await styles(page).boundingBox())!;
  expect(strip.x).toBeGreaterThanOrEqual(0);
  expect(strip.x + strip.width).toBeLessThanOrEqual(360);
  for (const button of await thisPicture(page).getByRole('button').all()) {
    const box = (await button.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(360);
    expect(box.height).toBeGreaterThanOrEqual(44);
  }
  for (const button of await scenesBlock(page).getByRole('button').all()) {
    const box = (await button.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(360);
    expect(box.height).toBeGreaterThanOrEqual(44);
  }
  await tile(page, 'Creative').click();
  const paintNow = (await large(page).getByRole('button', { name: 'Paint now' }).boundingBox())!;
  expect(paintNow.height).toBeGreaterThanOrEqual(44);
  expect(paintNow.x + paintNow.width).toBeLessThanOrEqual(360);
});

test.describe('in German', () => {
  test.use({ locale: 'de-DE' });

  test('the overview is "Gemälde", says where the style comes from, and New scene is "Neue Szene"', async ({ page }) => {
    await installMockBackend(page, {
      pictures: { scenes: [SCENE], pictures: PICTURES, waiting: [{ scene_id: 'scene-1', style: 'cubism' }], drawingOn: true },
    });
    await page.route('https://pictures.test/**', (route) => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: svg('x') }));
    await page.goto('/');
    await page.getByText('Classic Margherita Pizza').first().click();
    const recipe = page.getByRole('dialog', { name: 'Classic Margherita Pizza', exact: true });
    await page.locator('#recipe-gallery').getByRole('button', { name: /Gemälde/ }).click();
    const sheet = page.getByRole('dialog', { name: 'Gemälde', exact: true });
    await expect(sheet.getByText('Dein Stil aus den Einstellungen: Postimpressionismus')).toBeVisible();
    await expect(sheet.getByRole('region', { name: 'Szenen', exact: true }).getByRole('button', { name: 'Neue Szene' })).toBeVisible();
    const stile = sheet.getByRole('group', { name: 'Stile' });
    await expect(stile.getByRole('button', { name: 'Kubismus, kommt bis morgen' })).toContainText('Kommt bis morgen');
    await stile.getByRole('button', { name: /^Kubismus/ }).click();
    await expect(sheet.getByText('Dieses Bild wird mit anderen zusammen gemalt und kommt bis morgen.')).toBeVisible();
    await expect(sheet.getByRole('button', { name: 'Jetzt malen' })).toBeVisible();
    await expect(sheet.getByText('Zählt als eines deiner 20 Bilder pro Tag.')).toBeVisible();
    await stile.getByRole('button', { name: /^Barock/ }).click();
    const bild = sheet.getByRole('region', { name: 'Dieses Bild' });
    await expect(bild).toContainText('Dieses Rezept zeigt dann Barock statt deines Stils.');
    await bild.getByRole('button', { name: 'Als Titelbild verwenden' }).click();
    await expect(sheet.getByText('Nur für dieses Rezept: Barock')).toBeVisible();
    await expect(sheet.getByRole('button', { name: 'Zurück zu meinem Stil' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(recipe.getByRole('button', { name: 'Barock · nur für dieses Rezept' })).toBeVisible();
  });
});

test.describe('your style in Settings', () => {
  const RECIPE_C = {
    id: 'recipe-c', title: 'Lentil Soup', description: 'Red lentils and lemon.', ingredients: [{ amount: '200g', name: 'lentils', details: '' }],
    instructions: 'Simmer.', image_url: '', servings: 2, tags: ['Soup'], is_favourite: false, nutrition: null,
    created_at: new Date().toISOString(), preferred_language: 'en',
  };
  const WITH_CUBISM = [...PICTURES, picture('p-cubism', 'scene-1', 'cubism', 38)];

  async function openGeneral(page: Page, fixture: Partial<PictureFixture> = {}) {
    await page.setViewportSize({ width: 390, height: 844 });
    const pictures = await installMockBackend(page, {
      pictures: { scenes: [SCENE], pictures: WITH_CUBISM, drawingOn: true, moreRecipes: [RECIPE_C], ...fixture },
    });
    await page.route('https://pictures.test/**', (route) =>
      route.fulfill({ status: 200, contentType: 'image/svg+xml', body: svg(new URL(route.request().url()).pathname) }));
    await page.goto('/');
    await expect(page.locator('.recipe-card', { hasText: 'Classic Margherita Pizza' })).toBeVisible();
    await openSettings(page);
    const settings = page.getByRole('dialog', { name: 'Settings' });
    return { pictures, settings, group: settings.getByRole('group', { name: 'Style of your pictures' }) };
  }

  test('offers the seven styles and Random, never marker, and says what the admin chose until you choose', async ({ page }) => {
    const { group, settings } = await openGeneral(page, { adminStyle: 'baroque' });
    for (const name of ['Baroque', 'Impressionism', 'Post-Impressionism', 'Cubism', 'Pop Art', 'Modern', 'Creative', 'Random']) {
      await expect(group.getByRole('button', { name, exact: true })).toBeVisible();
    }
    await expect(group.getByRole('button')).toHaveCount(8);
    await expect(group.getByRole('button', { name: 'Marker' })).toHaveCount(0);
    await expect(settings.getByText('Until you choose: Baroque')).toBeVisible();
    await group.getByRole('button', { name: 'Cubism' }).click();
    await expect(group.getByRole('button', { name: 'Cubism' })).toHaveAttribute('aria-pressed', 'true');
    // Nothing is saved by a tap; the line is for the person who has not chosen.
    await expect(settings.getByText('Until you choose', { exact: false })).toHaveCount(0);
  });

  test('choosing Cubism and saving changes the card\'s picture, with no request to /api/', async ({ page }) => {
    const { pictures, settings, group } = await openGeneral(page);
    const card = page.locator('.recipe-card', { hasText: 'Classic Margherita Pizza' });
    await expect(card.locator('img').first()).toHaveAttribute('src', 'https://pictures.test/p-cezanne.svg');
    const api: string[] = [];
    page.on('request', (r) => { if (new URL(r.url()).pathname.startsWith('/api/')) api.push(r.url()); });

    await group.getByRole('button', { name: 'Cubism' }).click();
    expect(pictures.settingsWrites).toEqual([]);
    await settings.getByRole('button', { name: 'Save Settings' }).click();
    await expect(settings).toHaveCount(0);
    await expect(card.locator('img').first()).toHaveAttribute('src', 'https://pictures.test/p-cubism.svg');
    expect(pictures.settingsWrites).toEqual([{ user_id: MOCK_USER.id, temperature_unit: 'C', sketch_style: 'cubism', unit_system: null }]);
    // Settings' own Shortcut key read aside, nothing went to the server.
    expect(api.filter((url) => !url.includes('tab=shortcut-key'))).toEqual([]);
  });

  test('two recipes in another style: the line, Show filters to them, Use my style everywhere clears both', async ({ page }) => {
    const { pictures, settings } = await openGeneral(page, { otherStyles: { 'recipe-a': 'baroque', 'recipe-c': 'pop' } });
    await expect(settings.getByText('2 recipes show another style')).toBeVisible();
    await settings.getByRole('button', { name: 'Show', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'Settings' })).toHaveCount(0);
    await expect(page.locator('.recipe-card')).toHaveCount(2);
    await expect(page.locator('.recipe-card', { hasText: 'Avocado Toast' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Other style', exact: true })).toHaveAttribute('aria-pressed', 'true');

    // The chip leaves the filters like any other.
    await openSettings(page);
    const again = page.getByRole('dialog', { name: 'Settings' });
    await again.getByRole('button', { name: 'Use my style everywhere' }).click();
    await expect(again.getByText('another style', { exact: false })).toHaveCount(0);
    expect(pictures.recipeChoices.map((c) => c.style)).toEqual([null, null]);
    expect(pictures.writes.at(-1)).toEqual({ table: 'recipe_picture_choices', row: { recipe_ids: ['recipe-a', 'recipe-c'], style: null } });
    expect(pictures.requests).toEqual([]);
  });

  test('after Show, Back to my style in a recipe\'s overview drops it from the list, and the chip goes with the last one', async ({ page }) => {
    const { settings } = await openGeneral(page, { otherStyles: { 'recipe-a': 'baroque' } });
    await expect(settings.getByText('1 recipe shows another style')).toBeVisible();
    await settings.getByRole('button', { name: 'Show', exact: true }).click();
    const card = page.locator('.recipe-card', { hasText: 'Classic Margherita Pizza' });
    await expect(page.locator('.recipe-card')).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'Other style', exact: true })).toBeVisible();

    await card.click();
    await page.getByRole('dialog', { name: 'Classic Margherita Pizza', exact: true }).getByRole('button', { name: 'Baroque · for this recipe only' }).click();
    const sheet = page.getByRole('dialog', { name: 'Paintings', exact: true });
    await sheet.getByRole('button', { name: 'Back to my style' }).click();
    await expect(sheet.getByRole('button', { name: 'Back to my style' })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    // Nothing is left in another style: the chip goes and the whole list is back.
    await expect(page.getByRole('button', { name: 'Other style', exact: true })).toHaveCount(0);
    await expect(page.locator('.recipe-card')).toHaveCount(3);
  });

  test('saving a new style while Other style is on drops the recipes that now show it', async ({ page }) => {
    const { settings, group } = await openGeneral(page, { otherStyles: { 'recipe-a': 'cubism', 'recipe-c': 'pop' } });
    await settings.getByRole('button', { name: 'Show', exact: true }).click();
    await expect(page.locator('.recipe-card')).toHaveCount(2);
    await openSettings(page);
    const again = page.getByRole('dialog', { name: 'Settings' });
    await again.getByRole('group', { name: 'Style of your pictures' }).getByRole('button', { name: 'Cubism' }).click();
    await again.getByRole('button', { name: 'Save Settings' }).click();
    await expect(page.locator('.recipe-card')).toHaveCount(1);
    await expect(page.locator('.recipe-card', { hasText: 'Lentil Soup' })).toBeVisible();
    void group;
  });

  test('Settings says the style applies to all recipes except those with their own choice', async ({ page }) => {
    const { settings } = await openGeneral(page);
    await expect(settings.getByText('Applies to all recipes except those you chose a style for yourself.')).toBeVisible();
  });

  test('each style is a row with its epoch, what it looks like and its best-known painters, and the rows fit a 360 px phone', async ({ page }) => {
    const { settings, group } = await openGeneral(page);
    await page.setViewportSize({ width: 360, height: 740 });
    const baroque = group.getByRole('button', { name: 'Baroque', exact: true });
    await expect(baroque).toContainText('around 1600–1750');
    await baroque.click();
    const described = await baroque.getAttribute('aria-describedby');
    const text = page.locator(`[id="${described}"]`);
    await expect(text).toContainText('Willem Claesz. Heda');
    await expect(text).toContainText('Best-known painters: Rembrandt, Peter Paul Rubens, Johannes Vermeer, Caravaggio');
    const pop = group.getByRole('button', { name: 'Pop Art', exact: true });
    await pop.click();
    await expect(pop).toContainText('Best-known artists: Andy Warhol');
    // Creative names no painters.
    const creative = group.getByRole('button', { name: 'Creative', exact: true });
    await creative.click();
    await expect(creative).toContainText('different every time');
    await expect(creative).toContainText('comes up with an idea of its own');
    await expect(page.locator(`[id="${await creative.getAttribute('aria-describedby')}"]`)).not.toContainText('Best-known');
    for (const row of await group.getByRole('button').all()) {
      const box = (await row.boundingBox())!;
      // The laid-out height: a tapped row springs back from its press, and on a
      // slow machine the box on screen was still a fraction smaller.
      expect(await row.evaluate((n: HTMLElement) => n.offsetHeight)).toBeGreaterThanOrEqual(44);
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(360);
    }
    await group.getByRole('button', { name: 'Cubism', exact: true }).click();
    await expect(group.getByRole('button', { name: 'Cubism', exact: true })).toHaveAttribute('aria-pressed', 'true');
    // Polled: a tapped row springs back from its press (pressFeedback) a
    // little past its size, which overflows the panel for a few frames.
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await expect.poll(() => settings.getByRole('tabpanel').evaluate((n) => n.scrollWidth <= n.clientWidth)).toBe(true);
  });

  test('Random is the last row; saving it shows Shuffle again, which writes a new seed at once and reloads the list', async ({ page }) => {
    const { pictures, settings, group } = await openGeneral(page);
    const random = group.getByRole('button').last();
    await expect(random).toHaveAccessibleName('Random');
    await expect(random).toContainText('a different style for every recipe');
    await random.click();
    await expect(random).toContainText('Every recipe you have not chosen a style for shows a style picked at random, Creative included.');
    // Chosen, not saved: nothing to shuffle yet.
    await expect(settings.getByRole('button', { name: 'Shuffle again' })).toHaveCount(0);
    await settings.getByRole('button', { name: 'Save Settings' }).click();
    await expect(settings).toHaveCount(0);
    expect(pictures.settingsWrites).toEqual([{ user_id: MOCK_USER.id, temperature_unit: 'C', sketch_style: 'random', unit_system: null, sketch_seed: expect.any(Number) }]);
    const firstSeed = pictures.settingsWrites[0].sketch_seed as number;
    expect(Number.isInteger(firstSeed) && firstSeed > 0 && firstSeed < 2 ** 31).toBe(true);

    await openSettings(page);
    const again = page.getByRole('dialog', { name: 'Settings' });
    await expect(again.getByRole('group', { name: 'Style of your pictures' }).getByRole('button', { name: 'Random', exact: true }))
      .toHaveAttribute('aria-pressed', 'true');
    const listReads: string[] = [];
    page.on('request', (r) => {
      const url = new URL(r.url());
      if (r.method() === 'GET' && url.pathname.endsWith('/rest/v1/recipes') && url.searchParams.has('order')) listReads.push(r.url());
    });
    await again.getByRole('button', { name: 'Shuffle again' }).click();
    await expect.poll(() => pictures.settingsWrites.length).toBe(2);
    expect(pictures.settingsWrites[1]).toEqual({ sketch_seed: expect.any(Number) });
    expect(pictures.settingsWrites[1].sketch_seed).not.toBe(firstSeed);
    await expect.poll(() => listReads.length).toBeGreaterThan(0);
    // At once: Settings stays open, and nothing waits for Save.
    await expect(again).toBeVisible();
    await expect(again.getByRole('button', { name: 'Shuffle again' })).toBeEnabled();
    expect(pictures.requests).toEqual([]);
  });

  test('the lexicon shows names and epochs only, and a tapped row unfolds its text while the others fold', async ({ page }) => {
    const { group } = await openGeneral(page);
    const baroque = group.getByRole('button', { name: 'Baroque', exact: true });
    const cubism = group.getByRole('button', { name: 'Cubism', exact: true });
    const random = group.getByRole('button', { name: 'Random', exact: true });
    // Nothing chosen yet: every row folded, its name and epoch only.
    for (const row of await group.getByRole('button').all()) await expect(row).toHaveAttribute('aria-expanded', 'false');
    await expect(baroque).toContainText('around 1600–1750');
    await expect(group).not.toContainText('Best-known');
    await expect(baroque).not.toContainText('Willem Claesz. Heda');

    await baroque.click();
    await expect(baroque).toHaveAttribute('aria-expanded', 'true');
    await expect(baroque).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator(`[id="${await baroque.getAttribute('aria-describedby')}"]`)).toContainText('Willem Claesz. Heda');

    await cubism.click();
    await expect(cubism).toHaveAttribute('aria-expanded', 'true');
    await expect(cubism).toContainText('Juan Gris');
    await expect(baroque).toHaveAttribute('aria-expanded', 'false');
    await expect(baroque).not.toContainText('Willem Claesz. Heda');
    await expect(baroque).toContainText('around 1600–1750');

    // Random folds the same way.
    await expect(random).not.toContainText('Shuffle again deals them out anew.');
    await random.click();
    await expect(random).toContainText('Shuffle again deals them out anew.');
    await expect(cubism).toHaveAttribute('aria-expanded', 'false');
    await expect(group.locator('[aria-expanded="true"]')).toHaveCount(1);
  });

  test('the saved style opens unfolded', async ({ page }) => {
    const { group } = await openGeneral(page, { ownSketchStyle: 'pop' });
    await expect(group.getByRole('button', { name: 'Pop Art', exact: true })).toHaveAttribute('aria-expanded', 'true');
    await expect(group.getByRole('button', { name: 'Pop Art', exact: true })).toContainText('Best-known artists: Andy Warhol');
    await expect(group.locator('[aria-expanded="true"]')).toHaveCount(1);
  });

  test('the overview says "Random from Settings: <style>" for a recipe that follows Random', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openPizza(page, { pictures: WITH_CUBISM, ownSketchStyle: 'random', ownSeed: 7 });
    const sheet = await openOverview(page);
    const drawn = randomStyleFor('recipe-a', 7);
    const label = PICTURE_STYLES.find((s) => s.id === drawn)!.label;
    await expect(sheet.locator('[data-style-source]')).toHaveText(`Random from Settings: ${label}`);
    await expect(sheet.getByText('Your style from Settings', { exact: false })).toHaveCount(0);
    // The style drawn is the one marked as wanted.
    await expect(tile(page, label)).toHaveAttribute('aria-current', 'true');
  });

  test('under Random, Use as cover on the drawn style\'s picture pins that style for the recipe', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    // Seed 7 draws Impressionism for recipe-a; the recipe shows its photo, so the painting shown can be chosen.
    const { pictures } = await openPizza(page, {
      pictures: WITH_CUBISM, ownSketchStyle: 'random', ownSeed: 7,
      recipe: { image_url: 'https://pictures.test/photo-cover.svg', cover_shows_dish: true },
    });
    expect(randomStyleFor('recipe-a', 7)).toBe('impressionism');
    const sheet = await openOverview(page);
    await expect(sheet.locator('[data-style-source]')).toHaveText('Random from Settings: Impressionism');
    await expect(large(page).locator('img')).toHaveAttribute('src', 'https://pictures.test/p-impressionism.svg');
    // Said before the tap: the recipe then keeps this style whatever Random deals.
    await expect(thisPicture(page)).toContainText('This recipe then shows Impressionism instead of your style.');

    await thisPicture(page).getByRole('button', { name: 'Use as cover' }).click();
    await expect(thisPicture(page)).toContainText('This is the cover');
    expect(pictures.writes[0]).toEqual({
      table: 'recipe_picture_choices',
      row: { user_id: MOCK_USER.id, recipe_id: 'recipe-a', scene_id: 'scene-1', style: 'impressionism', painting_over_photo: true, photo_url: null },
    });
    await expect(sheet.locator('[data-style-source]')).toContainText('For this recipe only: Impressionism');
    await expect(sheet.getByRole('button', { name: 'Back to my style' })).toBeVisible();
  });

  test('with Random off, Use as cover on the painting shown in one\'s own style pins nothing', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const { pictures } = await openPizza(page, { recipe: { image_url: 'https://pictures.test/photo-cover.svg', cover_shows_dish: true } });
    await openOverview(page);
    await expect(thisPicture(page)).not.toContainText('instead of your style');
    await thisPicture(page).getByRole('button', { name: 'Use as cover' }).click();
    await expect(thisPicture(page)).toContainText('This is the cover');
    expect(pictures.writes.map((w) => w.row.style)).toEqual([undefined]);
    await expect(overview(page).locator('[data-style-source]')).toHaveText('Your style from Settings: Post-Impressionism');
  });

  test('a recipe with its own style keeps it under Random', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openPizza(page, { pictures: WITH_CUBISM, ownSketchStyle: 'random', ownSeed: 7, otherStyles: { 'recipe-a': 'baroque' } });
    const sheet = await openOverview(page);
    await expect(sheet.locator('[data-style-source]')).toContainText('For this recipe only: Baroque');
    await expect(sheet.getByText('Random from Settings', { exact: false })).toHaveCount(0);
  });

  test('the General tab fits a 360 px phone without sideways scroll', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    const { group, settings } = await openGeneral(page, { otherStyles: { 'recipe-a': 'baroque' } });
    await page.setViewportSize({ width: 360, height: 740 });
    await expect(group).toBeVisible();
    await expect(settings.getByText('1 recipe shows another style')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    for (const el of await settings.getByRole('tabpanel').locator('button').all()) {
      const box = await el.boundingBox();
      if (box) expect(box.x + box.width).toBeLessThanOrEqual(360);
    }
    const panel = settings.getByRole('tabpanel');
    expect(await panel.evaluate((n) => n.scrollWidth <= n.clientWidth)).toBe(true);
  });

  test.describe('in German', () => {
    test.use({ locale: 'de-DE' });
    test('speaks German', async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await installMockBackend(page, { pictures: { scenes: [SCENE], pictures: WITH_CUBISM, otherStyles: { 'recipe-a': 'cubism', 'recipe-c': 'pop' }, moreRecipes: [RECIPE_C], adminStyle: 'baroque' } });
      await page.goto('/');
      await page.getByRole('button', { name: /^Kontomenü/ }).click();
      await page.getByRole('button', { name: 'Einstellungen', exact: true }).click();
      const settings = page.getByRole('dialog', { name: 'Einstellungen' });
      await expect(settings.getByRole('group', { name: 'Stil deiner Bilder' })).toBeVisible();
      await expect(settings.getByText('2 Rezepte zeigen einen anderen Stil')).toBeVisible();
      await expect(settings.getByRole('button', { name: 'Überall meinen Stil' })).toBeVisible();
      await settings.getByRole('button', { name: 'Anzeigen', exact: true }).click();
      await expect(page.getByRole('button', { name: 'Anderer Stil', exact: true })).toBeVisible();
    });

    test('the painting says "Barock · nur für dieses Rezept", and Creative is Kreativ', async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await installMockBackend(page, { pictures: { scenes: [SCENE], pictures: PICTURES, otherStyles: { 'recipe-a': 'baroque' }, drawingOn: true } });
      await page.goto('/');
      await page.getByText('Classic Margherita Pizza').first().click();
      await expect(page.getByRole('dialog', { name: 'Classic Margherita Pizza', exact: true }).getByRole('button', { name: 'Barock · nur für dieses Rezept' })).toBeVisible();
      await page.keyboard.press('Escape');
      await page.getByRole('button', { name: /^Kontomenü/ }).click();
      await page.getByRole('button', { name: 'Einstellungen', exact: true }).click();
      await expect(page.getByRole('dialog', { name: 'Einstellungen' }).getByRole('button', { name: 'Kreativ', exact: true })).toBeVisible();
    });
  });
});
