import { test, expect } from '@playwright/test';
import { installMockBackend, MOCK_RECIPES } from './support/mockBackend';

/**
 * On a phone the recipes are one column, and scrolling down it should be
 * obvious where one recipe ends and the next begins. Cards used to have no
 * edge and no shadow until hovered — which a phone never is — so the pale card
 * footer met the pale page and the next photo began 16px further down.
 */

const PHONE = { width: 390, height: 844 };

for (const theme of ['light', 'dark'] as const) {
  test(`recipe cards stand apart from each other on a phone (${theme})`, async ({ page }) => {
    await page.setViewportSize(PHONE);
    await installMockBackend(page, { theme });
    await page.goto('/');
    await expect(page.getByText('Avocado Toast')).toBeVisible();

    // By their class: the bottom bar's tabs are "surface" pressables too.
    const cards = page.locator('.recipe-card[data-pressable="surface"]');
    await expect(cards).toHaveCount(2);
    const [first, second] = [(await cards.nth(0).boundingBox())!, (await cards.nth(1).boundingBox())!];
    // One column, with room between.
    expect(Math.abs(first.x - second.x)).toBeLessThan(1);
    expect(second.y - (first.y + first.height)).toBeGreaterThanOrEqual(24);

    // Each card has its own edge at rest: a 1px ring, and a shadow under it.
    const shadow = await cards.first().evaluate((el) => getComputedStyle(el).boxShadow);
    expect(shadow).toMatch(/0px 0px 0px 1px/);
    expect(shadow.split(/,(?![^(]*\))/).length).toBeGreaterThanOrEqual(3);
  });
}

test.describe('the line at the foot of a card, on a German phone', () => {
  test.use({ locale: 'de-DE' });
  for (const width of [360, 393]) {
    test(`says each thing in full and on one line (${width} px)`, async ({ page }) => {
      await page.setViewportSize({ width, height: 852 });
      await installMockBackend(page);
      const day = new Date(Date.now() - 21 * 86_400_000).toISOString().slice(0, 10);
      await page.route((url) => url.pathname.endsWith('/rest/v1/recipes'), async (route) => {
        if (route.request().method() !== 'GET') return route.fallback();
        const body = MOCK_RECIPES.map((r) => ({
          ...r, servings: 4, original_servings: 4, prep_time_mins: 10, cook_time_mins: 15,
          source_name: 'Running on Real Food', last_cooked: day, cooked_count: 1, created_at: '2026-08-30T10:00:00Z',
        }));
        await route.fulfill({ json: body, headers: { 'content-range': `0-${body.length - 1}/${body.length}`, 'access-control-expose-headers': 'content-range', 'access-control-allow-origin': '*' } });
      });
      await page.goto('/');
      const foot = page.locator('.recipe-card').first().locator('[data-card-foot]');
      await expect(foot).toContainText('30.8.2026');
      // Every piece of text: one line high, and nothing of it cut off.
      const pieces = await foot.locator('[data-foot-item]').evaluateAll((els) => els.map((el) => {
        const inner = [el, ...el.querySelectorAll('*')] as HTMLElement[];
        return { text: el.textContent, height: el.getBoundingClientRect().height, cut: inner.some((n) => n.scrollWidth > n.clientWidth + 1 && getComputedStyle(n).overflow !== 'visible') };
      }));
      expect(pieces).toHaveLength(5);
      for (const piece of pieces) {
        expect(piece.height, piece.text ?? '').toBeLessThanOrEqual(20);
        expect(piece.cut, piece.text ?? '').toBe(false);
      }
      const box = (await foot.boundingBox())!;
      for (const item of await foot.locator('[data-foot-item]').all()) {
        const b = (await item.boundingBox())!;
        expect(b.x + b.width).toBeLessThanOrEqual(box.x + box.width);
      }
    });
  }
});
