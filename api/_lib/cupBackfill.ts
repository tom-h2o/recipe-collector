import { needsCupEstimate } from '../../shared/cupWeights.js';
import type { EnrichContext } from './enrich.js';
import { generateJson } from './gemini.js';
import { cupWeightsPrompt } from './prompts.js';
import { cupWeightsResponseSchema } from './responseSchemas.js';
import { cupWeightsResultSchema } from './schemas.js';
import { modelFor, thinkingFor } from './supabase.js';

/**
 * What a cup weighs, for recipes read before the AI was asked for it (or typed
 * by hand): Admin → System → Estimate missing weights. Recipes read since then
 * carry the estimate from the reading itself (CUP_WEIGHT_RULE).
 */

/** Recipes asked about per request, one AI call each, side by side. */
const RECIPES_PER_STEP = 3;
/** Recipes looked at per request, most of which need nothing. */
const LOOK_AT = 100;

interface StoredIngredient { amount?: string; name?: string; details?: string; cup_grams?: number | null }
interface StoredRecipe { id: string; title: string | null; ingredients: unknown; instructions: string | null }

export interface CupEstimate { name: string; details: string; grams: number }

const rowsOf = (ingredients: unknown): StoredIngredient[] =>
  (Array.isArray(ingredients) ? ingredients : []).filter((i): i is StoredIngredient => typeof i === 'object' && i !== null);
const missingIn = (ingredients: unknown) => rowsOf(ingredients).filter(needsCupEstimate);
/** An estimate is for an ingredient as it is prepared, whatever its amount. */
const keyOf = (i: StoredIngredient) => JSON.stringify([i.name?.trim(), i.details?.trim() ?? '']);

/**
 * Asks about one recipe and stores what came back. Null is stored too: it says
 * the AI was asked and the ingredient is not weighed. The ingredients are read
 * again before writing, so an edit made while the AI answered is kept.
 */
async function estimateRecipe(ctx: EnrichContext, recipe: StoredRecipe): Promise<{ estimates: CupEstimate[]; ingredients: unknown[] | null }> {
  const { supabase, client, settings, userId } = ctx;
  const asked = [...new Map(missingIn(recipe.ingredients).map((i) => [keyOf(i), i])).values()];
  const lines = asked.map((i, n) => `${n + 1}. ${i.amount} | ${i.name}${i.details ? ` | ${i.details}` : ''}`).join('\n');
  const prompt = cupWeightsPrompt(recipe.title ?? '', lines, (recipe.instructions ?? '').substring(0, 1000));
  const { weights } = cupWeightsResultSchema.parse(await generateJson(client, modelFor(settings, 'tag'), prompt, { supabase, endpoint: 'cup-weights', recipeId: recipe.id, userId }, {
    responseSchema: cupWeightsResponseSchema,
    // A short list of numbers it knows: the same kind of call as tagging.
    thinking: thinkingFor('tag'),
  }));
  const answers = new Map<string, number | null>();
  for (const { n, cup_grams } of weights) {
    if (asked[n - 1] && cup_grams !== undefined) answers.set(keyOf(asked[n - 1]), cup_grams);
  }

  const { data: now, error } = await supabase.from('recipes').select('ingredients').eq('id', recipe.id).maybeSingle();
  if (error) throw error;
  if (!now || !Array.isArray(now.ingredients)) return { estimates: [], ingredients: null };
  const estimates: CupEstimate[] = [];
  let changed = false;
  const ingredients = now.ingredients.map((row: StoredIngredient) => {
    const answer = typeof row === 'object' && row !== null && needsCupEstimate(row) ? answers.get(keyOf(row)) : undefined;
    if (answer === undefined) return row;
    changed = true;
    if (answer !== null) estimates.push({ name: row.name ?? '', details: row.details ?? '', grams: answer });
    return { ...row, cup_grams: answer };
  });
  if (changed) {
    const { error: writeError } = await supabase.from('recipes').update({ ingredients }).eq('id', recipe.id);
    if (writeError) throw writeError;
  }
  return { estimates, ingredients: changed ? ingredients : null };
}

export interface CupBackfillStep {
  /** Recipes there are, and how many this step looked at. */
  total: number;
  checked: number;
  /** Recipes the AI answered for, and what it said. */
  done: number;
  estimates: CupEstimate[];
  /** The recipes changed, as stored now, for the list the admin has open. */
  updated: { id: string; ingredients: unknown[] }[];
  failed: number;
  /** Where the next step goes on, or null when this was the last. */
  next: string | null;
}

/**
 * One step: looks through the next recipes by id, asks about the first few
 * that lack a weight, and stops there. Which ones lack one is only known by
 * reading them, since the list is in the code, not in the database.
 */
export async function cupBackfillStep(ctx: EnrichContext, after: string | null): Promise<CupBackfillStep> {
  const { supabase } = ctx;
  const { count, error: countError } = await supabase.from('recipes').select('id', { count: 'exact', head: true });
  if (countError) throw countError;
  let query = supabase.from('recipes').select('id, title, ingredients, instructions').order('id', { ascending: true });
  if (after) query = query.gt('id', after);
  const { data, error } = await query.limit(LOOK_AT);
  if (error) throw error;
  const page = (data ?? []) as StoredRecipe[];

  const batch: StoredRecipe[] = [];
  let checked = 0;
  for (const recipe of page) {
    checked += 1;
    if (missingIn(recipe.ingredients).length) batch.push(recipe);
    if (batch.length === RECIPES_PER_STEP) break;
  }
  const more = checked < page.length || page.length === LOOK_AT;

  const results = await Promise.allSettled(batch.map((recipe) => estimateRecipe(ctx, recipe)));
  const estimates: CupEstimate[] = [];
  const updated: CupBackfillStep['updated'] = [];
  let failed = 0;
  results.forEach((result, i) => {
    if (result.status === 'rejected') {
      failed += 1;
      console.error('Cup weights failed for recipe', batch[i].id, result.reason);
      return;
    }
    estimates.push(...result.value.estimates);
    if (result.value.ingredients) updated.push({ id: batch[i].id, ingredients: result.value.ingredients });
  });
  return { total: count ?? 0, checked, done: batch.length - failed, estimates, updated, failed, next: more ? page[checked - 1].id : null };
}
