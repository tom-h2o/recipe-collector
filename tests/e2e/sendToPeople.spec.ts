import { test, expect, type Page } from '@playwright/test';
import { installMockBackend, MOCK_USER } from './support/mockBackend';

/**
 * The send form opens on the people one has shared with (migration 0090).
 *
 * Until then it opened on an empty address field, and the addresses sent to
 * before appeared only once a letter was typed, mistyped ones included. Now
 * the people with whom a share was accepted are a row of avatars with their
 * names, the most recent first; a tap chooses one. Who counts as such is
 * decided by the server and the database (api/_lib/contacts.test.ts,
 * supabase/tests/contact_people.test.sql); here the contacts table stores
 * what the form writes to it.
 */

interface ContactRow {
  id: string; user_id: string; contact_email: string; created_at: string;
  name: string | null; nickname: string | null; confirmed: boolean; hidden: boolean; last_shared_at: string;
}

const row = (id: string, email: string, extra: Partial<ContactRow>): ContactRow => ({
  id, user_id: MOCK_USER.id, contact_email: email, created_at: '2026-01-01T00:00:00Z',
  name: null, nickname: null, confirmed: true, hidden: false, last_shared_at: '2026-01-01T00:00:00Z', ...extra,
});

const drawer = (page: Page) => page.locator('[data-slot="dialog-content"]').filter({ hasText: 'Prepare dough.' });

async function openSendForm(page: Page, { width = 390 } = {}) {
  await page.setViewportSize({ width, height: 844 });
  await installMockBackend(page);
  const contacts: ContactRow[] = [
    row('c1', 'anna@example.com', { name: 'Anna Müller', last_shared_at: '2026-12-10T00:00:00Z' }),
    row('c2', 'ben.brown@example.com', { last_shared_at: '2026-12-01T00:00:00Z' }),
    // Only sent to, never answered: a mistyped address must not become a suggestion.
    row('c3', 'typo@example.con', { confirmed: false, last_shared_at: '2026-12-11T00:00:00Z' }),
    row('c4', 'hidden@example.com', { name: 'Hidden Person', hidden: true }),
    row('c5', 'anna.k@example.org', { name: 'Anna Klein', last_shared_at: '2026-11-01T00:00:00Z' }),
  ];
  const patches: { id: string; body: Record<string, unknown> }[] = [];
  const shares: Record<string, unknown>[] = [];

  await page.route('**/rest/v1/contacts**', async (route) => {
    const req = route.request();
    if (req.method() === 'PATCH') {
      const id = new URL(req.url()).searchParams.get('id')?.replace('eq.', '') ?? '';
      const body = req.postDataJSON() as Record<string, unknown>;
      patches.push({ id, body });
      const target = contacts.find((c) => c.id === id);
      if (target) Object.assign(target, body);
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(target ? [{ id }] : []) });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(contacts) });
  });
  await page.route('**/api/share', async (route) => {
    shares.push(route.request().postDataJSON() as Record<string, unknown>);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
  });

  await page.goto('/');
  await page.getByText('Classic Margherita Pizza').click();
  await expect(drawer(page)).toBeVisible();
  const form = page.getByRole('dialog', { name: 'Send recipe' });
  // The form is loaded lazily, and on a cold CI dev server its first load
  // once took longer than an assertion waits; click again only if it is
  // not open yet.
  await expect(async () => {
    if (!(await form.isVisible())) await page.getByTitle('Send recipe to someone').click();
    await expect(form).toBeVisible({ timeout: 3000 });
  }).toPass({ timeout: 20000 });
  return { form, patches, shares };
}

const peopleIn = (page: Page) => page.getByTestId('send-people').getByRole('button');

test('opens on the people one has shared with, by name, the most recent first', async ({ page }) => {
  const { form } = await openSendForm(page);

  await expect(peopleIn(page)).toHaveCount(3);
  expect(await peopleIn(page).evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')))).toEqual([
    'Anna Müller, anna@example.com',
    'ben.brown@example.com',
    'Anna Klein, anna.k@example.org',
  ]);
  // Two Annas: each by her whole name. No name of their own: the start of the address.
  expect(await peopleIn(page).evaluateAll((els) => els.map((e) => (e as HTMLElement).innerText.replace(/\s+/g, ' ').trim()))).toEqual([
    'AM Anna Müller',
    'B ben.brown',
    'AK Anna Klein',
  ]);
  await expect(form).not.toContainText('typo@example.con');
  await expect(form).not.toContainText('Hidden Person');
  // Anyone else by address, below; not focused, or a phone's keyboard would cover the people.
  await expect(form.getByLabel('Or another email address')).toBeVisible();
  await expect(form.getByLabel('Or another email address')).not.toBeFocused();
  await expect(form.getByRole('button', { name: 'Send', exact: true })).toBeDisabled();
});

test('a tap chooses a person and the recipe goes to their address, with the recipe still open', async ({ page }) => {
  const { form, shares } = await openSendForm(page);

  await form.getByRole('button', { name: 'Anna Müller, anna@example.com' }).click();
  await expect(form.getByRole('button', { name: 'Anna Müller, anna@example.com' })).toHaveAttribute('aria-pressed', 'true');
  await expect(form.getByTestId('send-chosen-address')).toHaveText('To anna@example.com');
  await form.getByRole('button', { name: 'Send', exact: true }).click();

  await expect(page.getByText('Recipe sent to anna@example.com!')).toBeVisible();
  await expect(form).toBeHidden();
  await expect(drawer(page)).toBeVisible();
  expect(shares).toEqual([{ action: 'send', recipeId: 'recipe-a', recipientEmail: 'anna@example.com' }]);
});

test('typing an address means that address, not the person chosen', async ({ page }) => {
  const { form, shares } = await openSendForm(page);

  await form.getByRole('button', { name: 'Anna Müller, anna@example.com' }).click();
  await form.getByLabel('Or another email address').fill('cleo@example.com');
  await expect(form.getByRole('button', { name: 'Anna Müller, anna@example.com' })).toHaveAttribute('aria-pressed', 'false');
  await form.getByRole('button', { name: 'Send', exact: true }).click();

  await expect(page.getByText('Recipe sent to cleo@example.com!')).toBeVisible();
  expect(shares).toEqual([{ action: 'send', recipeId: 'recipe-a', recipientEmail: 'cleo@example.com' }]);
});

test('a person can be given a name of one\'s own, and Enter saves it without sending', async ({ page }) => {
  const { form, patches, shares } = await openSendForm(page);

  await form.getByRole('button', { name: 'ben.brown@example.com' }).click();
  await form.getByRole('button', { name: 'Rename' }).click();
  const field = form.getByLabel('Your name for ben.brown@example.com');
  await expect(field).toBeFocused();
  await field.fill('Benni');
  await field.press('Enter');

  await expect(form.getByRole('button', { name: 'Benni, ben.brown@example.com' })).toBeVisible();
  await expect(form.getByRole('button', { name: 'Benni, ben.brown@example.com' })).toContainText('B');
  // Shown at once; written right after.
  await expect.poll(() => patches).toEqual([{ id: 'c2', body: { nickname: 'Benni' } }]);
  expect(shares).toEqual([]);
  // Still chosen, and still in the form.
  await expect(form.getByTestId('send-chosen-address')).toHaveText('To ben.brown@example.com');
});

test('a person can be taken out of the suggestions, and put back with Undo', async ({ page }) => {
  const { form, patches } = await openSendForm(page);

  await form.getByRole('button', { name: 'Anna Klein, anna.k@example.org' }).click();
  await form.getByRole('button', { name: 'Stop suggesting' }).click();

  await expect(form.getByRole('button', { name: 'Anna Klein, anna.k@example.org' })).toHaveCount(0);
  await expect(peopleIn(page)).toHaveCount(2);
  // With one Anna left, she is "Anna" again.
  await expect(peopleIn(page).first()).toHaveText(/AM\s*Anna$/);
  await expect(page.getByText('Anna Klein is no longer suggested.')).toBeVisible();

  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(form.getByRole('button', { name: 'Anna Klein, anna.k@example.org' })).toBeVisible();
  await expect.poll(() => patches).toEqual([{ id: 'c5', body: { hidden: true } }, { id: 'c5', body: { hidden: false } }]);
});

test('on a 320 px phone the row of people scrolls inside the sheet, never the page', async ({ page }) => {
  const { form } = await openSendForm(page, { width: 320 });
  const box = await form.boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(320);
  for (const button of await peopleIn(page).all()) {
    const b = await button.boundingBox();
    expect(b!.height).toBeGreaterThanOrEqual(44);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
