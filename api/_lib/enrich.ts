import type { GoogleGenAI } from '@google/genai';
import type { SupabaseClient } from '@supabase/supabase-js';
import { generateJson, EMBEDDING_MODEL } from './gemini.js';
import { modelFor, thinkingFor, type Settings } from './supabase.js';
import { nutritionResponseSchema, tagResponseSchema, yieldResponseSchema } from './responseSchemas.js';
import { nutritionResultSchema, tagResultSchema, yieldResultSchema, MAX_SEARCH_WORDS, MAX_SEARCH_WORD_LENGTH, MAX_ASK_QUESTIONS, MAX_ASK_LABEL, MAX_ASK_QUESTION, MAX_DISH_LOOK, MAX_SKETCH_INGREDIENTS, MAX_SKETCH_INGREDIENT } from './schemas.js';
import type { AskQuestion } from '../../shared/askQuestions.js';
import { yieldInEnglish, yieldUnitInEnglish, yieldUnitOf, type YieldUnit } from '../../shared/yieldUnits.js';
import { makeCacheKey, getCached, setCached } from './cache.js';
import { NUTRITION_TEMPLATE, TAG_TEMPLATE, AVAILABLE_TAGS, yieldPrompt } from './prompts.js';
import { checkRateLimit } from './rateLimit.js';

/**
 * What runs after a recipe is saved: tags (plus the embedding recipe search
 * uses) and a nutrition estimate. The app asks for both through /api/tag and
 * /api/nutrition right after a save; the iPhone Shortcut import saves on the
 * server and calls these directly. One implementation, so a recipe sent from
 * the Photos app is tagged and estimated exactly like one added in the app.
 */

/** The person's daily allowance is used up; the endpoints answer 429. */
export class DailyLimitError extends Error {
  readonly limit: number;

  constructor(limit: number) {
    super(`Daily AI call limit reached (${limit} calls/day). Resets at midnight UTC.`);
    this.name = 'DailyLimitError';
    this.limit = limit;
  }
}

export interface EnrichContext {
  supabase: SupabaseClient;
  client: GoogleGenAI;
  settings: Settings;
  userId: string;
}

export interface RecipeText {
  id: string;
  title: string;
  description?: string | null;
  ingredients: unknown;
  instructions?: string | null;
  servings?: number | null;
  /** What `servings` counts (migration 0088); null or unknown is servings. */
  yield_unit?: string | null;
}

function ingredientLines(ingredients: unknown): string[] {
  if (!Array.isArray(ingredients)) return [String(ingredients ?? '')];
  return ingredients.map((i: unknown) => {
    if (typeof i === 'object' && i !== null && 'name' in i) {
      const ing = i as { amount?: string; name: string };
      return `${ing.amount || ''} ${ing.name}`.trim();
    }
    return String(i);
  });
}

export interface TagAnswer {
  tags: string[];
  /** German and English search words, as one line of text (recipes.search_keywords). */
  searchKeywords: string;
  /** Questions for "Ask about this recipe", in both languages (recipes.ask_questions). */
  askQuestions: AskQuestion[];
  /** How the dish looks, in English, for its drawn picture (recipes.dish_look); '' when none. */
  dishLook: string;
  /** Raw ingredients drawn beside the dish, in English (recipes.sketch_ingredients); [] when none fits. */
  sketchIngredients: string[];
}

type RawAskQuestion = { label_en?: string; question_en?: string; label_de?: string; question_de?: string };

/** One line of the model's text: no line breaks, no runs of spaces. */
function oneLine(value: unknown): string {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

/**
 * The model's questions as they are stored: each part on one line, a question
 * with any part missing or too long left out (a chip text cut in half reads
 * worse than no chip), no repeats, at most three. Model output that the app
 * shows as a button, so nothing about it is trusted.
 */
export function cleanAskQuestions(questions: readonly RawAskQuestion[]): AskQuestion[] {
  const out: AskQuestion[] = [];
  const seen = new Set<string>();
  for (const raw of questions) {
    const q = {
      en: { label: oneLine(raw.label_en), question: oneLine(raw.question_en) },
      de: { label: oneLine(raw.label_de), question: oneLine(raw.question_de) },
    };
    const parts = [q.en, q.de];
    if (parts.some((p) => !p.label || !p.question || p.label.length > MAX_ASK_LABEL || p.question.length > MAX_ASK_QUESTION)) continue;
    const key = q.en.question.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(q);
    if (out.length >= MAX_ASK_QUESTIONS) break;
  }
  return out;
}

/**
 * The model's description of the dish as it is stored: one line, and nothing
 * at all if it ran past the limit (an image prompt cut mid-sentence draws the
 * wrong thing; the letter placeholder stays instead).
 */
export function cleanDishLook(value: unknown): string {
  const look = oneLine(value);
  return look.length > MAX_DISH_LOOK ? '' : look;
}

/**
 * The ingredients to draw beside the dish as they are stored: each on one
 * line, one that is too long left out (it goes into an image prompt, where a
 * cut phrase draws the wrong thing), no repeats, at most three.
 */
export function cleanSketchIngredients(values: readonly unknown[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of values) {
    const item = oneLine(raw).replace(/[.;,]+$/, '');
    if (!item || item.length > MAX_SKETCH_INGREDIENT) continue;
    const key = item.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
    if (out.length >= MAX_SKETCH_INGREDIENTS) break;
  }
  return out;
}

/** The stored questions back in the answer's flat shape, for the cache. */
function flatQuestions(questions: readonly AskQuestion[]): RawAskQuestion[] {
  return questions.map((q) => ({ label_en: q.en.label, question_en: q.en.question, label_de: q.de.label, question_de: q.de.question }));
}

/**
 * The model's words as the text that is stored: lower case, without anything
 * that is not a letter, digit, space or hyphen, no duplicates, bounded. It is
 * model output going into a column the search reads, so nothing is trusted
 * about its size or content.
 */
export function cleanSearchWords(words: readonly string[]): string {
  const seen = new Set<string>();
  for (const raw of words) {
    const word = String(raw ?? '').toLowerCase().replace(/[^\p{L}\p{N} -]+/gu, ' ').replace(/\s+/g, ' ').trim();
    if (!word || word.length > MAX_SEARCH_WORD_LENGTH) continue;
    seen.add(word);
    if (seen.size >= MAX_SEARCH_WORDS) break;
  }
  return [...seen].join(' ');
}

function parseTagResult(value: unknown): TagAnswer {
  const parsed = tagResultSchema.safeParse(value);
  if (!parsed.success) throw new Error(`Invalid AI tag output: ${parsed.error.issues[0]?.message ?? 'Invalid response'}`);
  return {
    tags: parsed.data.tags.filter((t) => AVAILABLE_TAGS.includes(t)),
    searchKeywords: cleanSearchWords(parsed.data.search_words),
    askQuestions: cleanAskQuestions(parsed.data.ask_questions),
    dishLook: cleanDishLook(parsed.data.dish_look),
    sketchIngredients: cleanSketchIngredients(parsed.data.sketch_ingredients),
  };
}

function parseNutritionResult(value: unknown) {
  const parsed = nutritionResultSchema.safeParse(value);
  if (!parsed.success) throw new Error(`Invalid AI nutrition output: ${parsed.error.issues[0]?.message ?? 'Invalid response'}`);
  return parsed.data;
}

export function buildTagPrompt(template: string, title: string, description: string, ingredientText: string, instructionPreview: string): string {
  return `${template}

Recipe:
Title: ${title}
Description: ${description || ''}
Ingredients: ${ingredientText}
Instructions: ${instructionPreview}`;
}

/**
 * The "Servings:" line of the nutrition prompt. For a recipe counted in
 * portions it is the bare number, as it always was; for one that makes pieces,
 * a loaf or a tray it says so, because the values are shown "per piece" /
 * "per loaf" and must be worked out for that.
 */
export function nutritionServings(servings: number | null, unit: unknown): number | string | null {
  const u = yieldUnitOf(unit);
  if (u === 'servings' || !servings) return servings;
  const each = yieldUnitInEnglish(u);
  return `${yieldInEnglish(servings, u)} (give the values per ${each}, so divide the whole recipe by ${servings})`;
}

export function buildNutritionPrompt(template: string, title: string, ingredientText: string, servings: number | string | null): string {
  return `${template}

Recipe: ${title || ''}
Servings: ${servings ?? 'unknown'}
Ingredients:
${ingredientText}

Return ONLY a JSON object with these exact keys (all values are numbers rounded to the nearest integer, per serving):
{
  "calories": 450,
  "protein_g": 28,
  "carbs_g": 40,
  "fat_g": 18,
  "fiber_g": 6
}`;
}

/**
 * The recipe's embedding, for Suggest's vector search. Cached by its text, like
 * the tags beside it: a repeated tag request is answered from the cache and
 * costs none of the allowance, and without this cache each repeat still made a
 * free call to the embedding model.
 */
async function embed(supabase: SupabaseClient, client: GoogleGenAI, recipe: RecipeText, ingredientText: string, where: string): Promise<number[] | null> {
  const contents = `Title: ${recipe.title}\nDescription: ${recipe.description || ''}\nIngredients: ${ingredientText}\nInstructions: ${recipe.instructions || ''}`;
  const cacheKey = makeCacheKey('embedding', { model: EMBEDDING_MODEL, contents });
  const cached = await getCached<number[]>(supabase, cacheKey);
  if (Array.isArray(cached) && cached.length > 0) return cached;
  try {
    const embedResponse = await client.models.embedContent({
      model: EMBEDDING_MODEL,
      contents,
      config: { outputDimensionality: 768 },
    });
    const values = embedResponse.embeddings?.[0]?.values ?? null;
    if (values) setCached(supabase, cacheKey, 'embedding', values, 24 * 30);
    return values;
  } catch (embedErr) {
    console.warn(`Embedding generation failed${where}:`, embedErr);
    return null;
  }
}

/**
 * One reading of the recipe: its tags and its search words. Answered from the
 * cache when the same text was read before; otherwise `charge` decides whether
 * the call is taken from the person's allowance (the admin's backfill of
 * search words is not: it is maintenance, not something a person asked for).
 */
async function readTags(
  { supabase, client, settings, userId }: EnrichContext,
  recipe: RecipeText,
  ingredientText: string,
  { endpoint, charge }: { endpoint: string; charge: boolean },
): Promise<TagAnswer> {
  const instructionPreview = (recipe.instructions || '').substring(0, 1000);
  const prompt = buildTagPrompt(TAG_TEMPLATE, recipe.title, recipe.description ?? '', ingredientText, instructionPreview);

  // 'tag-v5': a look cached before the rule on the dish's nearest familiar
  // relative would be stored again by Regenerate tags, which is how a wrong
  // look is put right. ('tag-v4' was the same for the ingredients drawn beside
  // the dish (0091), 'tag-v3' for the questions and the dish's look, 'tag-v2'
  // for search words.)
  const cacheKey = makeCacheKey('tag-v5', { title: recipe.title, description: recipe.description ?? '', ingredientText, instructions: instructionPreview });
  const cached = await getCached<unknown>(supabase, cacheKey);
  if (cached) {
    const answer = parseTagResult(cached);
    if (answer.tags.length === 0) throw new Error('Cached tags did not contain any supported tags.');
    return answer;
  }

  if (charge) {
    const rl = await checkRateLimit(supabase, userId);
    if (!rl.allowed) throw new DailyLimitError(rl.limit);
  }

  const answer = parseTagResult(await generateJson(client, modelFor(settings, 'tag'), prompt, { supabase, endpoint, recipeId: recipe.id, userId }, {
    responseSchema: tagResponseSchema,
    // Picking from a fixed list of tags is classification, and this call
    // runs after every save: it is half of what the spinner on a new card
    // waits for.
    thinking: thinkingFor('tag'),
  }));
  if (answer.tags.length === 0) throw new Error('The AI returned no supported tags.');

  setCached(supabase, cacheKey, 'tag', {
    tags: answer.tags,
    search_words: answer.searchKeywords ? answer.searchKeywords.split(' ') : [],
    ask_questions: flatQuestions(answer.askQuestions),
    dish_look: answer.dishLook,
    sketch_ingredients: answer.sketchIngredients,
  }, 24 * 30);
  return answer;
}

/**
 * Tags the recipe from the fixed list, stores the tags with an embedding, the
 * search words and the questions for "Ask about this recipe", and returns the
 * tags. A cached answer costs none of the allowance; otherwise throws
 * DailyLimitError when the allowance is used up.
 *
 * Writes with the service key and does not ask whose recipe it is, like
 * estimateNutrition(): the caller has checked who may edit it (canEditRecipe).
 * The admin may edit anyone's, and a filter on the caller's own id here made
 * their Regenerate store nothing without a word.
 */
export async function tagRecipe(ctx: EnrichContext, recipe: RecipeText): Promise<string[]> {
  const { supabase, client } = ctx;
  const ingredientText = ingredientLines(recipe.ingredients).join(', ');
  const answer = await readTags(ctx, recipe, ingredientText, { endpoint: 'tag', charge: true });
  const embedding = await embed(supabase, client, recipe, ingredientText, '');

  const payload: Record<string, unknown> = { tags: answer.tags };
  if (embedding) payload.embedding = embedding;
  if (answer.searchKeywords) payload.search_keywords = answer.searchKeywords;
  // Stored even when empty: [] says "asked, none given", so the backfill in
  // Admin → System does not ask about this recipe again.
  payload.ask_questions = answer.askQuestions;
  payload.dish_look = answer.dishLook;
  payload.sketch_ingredients = answer.sketchIngredients;
  await updateWithoutMissingColumns(supabase, recipe.id, payload);
  return answer.tags;
}

/** Columns added after the tags, newest last: the database may not have them yet. */
const LATER_COLUMNS = ['search_keywords', 'ask_questions', 'dish_look', 'sketch_ingredients'] as const;

/**
 * Writes the payload, and if the database refuses a column a later migration
 * adds (the minutes after a deploy before the migration job has run), writes
 * it again without that column: the tags must still be stored, or every new
 * recipe would keep its spinner.
 */
async function updateWithoutMissingColumns(supabase: SupabaseClient, recipeId: string, payload: Record<string, unknown>) {
  for (;;) {
    const { error } = await supabase.from('recipes').update(payload).eq('id', recipeId);
    if (!error) return;
    const missing = missingColumn(error, payload);
    if (!missing) throw error;
    delete payload[missing];
    if (Object.keys(payload).length === 0) return;
  }
}

/**
 * Which of the later columns the error is about: the one its message names,
 * or for a "no such column" error that names none, the newest one present.
 */
function missingColumn(error: { code?: string; message?: string }, payload: Record<string, unknown>): string | null {
  const present = LATER_COLUMNS.filter((c) => c in payload);
  const named = present.find((c) => (error.message ?? '').includes(c));
  if (named) return named;
  if (error.code === 'PGRST204' || error.code === '42703') return present[present.length - 1] ?? null;
  return null;
}

/**
 * Search words, questions, the dish's look and the ingredients to draw beside
 * it, for a recipe that was tagged before they existed. Stores only what the recipe lacks: its tags are left alone, since
 * the owner may have edited them, and words it already has are kept. Returns
 * whether anything was added.
 */
export async function addSearchWordsAndQuestions(
  ctx: EnrichContext,
  recipe: RecipeText & { search_keywords?: string | null; ask_questions?: unknown; dish_look?: string | null; sketch_ingredients?: string[] | null },
): Promise<boolean> {
  const ingredientText = ingredientLines(recipe.ingredients).join(', ');
  const answer = await readTags(ctx, recipe, ingredientText, { endpoint: 'search-words', charge: false });
  const payload: Record<string, unknown> = {};
  // An empty answer is stored as a single space / an empty list, so the
  // recipe is not asked about again on every run of the backfill.
  if (recipe.search_keywords == null) payload.search_keywords = answer.searchKeywords || ' ';
  if (recipe.ask_questions == null) payload.ask_questions = answer.askQuestions;
  if (recipe.dish_look == null) payload.dish_look = answer.dishLook;
  if (recipe.sketch_ingredients == null) payload.sketch_ingredients = answer.sketchIngredients;
  if (Object.keys(payload).length === 0) return false;
  await updateWithoutMissingColumns(ctx.supabase, recipe.id, payload);
  return answer.searchKeywords.length > 0 || answer.askQuestions.length > 0 || answer.dishLook.length > 0 || answer.sketchIngredients.length > 0;
}

/**
 * Estimates nutrition per serving, stores it, and returns it. Cached answers
 * cost none of the allowance; otherwise throws DailyLimitError when used up.
 */
export async function estimateNutrition(
  { supabase, client, settings, userId }: EnrichContext,
  recipe: RecipeText,
  // The admin's yield backfill estimates again outside the allowance:
  // maintenance, not something a person asked for.
  { charge = true }: { charge?: boolean } = {},
) {
  const ingredientText = ingredientLines(recipe.ingredients).join('\n');
  const unit = yieldUnitOf(recipe.yield_unit);
  const prompt = buildNutritionPrompt(NUTRITION_TEMPLATE, recipe.title ?? '', ingredientText, nutritionServings(recipe.servings ?? null, unit));

  const store = async (nutrition: ReturnType<typeof parseNutritionResult>) => {
    const { error: updateError } = await supabase.from('recipes').update({ nutrition }).eq('id', recipe.id);
    if (updateError) throw updateError;
  };

  // A recipe in portions keeps the key it always had, so its cached answers still count.
  const cacheKey = makeCacheKey('nutrition', unit === 'servings'
    ? { ingredientText, servings: recipe.servings ?? null }
    : { ingredientText, servings: recipe.servings ?? null, yieldUnit: unit });
  const cachedNutrition = await getCached(supabase, cacheKey);
  if (cachedNutrition) {
    const nutrition = parseNutritionResult(cachedNutrition);
    await store(nutrition);
    return nutrition;
  }

  if (charge) {
    const rl = await checkRateLimit(supabase, userId);
    if (!rl.allowed) throw new DailyLimitError(rl.limit);
  }

  const nutrition = parseNutritionResult(await generateJson(client, modelFor(settings, 'nutrition'), prompt, { supabase, endpoint: 'nutrition', recipeId: recipe.id, userId }, {
    responseSchema: nutritionResponseSchema,
    // The other half of the wait after a save. Unlike tagging this one is a
    // trade: the figures are an estimate either way and the prompt carries
    // its own calibration anchors, but reasoning may make them a little
    // steadier. If the values drift, take 'nutrition' out of REASONING_OFF_TASKS.
    thinking: thinkingFor('nutrition'),
  }));

  await store(nutrition);
  setCached(supabase, cacheKey, 'nutrition', nutrition, 24 * 30);
  return nutrition;
}

export interface YieldReading {
  servings: number | null;
  yield_unit: YieldUnit;
  /** Whether the nutrition was estimated again for the new number. */
  nutritionRedone: boolean;
}

/**
 * What a recipe saved before migration 0088 makes, for Admin → System. One AI
 * call, outside the allowance (logged as yield-unit), then:
 * - the unit is always stored, so the recipe is not asked about again;
 * - a recipe counted in servings keeps the number it has (its owner may have
 *   set it) and takes the AI's only when it had none;
 * - any other unit takes the AI's number, since the old one may have counted
 *   portions of one loaf; both servings and original_servings, which is what
 *   the recipe scales from;
 * - when the number changed, the nutrition is estimated again, since it was
 *   divided by the old one (or by 4 when there was none).
 */
export async function addYieldUnit(
  ctx: EnrichContext,
  recipe: RecipeText & { original_servings?: number | null; nutrition?: unknown },
): Promise<YieldReading> {
  const { supabase, client, settings, userId } = ctx;
  const written = recipe.original_servings || recipe.servings || null;
  const ingredientText = ingredientLines(recipe.ingredients).join('\n');
  const prompt = yieldPrompt(recipe.title ?? '', recipe.description ?? '', written, ingredientText, (recipe.instructions || '').substring(0, 1000));
  const answer = yieldResultSchema.parse(await generateJson(client, modelFor(settings, 'tag'), prompt, { supabase, endpoint: 'yield-unit', recipeId: recipe.id, userId }, {
    responseSchema: yieldResponseSchema,
    // Choosing from six units and reading a number off the text: the same
    // kind of call as tagging, on the same model.
    thinking: thinkingFor('tag'),
  }));

  const unit = answer.yield_unit;
  const count = unit === 'servings' ? (written ?? answer.servings) : (answer.servings ?? written);
  const payload: Record<string, unknown> = { yield_unit: unit };
  if (count !== written) {
    payload.servings = count;
    payload.original_servings = count;
  }
  const { error } = await supabase.from('recipes').update(payload).eq('id', recipe.id);
  if (error) throw error;

  let nutritionRedone = false;
  if (count !== written && count != null && recipe.nutrition != null) {
    try {
      await estimateNutrition(ctx, { ...recipe, servings: count, yield_unit: unit }, { charge: false });
      nutritionRedone = true;
    } catch (err) {
      // The unit and number are stored; the old figures stay until the next try.
      console.warn('Nutrition not estimated again for', recipe.id, err);
    }
  }
  return { servings: count, yield_unit: unit, nutritionRedone };
}
