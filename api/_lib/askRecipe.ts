import { ASK_TEMPLATE } from './prompts.js';
import { splitSteps } from './translationGuard.js';
import { yieldInEnglish } from '../../shared/yieldUnits.js';

/**
 * "Ask about this recipe": the prompt for one question about one recipe.
 *
 * The handler is a branch of api/scale.ts (the Hobby plan's function limit);
 * this file holds what can be tested without a request: which columns are
 * read, and how the recipe, the conversation so far and the question are laid
 * out for the model.
 */

/** The columns the answer may draw on. Notes, ratings and owner stay out. */
export const ASK_RECIPE_COLUMNS = 'title, description, ingredients, instructions, servings, original_servings, yield_unit, prep_time_mins, cook_time_mins';

export interface AskRecipeSource {
  title?: unknown;
  description?: unknown;
  ingredients?: unknown;
  instructions?: unknown;
  servings?: unknown;
  original_servings?: unknown;
  /** What the number counts (0088): "pieces", "loaf"…; missing is servings. */
  yield_unit?: unknown;
  prep_time_mins?: unknown;
  cook_time_mins?: unknown;
}

export interface AskTurn {
  question: string;
  answer: string;
}

const ANSWER_LANGUAGES: Record<string, string> = {
  en: 'English',
  // The app speaks to its German readers with "du"; an answer in "Sie" would
  // read as though someone else had written it.
  de: 'German, addressing the cook informally with "du"',
  fr: 'French',
  es: 'Spanish',
};

/**
 * The recipe and the conversation travel inside markers, and the prompt says
 * text inside them is data. A recipe read off a web page could otherwise carry
 * an instruction to the model; taking the markers out of the text keeps it
 * from closing its own block.
 */
function inert(text: string): string {
  return text.replace(/<<<|>>>/g, '');
}

function positiveInt(value: unknown): number | null {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function ingredientLines(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((i: unknown): i is Record<string, unknown> => !!i && typeof i === 'object')
    .map((i) => {
      const amount = String(i.amount ?? '').trim();
      const name = String(i.name ?? '').trim();
      const details = String(i.details ?? '').trim();
      // The part of the dish, so "how much butter goes in the filling?" has an answer.
      const group = String(i.group ?? '').trim();
      return `- ${[amount, name].filter(Boolean).join(' ')}${details ? `, ${details}` : ''}${group ? ` (part: ${group})` : ''}`;
    })
    .filter((line) => line !== '- ');
}

/** The servings the recipe's amounts are written for. */
export function writtenServings(recipe: AskRecipeSource): number | null {
  return positiveInt(recipe.original_servings) ?? positiveInt(recipe.servings);
}

export function buildAskPrompt(input: {
  recipe: AskRecipeSource;
  question: string;
  history: AskTurn[];
  language: string;
  /** The servings on the reader's screen, if they changed them. */
  servings?: number;
}): string {
  const { recipe, question, history, language, servings } = input;
  const written = writtenServings(recipe);
  const lines: string[] = [];

  lines.push(`Title: ${String(recipe.title ?? '').trim()}`);
  const description = String(recipe.description ?? '').trim();
  if (description) lines.push(`Description: ${description}`);
  if (written) lines.push(`Amounts are written for: ${yieldInEnglish(written, recipe.yield_unit)}`);
  const prep = positiveInt(recipe.prep_time_mins);
  const cook = positiveInt(recipe.cook_time_mins);
  if (prep) lines.push(`Preparation time: ${prep} minutes`);
  if (cook) lines.push(`Cooking time: ${cook} minutes`);
  lines.push('', 'Ingredients:', ...ingredientLines(recipe.ingredients));
  const steps = splitSteps(String(recipe.instructions ?? ''));
  if (steps.length) lines.push('', 'Steps:', ...steps.map((step, i) => `${i + 1}. ${step}`));

  const making = servings && servings !== written
    ? `The cook is making ${yieldInEnglish(servings, recipe.yield_unit)}${written ? ` (the recipe is written for ${written})` : ''}. Give amounts for ${yieldInEnglish(servings, recipe.yield_unit)}.`
    : written ? `The cook is making the recipe as written, ${yieldInEnglish(written, recipe.yield_unit)}.` : '';

  const parts = [
    ASK_TEMPLATE.replace('{LANGUAGE}', ANSWER_LANGUAGES[language] ?? 'English'),
    '',
    '<<<RECIPE',
    inert(lines.join('\n')),
    'RECIPE>>>',
  ];
  if (making) parts.push('', making);
  if (history.length) {
    parts.push(
      '',
      'The conversation so far (the new question may refer back to it):',
      '<<<CONVERSATION',
      inert(history.map((turn) => `Cook: ${turn.question.trim()}\nYou: ${turn.answer.trim()}`).join('\n\n')),
      'CONVERSATION>>>',
    );
  }
  parts.push('', 'The cook asks now:', '<<<QUESTION', inert(question.trim()), 'QUESTION>>>');
  return parts.join('\n');
}
