import { test, expect, type Page, type Route } from '@playwright/test';
import { installMockBackend } from './support/mockBackend';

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

    await sheet(page).getByRole('button', { name: 'Only frozen' }).click();
    await expect(page.getByLabel('Your question')).toHaveValue('I only have this frozen: ');
    await expect(page.getByLabel('Your question')).toBeFocused();
    expect(sent).toHaveLength(0);
  });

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
