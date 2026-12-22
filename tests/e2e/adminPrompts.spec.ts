import { test, expect, type Page } from '@playwright/test';
import { installMockBackend } from './support/mockBackend';
import { openAdmin } from './support/nav';

/**
 * Admin → Prompts: every prompt the app sends, as GET /api/account?tab=prompts
 * lists it (api/_lib/promptCatalog.ts, where its contents are tested). Here:
 * the list reaches the screen with each task's model, a prompt opens to its
 * full text with the slots marked, it can be copied, and it fits a phone.
 */

const PROMPTS = [
  {
    id: 'page',
    endpoints: ['extract', 'extract-page', 'extract-link'],
    runs: [{ task: 'extract', model: 'claude-sonnet-5-6', reasoning: 'on' }],
    text: 'You are a culinary assistant that extracts recipes from raw extracted webpage text.\n\nBody Text:\n«the page\'s visible text, up to 20,000 characters»',
  },
  {
    id: 'tag',
    endpoints: ['tag', 'search-words'],
    runs: [{ task: 'tag', model: 'claude-haiku-5-5', reasoning: 'lowered' }],
    text: 'You are a recipe categorisation assistant.\n\nRecipe:\nTitle: «title»',
  },
  { id: 'repair', endpoints: [], runs: [], text: 'Repair the following invalid JSON and return only valid JSON.\n\nInvalid JSON:\n«the answer that was not valid JSON»' },
  {
    id: 'scene',
    endpoints: ['scene'],
    runs: [{ task: 'scene', model: 'claude-sonnet-5-6', reasoning: 'on' }],
    text: 'Write the scene of a picture of a dish.\n\nDish: «title»\nDirection: «a viewpoint; a moment; a place, picked by the recipe\'s id»',
  },
  {
    id: 'picture-pop-screen-print',
    endpoints: ['sketch', 'sketch-batch'],
    runs: [],
    text: 'A screen print in flat, bright colours.\n\nThe scene: «the scene, written for each picture»\n\nThe dish: «how the dish looks»',
  },
];

async function openPrompts(page: Page, viewport = { width: 1280, height: 900 }) {
  await page.setViewportSize(viewport);
  await installMockBackend(page);
  await page.route((url) => url.pathname === '/api/account' && url.searchParams.get('tab') === 'prompts', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ prompts: PROMPTS }) }));
  await page.goto('/');
  await expect(page.getByText('Classic Margherita Pizza')).toBeVisible();
  await openAdmin(page);
  await page.getByRole('tab', { name: 'Prompts' }).click();
  return page.getByRole('tabpanel');
}

test('lists every prompt with its task and model, and opens one to its full text', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const panel = await openPrompts(page);

  const web = panel.getByRole('region', { name: 'Recipe from a web page' });
  await expect(web).toContainText('Recipe extraction · Claude Sonnet');
  const tags = panel.getByRole('region', { name: 'Tags and search words' });
  await expect(tags).toContainText('Tagging · Claude Haiku');
  await expect(tags).toContainText('reasoning lowered');
  await expect(panel.getByRole('region', { name: 'JSON repair' })).toContainText('Model of the call it repairs');

  // Closed until asked for: the texts are long.
  await expect(web.getByText(/^You are a culinary assistant/)).toHaveCount(0);
  const toggle = web.getByRole('button', { name: /Recipe from a web page/ });
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(web.locator('pre')).toContainText('You are a culinary assistant that extracts recipes');
  await expect(web.locator('mark')).toHaveText(['«the page\'s visible text, up to 20,000 characters»']);
  await expect(web).toContainText('extract, extract-page, extract-link');

  await web.getByRole('button', { name: 'Copy' }).click();
  await expect(web.getByRole('button', { name: 'Copied' })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(PROMPTS[0].text);
});

test('lists the scene prompt and a picture prompt per style and variant, named by epoch', async ({ page }) => {
  const panel = await openPrompts(page);
  await expect(panel.getByRole('region', { name: 'Scene of a picture' })).toContainText('Picture scenes · Claude Sonnet');
  const pop = panel.getByRole('region', { name: 'Picture: Pop Art · Screen print' });
  // Sent to the image model the admin chose in System, not to a task's model.
  await expect(pop).toContainText('Image model');
  await pop.getByRole('button', { name: /Picture: Pop Art · Screen print/ }).click();
  await expect(pop.locator('mark')).toHaveText(['«the scene, written for each picture»', '«how the dish looks»']);
  await expect(pop).toContainText('sketch, sketch-batch');
});

test('fits a phone, opened prompt included', async ({ page }) => {
  const panel = await openPrompts(page, { width: 360, height: 780 });
  const web = panel.getByRole('region', { name: 'Recipe from a web page' });
  await web.getByRole('button', { name: /Recipe from a web page/ }).click();
  await expect(web.locator('pre')).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test('says so when the list cannot be loaded, and tries again', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await installMockBackend(page);
  let calls = 0;
  await page.route((url) => url.pathname === '/api/account' && url.searchParams.get('tab') === 'prompts', (route) => {
    calls += 1;
    return calls <= 2
      ? route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"Request failed."}' })
      : route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ prompts: PROMPTS }) });
  });
  await page.goto('/');
  await expect(page.getByText('Classic Margherita Pizza')).toBeVisible();
  await openAdmin(page);
  await page.getByRole('tab', { name: 'Prompts' }).click();
  const panel = page.getByRole('tabpanel');
  await expect(panel.getByRole('alert')).toContainText('The prompts could not be loaded.');
  await panel.getByRole('button', { name: 'Retry' }).click();
  await expect(panel.getByRole('region', { name: 'Recipe from a web page' })).toBeVisible();
});
