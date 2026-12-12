import { test, expect, type Page } from '@playwright/test';
import { installMockBackend, MOCK_USER } from './support/mockBackend';

/**
 * Sending a whole collection (migration 0089), from the screen: the send
 * button in an open collection and the form it opens, and on the other side
 * the inbox card, accepting it and opening the collection it made.
 *
 * What is copied, and from whom, is decided by the server and tested there
 * (api/share.test.ts, api/_lib/collectionShare.test.ts, and
 * supabase/tests/collection_shares.test.sql for the table's rules). Here the
 * tables store rows, so the shelf after accepting is what a reload would show.
 */

interface Row { id: string; name: string; user_id: string; created_at: string }
interface Link { collection_id: string; recipe_id: string }

const COLLECTION_SHARE = {
  id: 'd0000000-0000-4000-8000-000000000009', recipe_id: null, collection_id: 'e0000000-0000-4000-8000-000000000009',
  recipe_title: 'Christmas baking', recipe_count: 12, recipe_description: null, recipe_image_url: null,
  // A picture from anywhere but our own bucket could be a tracking pixel.
  preview_images: ['https://tracker.example/pixel.gif'],
  sender_id: 'anna', sender_email: 'anna@example.com', recipient_email: MOCK_USER.email,
  status: 'pending', created_at: '2026-12-11T10:00:00Z',
};

async function open(page: Page, { width = 390, shares = [COLLECTION_SHARE] as unknown[] } = {}) {
  await page.setViewportSize({ width, height: 844 });
  await installMockBackend(page);
  const rows: Row[] = [
    { id: 'c1', name: 'Weeknight', user_id: MOCK_USER.id, created_at: '2026-01-01' },
    { id: 'c2', name: 'Empty one', user_id: MOCK_USER.id, created_at: '2026-01-02' },
  ];
  const links: Link[] = [{ collection_id: 'c1', recipe_id: 'recipe-a' }, { collection_id: 'c1', recipe_id: 'recipe-b' }];
  let inbox = [...shares];
  const sent: Record<string, unknown>[] = [];
  const trackerHits: string[] = [];

  await page.route('https://tracker.example/**', (route) => { trackerHits.push(route.request().url()); return route.fulfill({ status: 404, body: '' }); });
  await page.route('**/rest/v1/collections*', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rows) }));
  await page.route('**/rest/v1/recipe_collections*', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(links) }));
  await page.route('**/rest/v1/recipe_shares**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(inbox) }));
  await page.route('**/api/share', async (route) => {
    const body = route.request().postDataJSON() as { action: string; shareId?: string };
    sent.push(body);
    if (body.action === 'accept') {
      inbox = inbox.filter((s) => (s as { id: string }).id !== body.shareId);
      rows.push({ id: 'c3', name: 'Christmas baking (from Anna)', user_id: MOCK_USER.id, created_at: '2026-12-12' });
      links.push({ collection_id: 'c3', recipe_id: 'recipe-a' });
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, collectionId: 'c3', collectionName: 'Christmas baking (from Anna)', copied: 11, alreadyHad: 1, skipped: 0 }) });
    }
    if (body.action === 'reject') inbox = inbox.filter((s) => (s as { id: string }).id !== body.shareId);
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, count: 2 }) });
  });

  await page.goto('/');
  await expect(page.locator('.recipe-card').first()).toBeVisible();
  return { sent, trackerHits };
}

test('an open collection is sent from its head, with the same form as a recipe', async ({ page }) => {
  const { sent } = await open(page);
  await page.getByRole('button', { name: /^Weeknight/ }).click();
  await page.getByRole('button', { name: 'Send collection' }).click();

  const form = page.getByRole('dialog', { name: 'Send collection' });
  await expect(form).toContainText('Weeknight');
  await expect(form).toContainText('2 recipes');
  await expect(form).toContainText('Recipes from connected accounts stay behind.');
  await form.getByLabel('Recipient email').fill('ben@example.com');
  await form.getByRole('button', { name: 'Send' }).click();

  await expect(form).toBeHidden();
  await expect(page.getByText('"Weeknight" sent to ben@example.com!')).toBeVisible();
  expect(sent).toEqual([{ action: 'send-collection', collectionId: 'c1', recipientEmail: 'ben@example.com' }]);
  // Still in the collection afterwards.
  await expect(page.getByRole('heading', { name: 'Weeknight' })).toBeVisible();
});

test('an empty collection offers nothing to send, and the head fits a 320 px phone', async ({ page }) => {
  await open(page, { width: 320 });
  await page.getByRole('button', { name: /^Weeknight/ }).click();
  await expect(page.getByRole('button', { name: 'Send collection' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);

  await page.getByRole('button', { name: 'All recipes' }).click();
  await page.getByRole('button', { name: /^Empty one/ }).click();
  await expect(page.getByRole('heading', { name: 'Empty one' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send collection' })).toHaveCount(0);
});

test('a collection in the inbox shows what it is, and accepting it opens the new collection on request', async ({ page }) => {
  const { sent, trackerHits } = await open(page);
  await page.getByRole('button', { name: 'Inbox' }).first().click();

  const card = page.getByText('Christmas baking').locator('xpath=ancestor::div[contains(@class,"rounded-2xl")][1]');
  await expect(card).toContainText('Collection');
  await expect(card).toContainText('12 recipes');
  await expect(card).toContainText('anna@example.com');
  // Only our own photos load in the inbox: the cover is a folder here.
  await expect(card.locator('img')).toHaveCount(0);
  expect(trackerHits).toEqual([]);

  await card.getByRole('button', { name: 'Add to my collections' }).click();
  await expect(page.getByText('"Christmas baking (from Anna)" is now one of your collections.')).toBeVisible();
  await expect(page.getByText('11 new recipes · 1 you had already')).toBeVisible();
  expect(sent).toEqual([{ action: 'accept', shareId: COLLECTION_SHARE.id, language: 'en' }]);
  await expect(page.getByText('Your inbox is empty')).toBeVisible();

  await page.getByRole('button', { name: 'Show' }).click();
  await expect(page.getByRole('heading', { name: 'Christmas baking (from Anna)' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Recipes', exact: true }).first()).toHaveAttribute('aria-current', 'page');
});

test('declining a collection sends a reject and empties the inbox', async ({ page }) => {
  const { sent } = await open(page);
  await page.getByRole('button', { name: 'Inbox' }).first().click();
  await page.getByRole('button', { name: 'Decline' }).click();
  await expect(page.getByText('Your inbox is empty')).toBeVisible();
  expect(sent).toEqual([{ action: 'reject', shareId: COLLECTION_SHARE.id }]);
});
