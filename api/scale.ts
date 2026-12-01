import type { VercelRequest, VercelResponse } from '@vercel/node';
import { ZodError } from 'zod';
import { setCorsHeaders } from './_lib/cors.js';
import { getServerSupabase, getSettings, resolveApiKey, getUserId, userCanReadRecipe, modelFor, thinkingFor } from './_lib/supabase.js';
import { askResponseSchema, scaledIngredientsResponseSchema } from './_lib/responseSchemas.js';
import { getGeminiClient, generateJson, describeGeminiError } from './_lib/gemini.js';
import { captureException } from './_lib/sentry.js';
import { askRecipeSchema, askResultSchema, scaledIngredientsResultSchema, scaleSchema } from './_lib/schemas.js';
import { ASK_RECIPE_COLUMNS, buildAskPrompt } from './_lib/askRecipe.js';
import { getCached, makeCacheKey, setCached } from './_lib/cache.js';
import { checkRateLimit } from './_lib/rateLimit.js';

type ScaledIngredient = { amount: string; name: string; details: string };

function parseScaledIngredientsResult(value: unknown): ScaledIngredient[] {
  const parsed = scaledIngredientsResultSchema.safeParse(value);
  if (!parsed.success) throw new Error(`Invalid AI scale output: ${parsed.error.issues[0]?.message ?? 'Invalid response'}`);
  return parsed.data;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  setCorsHeaders(res);
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  // "Ask about this recipe" lives here rather than in a file of its own: the
  // Hobby plan allows twelve functions and this keeps the last one free. Both
  // adapt one recipe for the cook in front of it.
  if ((req.body as { action?: unknown } | undefined)?.action === 'ask') return handleAsk(req, res);

  try {
    const { recipeId, ingredients, currentServings, targetServings } = scaleSchema.parse(req.body);

    const supabase = getServerSupabase();
    const userId = await getUserId(req.headers.authorization as string | undefined);
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });

    // The cache is keyed by the recipe, so it answers only someone who may
    // read that recipe, and the key carries the ingredients themselves. It was
    // `scale:<id>:<from>:<to>` with no read check: anyone holding an id could
    // read another person's scaled ingredients from the cache, or store
    // whatever ingredients they sent under that id for its owner to be served.
    if (recipeId && !await userCanReadRecipe(supabase, recipeId, userId)) return res.status(403).json({ error: 'Forbidden' });
    const cacheKey = recipeId ? makeCacheKey('scale', { recipeId, ingredients, currentServings, targetServings }) : null;
    if (cacheKey) {
      const cached = await getCached<ScaledIngredient[]>(supabase, cacheKey);
      if (cached) return res.status(200).json({ ingredients: parseScaledIngredientsResult(cached), cached: true });
    }

    const rl = await checkRateLimit(supabase, userId);
    if (!rl.allowed) return res.status(429).json({ error: `Daily AI call limit reached (${rl.limit} calls/day). Resets at midnight UTC.` });

    const settings = await getSettings(supabase, userId);
    const apiKey = resolveApiKey(settings);
    if (!apiKey) return res.status(500).json({ error: 'GEMINI_API_KEY is not configured.' });

    const ingredientText = ingredients
      .map((i) => `${i.amount ? i.amount + ' ' : ''}${i.name}${i.details ? ', ' + i.details : ''}`.trim())
      .join('\n');

    const prompt = `You are a culinary assistant. Scale this recipe from ${currentServings} to ${targetServings} servings.

Adjust each ingredient "amount" field intelligently:
- Whole items (eggs, onions, cans, slices): round to the nearest whole number — never write "1.5 eggs", always "1 egg" or "2 eggs"
- Small measurements: use practical fractions — 0.33 tsp → ¼ tsp, 0.67 tsp → ½ tsp, 1.33 cups → 1¼ cups
- Weights (grams, kg, oz, lbs): round to the nearest 5g or 10g for cleanliness (e.g. 267g → 270g)
- Very tiny scaled-down amounts (less than ⅛ tsp): replace with "a pinch" or "to taste"
- Do NOT scale temperatures in "details" (e.g. "roasted at 200°C" stays as-is)

Current ingredients (${currentServings} servings):
${ingredientText}

Return ONLY a JSON array with this exact structure (no explanation, no markdown):
[
  { "amount": "2", "name": "eggs", "details": "beaten" },
  { "amount": "1¼ cups", "name": "flour", "details": "" }
]

Rules:
- Only change "amount". Preserve "name" and "details" exactly from the original.
- Keep the array in the same order as the input.`;

    const client = getGeminiClient(apiKey);
    const scaled = parseScaledIngredientsResult(await generateJson(client, modelFor(settings, 'scale'), prompt, { supabase, endpoint: 'scale', userId }, { responseSchema: scaledIngredientsResponseSchema, thinking: thinkingFor('scale') }));

    if (cacheKey) setCached(supabase, cacheKey, 'scale', scaled, 24 * 30);

    return res.status(200).json({ ingredients: scaled, cached: false });
  } catch (err: unknown) {
    if (err instanceof ZodError) return res.status(400).json({ error: err.issues[0]?.message ?? 'Invalid request' });
    captureException(err);
    console.error('Scale error:', err);
    // Never pass err.message through: for a Gemini failure that is the raw
    // API envelope, which reads as though the user's recipe is at fault.
    const described = describeGeminiError(err, 'Failed to scale recipe');
    return res.status(described.status).json({ error: described.message });
  }
}

/**
 * One question about one recipe, with the conversation so far. Nothing is
 * stored: no cache (a follow-up depends on what came before, and the same
 * question rarely comes twice), no row on the recipe. Like every AI call it is
 * logged in gemini_logs, as endpoint `ask`, and counts toward the allowance.
 */
async function handleAsk(req: VercelRequest, res: VercelResponse) {
  try {
    const { recipeId, question, servings, language, history } = askRecipeSchema.parse(req.body);

    const supabase = getServerSupabase();
    const userId = await getUserId(req.headers.authorization as string | undefined);
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    // Read visibility, as for translation: a linked account's recipe can be
    // opened, so it can be asked about. Asking writes nothing.
    if (!await userCanReadRecipe(supabase, recipeId, userId)) return res.status(403).json({ error: 'Forbidden' });

    // The recipe as stored, never as the request describes it.
    const { data: recipe, error: recipeError } = await supabase
      .from('recipes')
      .select(ASK_RECIPE_COLUMNS)
      .eq('id', recipeId)
      .maybeSingle();
    if (recipeError) throw recipeError;
    if (!recipe) return res.status(404).json({ error: 'Recipe not found.' });

    const rl = await checkRateLimit(supabase, userId);
    if (!rl.allowed) return res.status(429).json({ error: `Daily AI call limit reached (${rl.limit} calls/day). Resets at midnight UTC.` });

    const settings = await getSettings(supabase, userId);
    const apiKey = resolveApiKey(settings);
    if (!apiKey) return res.status(500).json({ error: 'GEMINI_API_KEY is not configured.' });

    const prompt = buildAskPrompt({ recipe, question, history, language, servings });
    const client = getGeminiClient(apiKey);
    // Reasoning stays on: unlike translating or tagging, the answer is a
    // judgement (does this substitute work, is this still safe to eat).
    const generated = await generateJson(client, modelFor(settings, 'ask'), prompt, { supabase, endpoint: 'ask', userId }, { responseSchema: askResponseSchema, thinking: thinkingFor('ask') });
    // Not .parse(): a ZodError here is the model's fault, not the request's,
    // and the catch below would answer it as a 400 in Zod's words.
    const result = askResultSchema.safeParse(generated);
    if (!result.success) throw new Error('The AI gave no usable answer. Please try again.');

    return res.status(200).json({ answer: result.data.answer });
  } catch (err: unknown) {
    if (err instanceof ZodError) return res.status(400).json({ error: err.issues[0]?.message ?? 'Invalid request' });
    captureException(err);
    console.error('Ask error:', err);
    const described = describeGeminiError(err, 'Could not get an answer. Please try again.');
    return res.status(described.status).json({ error: described.message });
  }
}
