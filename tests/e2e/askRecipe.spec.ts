import { test, expect, type Page, type Route } from '@playwright/test';
import { installMockBackend, MOCK_RECIPES } from './support/mockBackend';

/**
 * "Ask about this recipe": a question to the AI from the open recipe, with
 * follow-ups, nothing stored. The request is a branch of /api/scale
 * (`action: 'ask'`); the server reads the recipe itself, so what the browser
 * sends is the question, the servings on screen, the language and the
 * conversation so far.
 */

const drawer = (page: Page) =>
  page.locator('[data-slot="dialog-content"]').filter({ hasText: 'Prepare dough.' });
const sheet = (page: Page) => page.getByRole('dialog', { name: 'Ask about this recipe' });

interface AskBody {
  action: string;
  recipeId: string;
  question: string;
  servings?: number;
  language: string;
  history: { question: string; answer: string }[];
}

/** Answers each question with a numbered reply and keeps what was sent. */
async function answerQuestions(page: Page, reply?: (body: AskBody, route: Route) => Promise<void>) {
  const sent: AskBody[] = [];
  await page.route('**/api/scale', async (route) => {
    const body = route.request().postDataJSON() as AskBody;
    sent.push(body);
    if (reply) return reply(body, route);
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ answer: `Answer ${sent.length}: yes, that works.\n- Use 200 g.` }),
    });
  });
  return sent;
}

async function openRecipe(page: Page) {
  await page.goto('/');
  await page.getByText('Classic Margherita Pizza').click();
  await expect(drawer(page)).toBeVisible();
}

test.describe('asking about a recipe', () => {
  test('opens from under the ingredients, on top of the recipe, ready to type in', async ({ page }) => {
    await installMockBackend(page);
    await openRecipe(page);

    await page.getByRole('button', { name: /Ask about this recipe/ }).click();
    await expect(sheet(page)).toBeVisible();
    await expect(page.getByLabel('Your question')).toBeFocused();
    await expect(drawer(page)).toBeVisible();
  });

  test('sends the question with the servings on screen and shows the answer, then a follow-up carries the conversation', async ({ page }) => {
    await installMockBackend(page);
    const sent = await answerQuestions(page);
    await openRecipe(page);
    await page.getByLabel('Increase servings').click();

    await page.getByRole('button', { name: /Ask about this recipe/ }).click();
    await page.getByLabel('Your question').fill('Can I use frozen mozzarella?');
    await page.getByRole('button', { name: 'Send question' }).click();

    await expect(sheet(page).getByTestId('ask-answer')).toContainText('Answer 1: yes, that works.');
    // A line starting "- " is a list item, not a hyphen.
    await expect(sheet(page).getByTestId('ask-answer').getByRole('listitem')).toHaveText('Use 200 g.');
    expect(sent[0]).toMatchObject({
      action: 'ask',
      question: 'Can I use frozen mozzarella?',
      servings: 3,
      language: 'en',
      history: [],
    });
    expect(sent[0].recipeId).toBeTruthy();
    // The field is cleared and now asks for a follow-up.
    await expect(page.getByLabel('Your follow-up question')).toHaveValue('');

    await page.getByLabel('Your follow-up question').fill('How long to thaw it?');
    await page.keyboard.press('Enter');
    await expect(sheet(page).getByTestId('ask-answer')).toHaveCount(2);
    expect(sent[1].history).toEqual([
      { question: 'Can I use frozen mozzarella?', answer: 'Answer 1: yes, that works.\n- Use 200 g.' },
    ]);

    // Starting over forgets the conversation.
    await page.getByRole('button', { name: 'New conversation' }).click();
    await expect(sheet(page).getByTestId('ask-answer')).toHaveCount(0);
    await expect(page.getByLabel('Your question')).toBeFocused();
  });

  test('a starter fills the field rather than sending', async ({ page }) => {
    await installMockBackend(page);
    const sent = await answerQuestions(page);
    await openRecipe(page);
    await page.getByRole('button', { name: /Ask about this recipe/ }).click();

    await sheet(page).getByRole('button', { name: 'I only have …' }).click();
    const field = page.getByLabel('Your question');
    await expect(field).toHaveValue('I only have: ');
    await expect(field).toBeFocused();
    // The cursor after it, where the ingredient goes.
    await page.keyboard.type('frozen spinach');
    await expect(field).toHaveValue('I only have: frozen spinach');
    expect(sent).toHaveLength(0);
  });

  test('a vegetarian recipe without its own questions is not offered "Vegetarian"', async ({ page }) => {
    // The pizza is tagged Vegetarian; it used to be offered "How do I make this vegetarian?".
    await installMockBackend(page);
    await openRecipe(page);
    await page.getByRole('button', { name: /Ask about this recipe/ }).click();
    const ideas = sheet(page).getByRole('group', { name: 'Ideas' });
    await expect(ideas.getByRole('button')).toHaveText(["I'm missing …", 'I only have …', 'Can I prepare this ahead?']);
    // And the line under the entry is general, not about frozen food.
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: /Ask about this recipe/ })).toContainText('The AI knows this recipe.');
  });

  test('a recipe with its own questions: the templates, then its questions, the whole question in a field that shows it', async ({ page }) => {
    await installMockBackend(page);
    await withOwnQuestions(page);
    const sent = await answerQuestions(page);
    await openRecipe(page);
    // The line under the entry is the recipe's first question.
    const entry = page.getByRole('button', { name: /Ask about this recipe/ });
    await expect(entry).toContainText('Can I bake this on a tray instead of a pizza stone?');
    await entry.click();

    const chips = sheet(page).getByRole('group', { name: 'Ideas' }).getByRole('button');
    await expect(chips).toHaveText(["I'm missing …", 'I only have …', 'No pizza stone?', 'Dough overnight?']);
    await chips.nth(2).click();
    const field = page.getByLabel('Your question');
    await expect(field).toHaveValue('Can I bake this on a tray instead of a pizza stone?');
    // All of it in view, without scrolling the field.
    const size = await field.evaluate((el) => ({ height: el.clientHeight, scroll: el.scrollHeight }));
    expect(size.scroll).toBeLessThanOrEqual(size.height + 1);
    expect(sent).toHaveLength(0);
  });

  test('a long question in the field is shown whole: the field grows', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await installMockBackend(page);
    await openRecipe(page);
    await page.getByRole('button', { name: /Ask about this recipe/ }).click();
    const field = page.getByLabel('Your question');
    const oneLine = (await field.boundingBox())!.height;
    await field.fill('Can I make the dough the day before and keep it in the fridge overnight, or does it rise too much?');
    const grown = await field.evaluate((el) => ({ height: el.clientHeight, scroll: el.scrollHeight }));
    expect(grown.height).toBeGreaterThan(oneLine + 10);
    expect(grown.scroll).toBeLessThanOrEqual(grown.height + 1);
  });
});

const OWN_QUESTIONS = [
  {
    en: { label: 'No pizza stone?', question: 'Can I bake this on a tray instead of a pizza stone?' },
    de: { label: 'Kein Pizzastein?', question: 'Kann ich das auf einem Blech statt auf einem Pizzastein backen?' },
  },
  {
    en: { label: 'Dough overnight?', question: 'Can the dough rest in the fridge overnight?' },
    de: { label: 'Teig über Nacht?', question: 'Kann der Teig über Nacht im Kühlschrank gehen?' },
  },
  // Not shown: the shape is the column's, and a broken item is left out.
  { en: { label: '' } },
];

/** The pizza as stored after tagging since migration 0083: with questions of its own. */
async function withOwnQuestions(page: Page) {
  // Registered after the mock backend's, so it is asked first.
  await page.route('**/rest/v1/recipes*', async (route) => {
    const rows = MOCK_RECIPES.map((r, i) => (i === 0 ? { ...r, ask_questions: OWN_QUESTIONS } : r));
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rows) });
  });
}

test.describe('asking about a recipe, continued', () => {
  test('Escape closes the sheet only, and the conversation is still there when it opens again', async ({ page }) => {
    await installMockBackend(page);
    await answerQuestions(page);
    await openRecipe(page);
    await page.getByRole('button', { name: /Ask about this recipe/ }).click();
    await page.getByLabel('Your question').fill('Without basil?');
    await page.keyboard.press('Enter');
    await expect(sheet(page).getByTestId('ask-answer')).toHaveCount(1);

    await page.keyboard.press('Escape');
    await expect(sheet(page)).toBeHidden();
    await expect(drawer(page)).toBeVisible();

    await page.getByRole('button', { name: /Ask about this recipe/ }).click();
    await expect(sheet(page).getByTestId('ask-answer')).toHaveCount(1);
  });

  test('a refusal is said in the sheet and the question is kept', async ({ page }) => {
    await installMockBackend(page);
    await answerQuestions(page, (_body, route) => route.fulfill({
      status: 429,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'Daily AI call limit reached (100 calls/day). Resets at midnight UTC.' }),
    }));
    await openRecipe(page);
    await page.getByRole('button', { name: /Ask about this recipe/ }).click();
    await page.getByLabel('Your question').fill('No oven?');
    await page.keyboard.press('Enter');

    await expect(sheet(page).getByRole('alert')).toHaveText(/Daily AI call limit reached/);
    await expect(page.getByLabel('Your question')).toHaveValue('No oven?');
  });

  test('stops after six questions and offers a new conversation', async ({ page }) => {
    await installMockBackend(page);
    const sent = await answerQuestions(page);
    await openRecipe(page);
    await page.getByRole('button', { name: /Ask about this recipe/ }).click();

    for (let i = 1; i <= 6; i++) {
      const field = i === 1 ? page.getByLabel('Your question') : page.getByLabel('Your follow-up question');
      await field.fill(`Question ${i}`);
      await page.keyboard.press('Enter');
      await expect(sheet(page).getByTestId('ask-answer')).toHaveCount(i);
    }
    // The server takes five earlier turns; the sixth question sent exactly that many.
    expect(sent[5].history).toHaveLength(5);
    await expect(page.getByLabel('Your follow-up question')).toHaveCount(0);
    await expect(sheet(page).getByText('That is as far as one conversation goes.', { exact: false })).toBeVisible();
    await expect(sheet(page).getByRole('button', { name: 'New conversation' })).toBeVisible();
  });

  test('fits a 360 px phone', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await installMockBackend(page);
    await answerQuestions(page);
    await openRecipe(page);
    await page.getByRole('button', { name: /Ask about this recipe/ }).click();
    await page.getByLabel('Your question').fill('Can I make the dough the day before and keep it in the fridge overnight?');
    await page.keyboard.press('Enter');
    await expect(sheet(page).getByTestId('ask-answer')).toHaveCount(1);

    const box = await sheet(page).boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(360);
    const send = await page.getByRole('button', { name: 'Send question' }).boundingBox();
    expect(send!.x + send!.width).toBeLessThanOrEqual(360);
    const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(scrollWidth).toBeLessThanOrEqual(360);
  });
});

test('in German, the entry and the sheet speak German', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'de-DE' });
  const page = await context.newPage();
  await installMockBackend(page);
  const sent = await answerQuestions(page);
  await openRecipe(page);
  await page.getByRole('button', { name: /Frag zu diesem Rezept/ }).click();
  await expect(page.getByRole('dialog', { name: 'Frag zu diesem Rezept' })).toBeVisible();
  await page.getByLabel('Deine Frage').fill('Geht das ohne Hefe?');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('ask-answer')).toHaveCount(1);
  expect(sent[0].language).toBe('de');
  await context.close();
});

test("in German, a recipe's own questions are offered in German", async ({ browser }) => {
  const context = await browser.newContext({ locale: 'de-DE' });
  const page = await context.newPage();
  await installMockBackend(page);
  await withOwnQuestions(page);
  await openRecipe(page);
  await page.getByRole('button', { name: /Frag zu diesem Rezept/ }).click();
  const chips = page.getByRole('dialog', { name: 'Frag zu diesem Rezept' }).getByRole('group').getByRole('button');
  await expect(chips).toHaveText(['Mir fehlt …', 'Ich habe nur …', 'Kein Pizzastein?', 'Teig über Nacht?']);
  await chips.nth(3).click();
  await expect(page.getByLabel('Deine Frage')).toHaveValue('Kann der Teig über Nacht im Kühlschrank gehen?');
  await chips.first().click();
  await expect(page.getByLabel('Deine Frage')).toHaveValue('Mir fehlt: ');
  await context.close();
});
