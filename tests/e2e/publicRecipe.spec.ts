import { test, expect, type Page } from '@playwright/test';
import { installMockBackend } from './support/mockBackend';

/**
 * The page behind a public share link, on a phone. It is drawn from the same
 * parts as the recipe inside the app. It used to be a layout of its own, whose
 * title shared a row with Cook and Print: a long title pushed both off the
 * right edge of a phone, where the card clipped them.
 */
const RECIPE = {
  id: 'x',
  title: 'Geschmorte Rinderrouladen mit Rotkohl und Kartoffelklößen',
  description: 'Ein Sonntagsessen wie bei Oma, mit viel Soße.',
  ingredients: [
    { amount: '4 Scheiben (à 180 g)', name: 'Rinderrouladen', details: 'aus der Oberschale, dünn geschnitten' },
    { amount: '2 EL', name: 'mittelscharfer Senf', details: '' },
    { amount: '800 g', name: 'Rotkohl', details: 'fein gehobelt' },
  ],
  instructions: 'Rouladen ausbreiten und mit Senf bestreichen.\nBei 160°C zwei Stunden schmoren.\nMit Klößen servieren.',
  image_url: '', servings: 4, created_at: '2026-01-01T00:00:00Z', tags: ['German'], is_favourite: false,
  nutrition: { calories: 650, protein_g: 45, carbs_g: 40, fat_g: 30, fiber_g: 8 },
  rating: null, notes: null, prep_time_mins: 30, cook_time_mins: 120,
  source_url: 'https://www.chefkoch.de/rezepte/1', source_name: 'Chefkoch',
};

const TRANSLATIONS = ['en', 'fr', 'es'].map((code) => ({
  language_code: code, title: `Roulades (${code})`, description: null,
  instructions: 'One.\nTwo.\nThree.', ingredients: RECIPE.ingredients,
}));

async function openShared(page: Page, width: number) {
  await page.setViewportSize({ width, height: 844 });
  await installMockBackend(page, { signedIn: false });
  await page.route('**/rest/v1/rpc/get_shared_recipe', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([RECIPE]) }));
  await page.route('**/rest/v1/rpc/get_shared_recipe_translations', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(TRANSLATIONS) }));
  await page.route('**/rest/v1/rpc/get_shared_recipe_images', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  await page.goto('/r/some-token');
  await expect(page.getByRole('heading', { level: 1, name: RECIPE.title })).toBeVisible();
  await expect(page.getByRole('button', { name: /Français/ })).toBeVisible();
}

for (const width of [320, 390]) {
  test(`at ${width} px every control of a shared recipe is on screen, and nothing scrolls sideways`, async ({ page }) => {
    await openShared(page, width);

    const controls = [
      page.getByRole('button', { name: 'Cook', exact: true }),
      page.getByRole('button', { name: 'Print this recipe' }),
      page.getByRole('button', { name: /Show temperatures/ }),
      page.getByRole('button', { name: 'Fewer servings' }),
      page.getByRole('button', { name: 'More servings' }),
      page.getByRole('button', { name: 'Original' }),
      page.getByRole('button', { name: /Français/ }),
      page.getByRole('link', { name: 'See everything it does' }),
      page.getByRole('link', { name: 'Create a free account' }),
    ];
    for (const control of controls) {
      await control.scrollIntoViewIfNeeded();
      const box = (await control.boundingBox())!;
      expect(box.x, `${await control.textContent()} starts on screen`).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, `${await control.textContent()} ends on screen`).toBeLessThanOrEqual(width);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    // Nothing inside the recipe or the card about the app is cut off by its
    // own rounded card either: no element reaches past the card's edge.
    for (const card of [page.getByRole('article'), page.getByRole('complementary', { name: 'About this app' })]) {
      const overflow = await card.evaluate((el) => {
        const edge = el.getBoundingClientRect().right;
        return [...el.querySelectorAll('button, a, h1, h2, h3, p, td')]
          .filter((child) => child.getBoundingClientRect().right > edge + 0.5)
          .map((child) => (child.textContent ?? '').trim().slice(0, 40));
      });
      expect(overflow).toEqual([]);
    }
  });
}

test('a shared recipe is drawn like the recipe in the app, and still scales, converts and translates', async ({ page }) => {
  await openShared(page, 390);
  const recipe = page.getByRole('article');

  // The app's parts: amounts in a table, numbered steps, time and source.
  await expect(recipe.getByRole('cell', { name: '2 EL' })).toBeVisible();
  await expect(recipe.getByRole('listitem').filter({ hasText: 'Mit Klößen servieren.' })).toBeVisible();
  await expect(recipe).toContainText('Prep 30m');
  await expect(recipe.getByRole('link', { name: 'Chefkoch' })).toHaveAttribute('href', RECIPE.source_url);
  await expect(recipe).toContainText('650');

  await page.getByRole('button', { name: 'More servings' }).click();
  await page.getByRole('button', { name: 'More servings' }).click();
  await expect(recipe).toContainText('Serves 6');
  await expect(recipe.getByRole('cell', { name: '3 EL' })).toBeVisible();
  // Per serving, so not scaled.
  await expect(recipe).toContainText('650');

  await page.getByRole('button', { name: /Show temperatures in Fahrenheit/ }).click();
  await expect(recipe).toContainText('320°F');

  await page.getByRole('button', { name: /Français/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Roulades (fr)' })).toBeVisible();

  await page.getByRole('button', { name: 'Cook', exact: true }).click();
  await expect(page.getByText('One.').first()).toBeVisible();
});
