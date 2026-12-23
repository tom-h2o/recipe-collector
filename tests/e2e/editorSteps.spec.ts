import { test, expect, type Locator, type Page, type Request } from '@playwright/test';
import { MOCK_RECIPES, installMockBackend } from './support/mockBackend';

/**
 * The recipe editor on a phone: a field per step, sections to jump between,
 * and cards dragged by their grip. The steps used to be one block of text in
 * one long form, so changing a word in step 5 meant finding it first.
 */
test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 600 } });

const STEPS = Array.from({ length: 12 }, (_, i) => `This is what happens in number ${i + 1}.`);

/** The pizza with twelve steps, its editor open, and what is saved. */
async function openEditor(page: Page) {
  await installMockBackend(page);
  const writes: Request[] = [];
  let row = { ...MOCK_RECIPES[0], instructions: STEPS.join('\n') };
  await page.route('**/rest/v1/recipes?**', async (route) => {
    if (route.request().method() === 'PATCH') {
      writes.push(route.request());
      row = { ...row, ...route.request().postDataJSON() };
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([row]) });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([row]) });
  });
  await page.goto('/');
  await page.getByText('Classic Margherita Pizza').first().click();
  await page.getByTitle('More options').click();
  await page.getByRole('button', { name: 'Edit recipe' }).click();
  const editor = page.getByRole('dialog', { name: 'Edit recipe' });
  await expect(editor).toBeVisible();
  const saved = async () => {
    await editor.getByRole('button', { name: 'Update Recipe' }).click();
    await expect(editor).toHaveCount(0);
    expect(writes).toHaveLength(1);
    return writes[0].postDataJSON() as { instructions: string; ingredients: { name: string }[] };
  };
  return { editor, saved };
}

const step = (editor: Locator, n: number) => editor.getByLabel(`Step ${n}`, { exact: true });
const card = (editor: Locator, n: number) => editor.locator('ol > li').nth(n - 1);

/** Waits until the form has stopped scrolling. */
const settled = (editor: Locator) => editor.locator('form > div').first().evaluate((el) => new Promise<number>((resolve) => {
  let last = -1;
  const look = () => { if (el.scrollTop === last) resolve(last); else { last = el.scrollTop; setTimeout(look, 120); } };
  look();
}));

async function jumpToSteps(editor: Locator) {
  await editor.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Instructions' }).tap();
  await settled(editor);
}

/** A finger down on the grip, moved to `toY` in small steps, held there, and lifted. */
async function dragTo(page: Page, grip: Locator, toY: number, hold = 0) {
  const box = (await grip.boundingBox())!;
  const x = box.x + box.width / 2;
  const from = box.y + box.height / 2;
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: from }] });
  for (let i = 1; i <= 15; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: from + ((toY - from) * i) / 15 }] });
    await page.waitForTimeout(16);
  }
  await page.waitForTimeout(hold);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}

test('the bar jumps to the steps, below itself, and one step is changed alone', async ({ page }) => {
  const { editor, saved } = await openEditor(page);
  await jumpToSteps(editor);

  const bar = editor.getByRole('navigation', { name: 'Sections' });
  await expect(bar.getByRole('button', { name: 'Instructions' })).toHaveAttribute('aria-current', 'true');
  await expect(step(editor, 1)).toBeInViewport();
  const barBox = (await bar.boundingBox())!;
  // At the very top of the form: no text shows above it.
  expect(barBox.y - (await editor.locator('form > div').first().boundingBox())!.y).toBeLessThanOrEqual(1);
  const heading = (await editor.getByRole('heading', { name: 'Instructions' }).boundingBox())!;
  expect(heading.y).toBeGreaterThanOrEqual(barBox.y + barBox.height);

  await step(editor, 5).fill('Bake it longer.');
  expect((await saved()).instructions).toBe(STEPS.with(4, 'Bake it longer.').join('\n'));
});

const LONG = 'Knead the flour, the milk and a pinch of salt into a smooth dough, cover it and let it rise in a warm place for an hour.';
for (const grows of [true, false]) {
  test(`a step's whole text is on screen${grows ? '' : ', in a browser that does not grow fields by itself'}`, async ({ page }) => {
    if (!grows) {
      await page.addInitScript(() => {
        CSS.supports = () => false;
        document.addEventListener('DOMContentLoaded', () => {
          document.head.insertAdjacentHTML('beforeend', '<style>textarea { field-sizing: fixed !important }</style>');
        });
      });
    }
    const { editor } = await openEditor(page);
    await step(editor, 2).fill(LONG);
    for (const n of [1, 2]) expect(await step(editor, n).evaluate((el) => el.scrollHeight - el.clientHeight), `step ${n}`).toBeLessThanOrEqual(0);
    expect((await step(editor, 2).boundingBox())!.height).toBeGreaterThan(80);
  });
}

test('scrolling by hand marks the section in view', async ({ page }) => {
  const { editor } = await openEditor(page);
  const bar = editor.getByRole('navigation', { name: 'Sections' });
  await expect(bar.getByRole('button', { name: 'Basics' })).toHaveAttribute('aria-current', 'true');
  await editor.getByLabel('Amount for ingredient 1').evaluate((el) => el.scrollIntoView({ block: 'start' }));
  await expect(bar.getByRole('button', { name: 'Ingredients' })).toHaveAttribute('aria-current', 'true');

  // Also after a chip was tapped, when the keyboard scrolls and no finger does.
  await jumpToSteps(editor);
  await page.keyboard.press('Shift+Tab');
  await editor.getByLabel('Title').focus();
  await expect(bar.getByRole('button', { name: 'Basics' })).toHaveAttribute('aria-current', 'true');
});

test('a step is added exactly where it belongs', async ({ page }) => {
  const { editor, saved } = await openEditor(page);
  await jumpToSteps(editor);
  await editor.getByRole('button', { name: 'Add a step here' }).first().tap();
  await expect(step(editor, 2)).toBeFocused();
  await page.keyboard.type('Rest the dough.');
  expect((await saved()).instructions).toBe([STEPS[0], 'Rest the dough.', ...STEPS.slice(1)].join('\n'));
});

test('a step is dragged by its grip; the page and the recipe behind it stay put', async ({ page }) => {
  const { editor, saved } = await openEditor(page);
  await jumpToSteps(editor);
  const before = await settled(editor);
  const target = (await card(editor, 2).boundingBox())!;
  await dragTo(page, card(editor, 1).getByRole('button', { name: 'Drag to move' }), target.y + 22);

  await expect(step(editor, 2)).toHaveValue(STEPS[0]);
  await expect(step(editor, 1)).toHaveValue(STEPS[1]);
  expect(await settled(editor)).toBe(before);
  expect((await saved()).instructions).toBe([STEPS[1], STEPS[0], ...STEPS.slice(2)].join('\n'));
  await expect(page.locator('[data-slot="dialog-content"]').filter({ hasText: 'The AI knows this recipe.' })).toBeVisible();
});

test('a long step goes past a short one as soon as it covers it, and the numbers follow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { editor } = await openEditor(page);
  await step(editor, 1).fill(`${LONG} ${LONG}`);
  await jumpToSteps(editor);
  const next = (await card(editor, 2).boundingBox())!;
  const grip = card(editor, 1).getByRole('button', { name: 'Drag to move' });
  const box = (await grip.boundingBox())!;
  const x = box.x + 22;
  const y = box.y + 22;
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let i = 1; i <= 10; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + (next.height * 0.8 * i) / 10 }] });
  // Shown while the finger is still down.
  await expect(card(editor, 1).getByText('Step 2', { exact: true })).toBeVisible();
  await expect(card(editor, 2).getByText('Step 1', { exact: true })).toBeVisible();
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(step(editor, 1)).toHaveValue(STEPS[1]);
});

test('held at the edge, the form scrolls and the step goes further than the screen', async ({ page }) => {
  const { editor, saved } = await openEditor(page);
  await jumpToSteps(editor);
  const form = editor.locator('form > div').first();
  const area = (await form.boundingBox())!;
  const end = await form.evaluate((el) => el.scrollHeight - el.clientHeight);
  // The furthest the form scrolls while the card is held: never past its end.
  await form.evaluate((el) => el.addEventListener('scroll', () => { el.dataset.furthest = String(Math.max(Number(el.dataset.furthest ?? 0), el.scrollTop)); }));
  await dragTo(page, card(editor, 1).getByRole('button', { name: 'Drag to move' }), area.y + area.height - 4, 4500);
  expect(Number(await form.getAttribute('data-furthest'))).toBeLessThanOrEqual(end + 1);
  const order = (await saved()).instructions.split('\n');
  expect(order.indexOf(STEPS[0])).toBeGreaterThan(6);
  expect([...order].sort()).toEqual([...STEPS].sort());
});

test('an ingredient is dragged with all that belongs to it', async ({ page }) => {
  const { editor, saved } = await openEditor(page);
  await editor.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Ingredients' }).tap();
  await settled(editor);
  const names = (MOCK_RECIPES[0].ingredients as { name: string }[]).map((i) => i.name);
  const rows = editor.locator('ul > li[data-sortable]');
  const target = (await rows.nth(1).boundingBox())!;
  await dragTo(page, rows.nth(0).getByRole('button', { name: 'Drag to move' }), target.y + 22);
  expect((await saved()).ingredients.map((i) => i.name)).toEqual([names[1], names[0], ...names.slice(2)]);
});

test('Escape closes a step\'s menu, not the editor with what was typed', async ({ page }) => {
  const { editor } = await openEditor(page);
  await step(editor, 1).fill('Changed.');
  await editor.getByRole('button', { name: 'Options for step 1', exact: true }).click();
  await expect(page.getByRole('menu')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(step(editor, 1)).toHaveValue('Changed.');
});

test('a step is moved with the keyboard alone, through its menu', async ({ page }) => {
  const { editor } = await openEditor(page);
  await step(editor, 1).focus();
  await page.keyboard.press('Shift+Tab');
  const options = editor.getByRole('button', { name: 'Options for step 1', exact: true });
  await expect(options).toBeFocused();
  await page.keyboard.press('Enter');
  // Move up is not possible for the first step, so the first choice is Move down.
  await expect(page.getByRole('menuitem', { name: 'Move down' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('menuitem', { name: 'Delete' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(options).toBeFocused();
  // Moved twice, it goes two places down: the focus goes with the step.
  for (const n of [2, 3]) {
    await page.keyboard.press('Enter');
    await page.getByRole('menuitem', { name: 'Move down' }).focus();
    await page.keyboard.press('Enter');
    await expect(step(editor, n)).toHaveValue(STEPS[0]);
    await expect(editor.getByRole('button', { name: `Options for step ${n}`, exact: true })).toBeFocused();
  }
});

test('grip, menu and add are big enough to hit, at 320 px too, and nothing sticks out', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 600 });
  const { editor } = await openEditor(page);
  // Opening, it grows to its size: measured once it has.
  await editor.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)));
  for (const name of ['Drag to move', 'Options for step 1', 'Options for ingredient 1', 'Add a step here', 'Add ingredient']) {
    const box = (await editor.getByRole('button', { name, exact: true }).first().boundingBox())!;
    expect(Math.min(box.width, box.height), name).toBeGreaterThanOrEqual(44);
  }
  const area = editor.locator('form > div').first();
  expect(await area.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
});

test('a recipe written by hand needs at least one step, and says so', async ({ page }) => {
  await installMockBackend(page);
  const posts: Request[] = [];
  page.on('request', (r) => { if (r.method() === 'POST' && r.url().includes('/rest/v1/recipes')) posts.push(r); });
  await page.goto('/');
  await page.getByRole('button', { name: /add recipe/i }).click();
  await page.getByRole('button', { name: /^Enter it manually/ }).click();
  await page.getByLabel('Title').fill('Plum cake');
  await page.getByRole('button', { name: 'Save Recipe' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Add at least one step.' })).toBeInViewport();
  expect(posts).toHaveLength(0);
  await page.getByLabel('Step 1', { exact: true }).fill('Bake.');
  await expect(page.getByText('Add at least one step.')).toHaveCount(0);
});

test('an address the browser refuses is shown, not hidden under More', async ({ page }) => {
  const { editor } = await openEditor(page);
  await expect(editor.locator('#source-url')).toBeHidden();
  await editor.getByText('Language and source').click();
  await editor.locator('#source-url').fill('not an address');
  await editor.getByText('Language and source').click();
  await expect(editor.locator('#source-url')).toBeHidden();
  await editor.getByRole('button', { name: 'Update Recipe' }).click();
  await expect(editor.locator('#source-url')).toBeVisible();
});
