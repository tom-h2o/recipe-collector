import { msg, t } from '@/i18n';
import type { ShownIngredient } from '@/types';
import { withAsWritten } from './amounts';
import { yieldText } from './yieldUnits';
import { cookTimePrintLabel } from './cookLabel';
import { ingredientSections, sectionHeading } from './ingredientGroups';

/**
 * A recipe as it is shown, for `recipeForChat()`. `RecipeDetail` fills it from
 * the same values its table, cook mode and print sheet use, so the copied text
 * is scaled, translated and in °C or °F exactly as on screen.
 */
export interface ChatRecipe {
  title: string;
  description?: string | null;
  /** Servings as shown; null or 0 when the recipe has none. */
  servings?: number | null;
  yieldUnit?: unknown;
  prepMins?: number | null;
  cookMins?: number | null;
  /** Only to say Bake or Cook beside the time. */
  tags?: readonly string[] | null;
  ingredients: readonly ShownIngredient[];
  instructions: string;
  notes?: string | null;
  sourceName?: string | null;
  sourceUrl?: string | null;
}

/** The note the text opens with, to the assistant it is pasted into. */
const NOTE = msg(
  "I'm cooking this recipe right now and my hands are full. Please keep your answers short and easy to follow when read aloud, without tables. If it matters, ask me which step I'm at. Here is the recipe:",
);

/** The step prefix `StepList` and cook mode take off ("Step 2:"). */
const STEP_PREFIX = /^step\s*\d+[.:)]\s*/i;

/** "- 450g flour, type 00", or null for a row with nothing in it. */
function ingredientLine(ing: ShownIngredient): string | null {
  const head = [withAsWritten(ing).trim(), ing.name?.trim()].filter(Boolean).join(' ');
  const text = [head, ing.details?.trim()].filter(Boolean).join(', ');
  return text ? `- ${text}` : null;
}

/**
 * The recipe as plain text to paste into an AI chat (Claude, or any other),
 * in the app's language: a note asking for short answers that read well
 * aloud, then title, what it makes and its times, the ingredients by part,
 * numbered steps, the notes and the source. No Markdown: the answers are
 * meant to be heard, and a chat copies the style it is given.
 *
 * Calls t() when it runs, so call it when the text is needed, not at import.
 */
export function recipeForChat(recipe: ChatRecipe): string {
  const blocks: string[][] = [[t(NOTE)]];

  const head = [recipe.title.trim()];
  const description = recipe.description?.trim();
  if (description) head.push(description);
  const meta: string[] = [];
  if (recipe.servings) meta.push(yieldText(recipe.servings, recipe.yieldUnit));
  if (recipe.prepMins) meta.push(t('Prep {n} min', { n: recipe.prepMins }));
  if (recipe.cookMins) meta.push(t(cookTimePrintLabel({ tags: recipe.tags }), { n: recipe.cookMins }));
  if (meta.length) head.push(meta.join(' · '));
  blocks.push(head);

  if (recipe.ingredients.length) {
    const sections = ingredientSections(recipe.ingredients);
    const lines = [t('Ingredients')];
    sections.forEach((section, i) => {
      const heading = sectionHeading(section, sections, t('Other ingredients'));
      if (heading) {
        // A blank line before each part after the first, so parts read apart.
        if (i > 0) lines.push('');
        lines.push(heading);
      }
      for (const { ingredient } of section.items) {
        const line = ingredientLine(ingredient);
        if (line) lines.push(line);
      }
    });
    blocks.push(lines);
  }

  const steps = recipe.instructions
    .split(/\r?\n/)
    .map((s) => s.trim().replace(STEP_PREFIX, '').trim())
    .filter(Boolean);
  if (steps.length) blocks.push([t('Instructions'), ...steps.map((s, i) => `${i + 1}. ${s}`)]);

  const notes = recipe.notes?.trim();
  if (notes) blocks.push([t('Notes'), notes]);

  const source = recipe.sourceName?.trim() || recipe.sourceUrl?.trim();
  if (source) {
    const url = recipe.sourceName?.trim() && recipe.sourceUrl?.trim() ? ` — ${recipe.sourceUrl.trim()}` : '';
    blocks.push([t('Source: {source}', { source }) + url]);
  }

  return blocks.map((b) => b.join('\n')).join('\n\n');
}
