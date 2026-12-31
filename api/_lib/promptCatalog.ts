import { NUTRITION_TEMPLATE, TAG_TEMPLATE, coverCheckPrompt, cupWeightsPrompt, scenePrompt, surprisePrompt, yieldPrompt, repairJsonPrompt, scalePrompt, shoppingPrompt, suggestPrompt, translatePrompt } from './prompts.js';
import { pdfPrompt, photoPrompt, textPrompt } from './photoExtraction.js';
import { pageTemplate, urlExtractionPrompt } from './pageExtraction.js';
import { buildNutritionPrompt, buildTagPrompt } from './enrich.js';
import { buildAskPrompt } from './askRecipe.js';
import { CLAUDE_PROBE_PROMPT, PROBE_PROMPT } from './systemCheck.js';
import { PICTURE_STYLES, picturePrompt } from '../../shared/sketchPrompt.js';
import { modelFor, thinkingFor, type AiTask, type Settings } from './supabase.js';

/**
 * Every prompt the app sends, for Admin → Prompts. Each text is made by the
 * same function the endpoint calls, with «…» where the endpoint puts the
 * recipe, the page or the person's input, so the list cannot drift from what
 * is sent: a prompt written inline in an endpoint would be missing here, which
 * is why tests/unit/promptCatalog.test.ts refuses one.
 */

export interface PromptRun {
  task: AiTask;
  /** The model id the admin's settings give this task. */
  model: string;
  /** Whether the task runs with reasoning (thinkingFor), or lowered. */
  reasoning: 'on' | 'lowered';
}

export interface PromptEntry {
  /** Stable id; the admin view labels it (src/lib/promptLabels.ts). */
  id: string;
  /** The gemini_logs endpoint names its calls are logged under. */
  endpoints: string[];
  /** The tasks it runs as, with their models. Empty: it follows the call it belongs to. */
  runs: PromptRun[];
  text: string;
}

/** Shown in place of what an endpoint fills in. */
const slot = (what: string) => `«${what}»`;

/** Temperatures are shown in °C; a person who chose °F gets °F in the same place. */
const UNIT = 'C' as const;

const INGREDIENT_LINES = [slot('amount name, details'), slot('one line per ingredient')].join('\n');

/**
 * The prompt of a picture in every style and variant (migration 0093), sent
 * to the image model the admin chose in Admin → System: at once for the one
 * style a person waits for, through Batch mode for the others. Creative
 * has none here: its picture text is written per scene (the `surprise` entry)
 * and stored with the picture.
 */
function picturePrompts(): PromptEntry[] {
  return PICTURE_STYLES.flatMap((style) => (style.id === 'surprise' ? [] : (style.variants?.map((v) => v.id) ?? [null])).map((variant) => ({
    id: variant ? `picture-${style.id}-${variant}` : `picture-${style.id}`,
    endpoints: ['sketch', 'sketch-batch'],
    runs: [],
    text: picturePrompt({
      style: style.id,
      variant,
      scene: slot('the scene, written for each picture'),
      dishLook: slot('how the dish looks, written when the recipe is tagged'),
      ingredients: [slot('up to three raw ingredients, chosen when the recipe is tagged; left out when there are none')],
    }),
  })));
}

export function promptCatalog(settings: Settings): PromptEntry[] {
  const run = (task: AiTask): PromptRun => ({ task, model: modelFor(settings, task), reasoning: thinkingFor(task) ? 'on' : 'lowered' });

  return [
    {
      id: 'page',
      endpoints: ['extract', 'extract-page', 'extract-link'],
      runs: [run('extract')],
      text: urlExtractionPrompt(
        pageTemplate(UNIT),
        slot('page title'),
        slot('page description'),
        slot('preview picture address'),
        slot('the page\'s visible text, up to 20,000 characters'),
        slot('the page\'s schema.org recipe data as JSON; this block is only sent when the page has it'),
      ),
    },
    { id: 'photo', endpoints: ['extract-photo', 'extract-screenshot'], runs: [run('photo'), run('extract')], text: photoPrompt(UNIT, 1) },
    { id: 'photos', endpoints: ['extract-photo', 'extract-screenshot'], runs: [run('photo'), run('extract')], text: photoPrompt(UNIT, 3) },
    { id: 'pdf', endpoints: ['extract-pdf'], runs: [run('extract')], text: pdfPrompt(UNIT) },
    { id: 'text', endpoints: ['extract-text'], runs: [run('extract')], text: textPrompt(UNIT, slot('the pasted text')) },
    {
      id: 'tag',
      endpoints: ['tag', 'search-words'],
      runs: [run('tag')],
      text: buildTagPrompt(TAG_TEMPLATE, slot('title'), slot('description'), slot('ingredients, one per line'), slot('the first 1,000 characters of the steps')),
    },
    {
      id: 'nutrition',
      endpoints: ['nutrition'],
      runs: [run('nutrition')],
      text: buildNutritionPrompt(NUTRITION_TEMPLATE, slot('title'), INGREDIENT_LINES, slot('servings, or "unknown"')),
    },
    {
      id: 'translate',
      endpoints: ['translate'],
      runs: [run('translate')],
      text: translatePrompt(slot('target language'), {
        title: slot('title'),
        description: slot('description'),
        steps: [slot('step 1'), slot('step 2')],
        ingredientsJson: JSON.stringify([{ amount: slot('amount'), name: slot('name'), details: slot('details'), group: slot('part') }]),
      }),
    },
    {
      id: 'ask',
      endpoints: ['ask'],
      runs: [run('ask')],
      text: buildAskPrompt({
        recipe: {
          title: slot('title'),
          description: slot('description'),
          servings: 4,
          ingredients: [{ amount: slot('amount'), name: slot('ingredient'), details: '', group: '' }],
          instructions: `${slot('step 1')}\n${slot('step 2')}`,
        },
        question: slot('the question'),
        history: [{ question: slot('an earlier question'), answer: slot('its answer') }],
        language: 'de',
      }),
    },
    { id: 'scale', endpoints: ['scale'], runs: [run('scale')], text: scalePrompt(slot('servings now'), slot('servings wanted'), INGREDIENT_LINES) },
    {
      id: 'shopping',
      endpoints: ['shopping'],
      runs: [run('shopping')],
      text: shoppingPrompt(slot('the app\'s language'), [slot('the ticked meals\' ingredients, one per line')], [slot('pantry items, one per line; only sent when the pantry has any')]),
    },
    {
      id: 'suggest',
      endpoints: ['suggest'],
      runs: [run('suggest')],
      text: suggestPrompt([slot('the ingredients the person typed')], slot('up to 30 recipes, one per line: ID | Title | Ingredients')),
    },
    {
      id: 'cup-weights',
      endpoints: ['cup-weights'],
      runs: [run('tag')],
      text: cupWeightsPrompt(slot('title'), slot('the ingredients in cups that the list does not know, numbered: amount | ingredient | preparation'), slot('the first 1,000 characters of the steps')),
    },
    {
      id: 'yield-unit',
      endpoints: ['yield-unit'],
      runs: [run('tag')],
      text: yieldPrompt(slot('title'), slot('description'), slot('the number stored, or "no number"'), slot('ingredients, one per line'), slot('the first 1,000 characters of the steps')),
    },
    // Sent with the cover picture, before a drawing is made (migration 0085).
    { id: 'cover-check', endpoints: ['cover-check'], runs: [run('tag')], text: coverCheckPrompt() },
    ...picturePrompts(),
    {
      id: 'scene',
      endpoints: ['scene'],
      runs: [run('scene')],
      text: scenePrompt(slot('title'), slot('how the dish looks'), slot('up to three raw ingredients, or "none"'), slot('a viewpoint, drawn by the recipe\'s id'), [slot('three moments that suit the kind of dish, from its tags')], [slot('three places that suit the kind of dish, from its tags')]),
    },
    {
      id: 'surprise',
      endpoints: ['surprise'],
      runs: [run('surprise')],
      text: surprisePrompt(slot('title'), slot('how the dish looks'), slot('a viewpoint; a moment; a place, picked by the recipe\'s id')),
    },
    { id: 'repair', endpoints: [], runs: [], text: repairJsonPrompt(slot('the parse error'), slot('the answer that was not valid JSON')) },
    { id: 'probe-gemini', endpoints: ['health-check'], runs: [], text: PROBE_PROMPT },
    { id: 'probe-claude', endpoints: ['health-check'], runs: [], text: CLAUDE_PROBE_PROMPT },
  ];
}
