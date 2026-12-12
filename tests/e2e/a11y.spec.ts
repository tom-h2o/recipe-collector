import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { installMockBackend } from './support/mockBackend';
import { openAccount, openAdmin, openSettings } from './support/nav';

/**
 * Accessibility audit. Fails on any serious or critical WCAG 2.1 A/AA violation.
 *
 * The authenticated screens are reached with a mocked Supabase session rather
 * than a real account (see support/mockBackend), so this needs no credentials
 * and no seeded test user.
 */

async function auditSerious(page: Page, context?: string) {
  // Views and dialogs fade in. Measuring colour contrast mid-animation reads the
  // blended value, not the real one, which produces false failures and flake —
  // so wait for every running animation to finish first.
  await page.evaluate(() =>
    Promise.all(
      document.getAnimations().map((a) => a.finished.catch(() => undefined)),
    ).then(() => undefined),
  );

  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();

  return violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => {
      const where = v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ');
      return `${v.id} (${v.impact}) x${v.nodes.length}${context ? ` [${context}]` : ''}: ${v.help} → ${where}`;
    });
}

for (const theme of ['light', 'dark'] as const) {
  test(`login screen (${theme})`, async ({ page }) => {
    await page.addInitScript((t) => window.localStorage.setItem('theme', t), theme);
    await page.goto('/');
    await page.waitForSelector('h1');
    expect(await auditSerious(page, theme)).toEqual([]);
  });

  test(`recipe vault (${theme})`, async ({ page }) => {
    await installMockBackend(page, { theme });
    await page.goto('/');
    await expect(page.locator('header')).toBeVisible();
    await expect(page.getByText('Classic Margherita Pizza')).toBeVisible();
    expect(await auditSerious(page, theme)).toEqual([]);
  });
}

test('recipe detail drawer', async ({ page }) => {
  await installMockBackend(page);
  await page.goto('/');
  await page.getByText('Classic Margherita Pizza').click();
  // the drawer renders the instructions, which the card does not
  // Scoped to the dialog: RecipePrintSheet renders the same recipe again,
  // hidden except in print media, so an unscoped text match finds two.
  await expect(page.getByRole('dialog').getByText('Prepare dough.', { exact: false })).toBeVisible();
  expect(await auditSerious(page, 'recipe detail')).toEqual([]);
});

test('add recipe dialog', async ({ page }) => {
  await installMockBackend(page);
  await page.goto('/');
  await page.getByRole('button', { name: /add recipe/i }).click();
  await expect(page.getByRole('heading', { name: 'Add a recipe' })).toBeVisible();
  expect(await auditSerious(page, 'add recipe')).toEqual([]);
});

test('add recipe dialog, the editor', async ({ page }) => {
  await installMockBackend(page);
  await page.goto('/');
  await page.getByRole('button', { name: /add recipe/i }).click();
  await page.getByRole('button', { name: /^Enter it manually/ }).click();
  await expect(page.getByLabel('Title')).toBeVisible();
  expect(await auditSerious(page, 'add recipe: editor')).toEqual([]);
});

test('add recipe dialog, pasting text', async ({ page }) => {
  await installMockBackend(page);
  await page.goto('/');
  await page.getByRole('button', { name: /add recipe/i }).click();
  await page.getByRole('button', { name: /^From text/ }).click();
  await expect(page.getByLabel('Recipe text')).toBeVisible();
  expect(await auditSerious(page, 'add recipe: text')).toEqual([]);
});

test('send recipe form, over the open recipe', async ({ page }) => {
  await installMockBackend(page);
  await page.goto('/');
  await page.getByText('Classic Margherita Pizza').click();
  await page.getByTitle('Send recipe to someone').click();
  await expect(page.getByRole('dialog', { name: 'Send recipe' })).toBeVisible();
  expect(await auditSerious(page, 'send recipe')).toEqual([]);
});

test('send recipe form with people to choose from, one chosen, light and dark', async ({ page }) => {
  for (const theme of ['light', 'dark'] as const) {
    await installMockBackend(page, { theme });
    const person = (id: string, email: string, name: string | null, at: string) => ({
      id, user_id: 'u', contact_email: email, created_at: at, name, nickname: null, confirmed: true, hidden: false, last_shared_at: at,
    });
    // Three people, so each avatar tone is drawn.
    const contacts = [
      person('c1', 'anna@example.com', 'Anna Müller', '2026-12-10'),
      person('c2', 'ben@example.com', null, '2026-12-09'),
      person('c3', 'cleo@example.org', 'Cleo', '2026-12-08'),
      person('c4', 'dora@example.net', 'Dora', '2026-12-07'),
    ];
    await page.route('**/rest/v1/contacts**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(contacts) }));
    await page.goto('/');
    await page.getByText('Classic Margherita Pizza').click();
    await page.getByTitle('Send recipe to someone').click();
    const form = page.getByRole('dialog', { name: 'Send recipe' });
    await form.getByRole('button', { name: 'Anna Müller, anna@example.com' }).click();
    await expect(form.getByRole('button', { name: 'Rename' })).toBeVisible();
    expect(await auditSerious(page, `send recipe, people, ${theme}`)).toEqual([]);
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  }
});

test('settings dialog', async ({ page }) => {
  await installMockBackend(page);
  await page.goto('/');
  await openSettings(page);
  await expect(page.getByRole('tab', { name: 'General', selected: true })).toBeVisible();
  expect(await auditSerious(page, 'settings')).toEqual([]);
  await page.getByRole('tab', { name: 'AI models' }).click();
  await expect(page.getByText('Model per task', { exact: true })).toBeVisible();
  expect(await auditSerious(page, 'settings: AI models')).toEqual([]);
});

// ── remaining views ──────────────────────────────────────────────────────────

const VIEWS = [
  { tab: 'Meal Planner', settles: 'Breakfast' },
  { tab: 'Shopping', settles: 'Meals for this list' },
  { tab: 'Inbox', settles: 'Your inbox is empty' },
  { tab: 'Admin', settles: 'Admin Dashboard' },
] as const;

for (const { tab, settles } of VIEWS) {
  test(`${tab.toLowerCase()} view`, async ({ page }) => {
    await installMockBackend(page);
    await page.goto('/');
    await expect(page.locator('header')).toBeVisible();

    if (tab === 'Admin') {
      // The dashboard is an entry of the account list, not a tab.
      await openAdmin(page);
    } else {
      // the nav is rendered twice (desktop + mobile); only one is visible
      await page.getByRole('button', { name: tab, exact: false }).filter({ visible: true }).first().click();
    }
    // wait for content unique to the view, not for the nav label itself
    await expect(page.getByText(settles).first()).toBeVisible();

    expect(await auditSerious(page, tab.toLowerCase())).toEqual([]);
  });
}

// The sheets: a list of choices or a short task, rising from the bottom on a
// phone. Audited at phone width in both themes, since that is where they are
// sheets and where their surface differs from the dialogs'.
const SHEETS = [
  { name: 'account sheet', dialog: 'You', open: (page: Page) => openAccount(page) },
  { name: 'filters sheet', dialog: 'Filters', open: (page: Page) => page.getByRole('button', { name: 'Filters', exact: true }).click() },
  {
    name: 'collections sheet',
    dialog: 'Collections',
    // Nested in the recipe, so the audit sees both.
    open: async (page: Page) => {
      await page.getByText('Classic Margherita Pizza').first().click();
      await page.getByRole('button', { name: 'Add to a collection' }).click();
    },
  },
  { name: 'suggest sheet', dialog: 'What can I cook?', open: (page: Page) => page.getByRole('button', { name: 'Suggest a recipe' }).click() },
] as const;

for (const sheet of SHEETS) {
  for (const theme of ['light', 'dark'] as const) {
    test(`${sheet.name} (${theme})`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await installMockBackend(page, { theme });
      await page.goto('/');
      await expect(page.getByText('Classic Margherita Pizza')).toBeVisible();
      await sheet.open(page);
      await expect(page.getByRole('dialog', { name: sheet.dialog })).toBeVisible();
      expect(await auditSerious(page, `${sheet.name}, ${theme}`)).toEqual([]);
    });
  }
}

test('cook mode', async ({ page }) => {
  await installMockBackend(page);
  await page.goto('/');
  await page.getByText('Classic Margherita Pizza').click();
  await page.getByRole('button', { name: 'Bake', exact: true }).click();
  // cook mode shows a step counter that nothing else on the page renders
  await expect(page.getByText(/^1\/\d+$/)).toBeVisible();
  expect(await auditSerious(page, 'cook mode')).toEqual([]);
});

// ── keyboard behaviour ───────────────────────────────────────────────────────
// axe cannot judge these from a static snapshot, and dialog-heavy UIs fail here.

test('dialogs take focus, trap it, and return it on Escape', async ({ page }) => {
  await installMockBackend(page);
  await page.goto('/');

  const trigger = page.getByRole('button', { name: /add recipe/i });
  await trigger.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();

  // focus must move into the dialog, not linger on the trigger behind it
  await expect
    .poll(() => dialog.evaluate((d) => d.contains(document.activeElement)))
    .toBe(true);

  // tabbing repeatedly must never escape the dialog
  for (let i = 0; i < 25; i++) {
    await page.keyboard.press('Tab');
    const inside = await dialog.evaluate((d) => d.contains(document.activeElement));
    expect(inside, `focus left the dialog after ${i + 1} tabs`).toBe(true);
  }

  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

  // and focus must come back to what opened it, not to the top of the page
  await expect.poll(() => trigger.evaluate((el) => el === document.activeElement)).toBe(true);
});

test('every interactive control on the vault is reachable by keyboard', async ({ page }) => {
  await installMockBackend(page);
  await page.goto('/');
  await expect(page.getByText('Classic Margherita Pizza')).toBeVisible();

  // nothing focusable should be removed from the tab order with a negative index
  const stranded = await page.evaluate(() =>
    [...document.querySelectorAll('button, a[href], input, select, textarea')]
      .filter((el) => {
        const e = el as HTMLElement;
        const visible = !!e.offsetParent && !e.hasAttribute('disabled');
        return visible && e.tabIndex < 0;
      })
      .map((el) => (el as HTMLElement).outerHTML.replace(/\s+/g, ' ').slice(0, 90)),
  );
  expect(stranded, 'these controls are visible but not keyboard reachable').toEqual([]);
});

test('meal planner can be filled in without a mouse', async ({ page }) => {
  // Slots were fillable only by dragging a recipe card, and the tap-to-add
  // button that would have offered an alternative was hidden above the mobile
  // breakpoint — leaving keyboard users with no way to plan a meal at all.
  await page.setViewportSize({ width: 1440, height: 900 });
  await installMockBackend(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Meal Planner', exact: false }).filter({ visible: true }).first().click();
  await expect(page.getByText('Breakfast').first()).toBeVisible();

  const addButtons = page.getByRole('button', { name: /^Add a recipe to / });
  expect(await addButtons.count()).toBeGreaterThan(0);

  await addButtons.first().focus();
  await page.keyboard.press('Enter');

  const picker = page.getByRole('dialog', { name: /^Add to / });
  await expect(picker).toBeVisible();
  await expect(picker.getByPlaceholder('Search recipes…')).toBeVisible();
  await expect(picker.getByText('Classic Margherita Pizza')).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(picker).toBeHidden();
});

// ── mobile ───────────────────────────────────────────────────────────────────
// Labels hidden below a breakpoint leave icon-only buttons with no accessible
// name, which a desktop-width audit cannot see. The Add Recipe button — the
// app's primary action — was announced as just "button" on a phone.

test.describe('at phone width', () => {
  test.use({ viewport: { width: 375, height: 812 } });

  const screens = [
    { name: 'vault', settle: 'Classic Margherita Pizza' },
    { name: 'planner', tab: 'Planner', settle: 'Breakfast' },
    { name: 'shopping', tab: 'Shopping', settle: 'Your shopping list is empty' },
    { name: 'inbox', tab: 'Inbox', settle: 'Your inbox is empty' },
  ] as const;

  for (const s of screens) {
    test(`${s.name} is clean and does not scroll sideways`, async ({ page }) => {
      await installMockBackend(page);
      await page.goto('/');
      await expect(page.locator('header')).toBeVisible();
      if ('tab' in s && s.tab) {
        await page.getByRole('button', { name: s.tab, exact: false }).filter({ visible: true }).first().click();
      }
      await expect(page.getByText(s.settle).first()).toBeVisible();

      const { scrollW, clientW } = await page.evaluate(() => ({
        scrollW: document.documentElement.scrollWidth,
        clientW: document.documentElement.clientWidth,
      }));
      expect(scrollW, 'the page scrolls horizontally on a phone').toBeLessThanOrEqual(clientW);

      expect(await auditSerious(page, `mobile ${s.name}`)).toEqual([]);
    });
  }
});
