/* eslint-disable @typescript-eslint/no-explicit-any */
import { RECIPE_SELECT, readWithPainting } from '../shared/paintingFields.js';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { ZodError } from 'zod';
import { setCorsHeaders } from './_lib/cors.js';
import { getServerSupabase, getSettings, resolveApiKey, getUserId, getVisibleUserIds, modelFor, thinkingFor } from './_lib/supabase.js';
import { suggestResponseSchema } from './_lib/responseSchemas.js';
import { getGeminiClient, generateJson, describeGeminiError, EMBEDDING_MODEL } from './_lib/gemini.js';
import { captureException } from './_lib/sentry.js';
import { suggestResultSchema, suggestSchema } from './_lib/schemas.js';
import { makeCacheKey, getCached, setCached } from './_lib/cache.js';
import { suggestPrompt } from './_lib/prompts.js';
import { checkRateLimit } from './_lib/rateLimit.js';

function parseSuggestResult(value: unknown): string[] {
  const parsed = suggestResultSchema.safeParse(value);
  if (!parsed.success) throw new Error(`Invalid AI suggest output: ${parsed.error.issues[0]?.message ?? 'Invalid response'}`);
  return parsed.data;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  setCorsHeaders(res);
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const { ingredients: userIngredients } = suggestSchema.parse(req.body);
    const supabase = getServerSupabase();
    const userId = await getUserId(req.headers.authorization as string | undefined);
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    // Suggestions draw on the caller's recipes plus anyone they are linked to.
    const visibleUserIds = await getVisibleUserIds(supabase, userId);
    const respond = async (validIds: string[]) => {
      if (validIds.length === 0) return res.status(200).json({ suggestions: [] });
      // The painting fields answer for each recipe's owner (service key).
      const { data, error } = await readWithPainting((columns) => supabase.from('recipes').select(columns).in('user_id', visibleUserIds).in('id', validIds), RECIPE_SELECT);
      if (error) throw error;
      // The database answers in its own order; the AI put the best match first.
      const place = new Map(validIds.map((id, i) => [id, i]));
      const matched = ((data ?? []) as unknown as { id: string }[]).sort((a, b) => (place.get(a.id) ?? 0) - (place.get(b.id) ?? 0));
      return res.status(200).json({ suggestions: matched });
    };
    const settings = await getSettings(supabase, userId);
    const apiKey = resolveApiKey(settings);
    if (!apiKey) return res.status(500).json({ error: 'GEMINI_API_KEY not configured.' });

    // A list of ids from the caller's own collection, so the cache is per
    // person: shared, one person's answer was served to everyone who typed the
    // same ingredients, and came back empty after the visibility filter below.
    // Checked first, so a repeat costs neither the allowance nor an embedding.
    const cacheKey = makeCacheKey('suggest', { userId, ingredients: [...userIngredients].sort() });
    const cachedIds = await getCached<string[]>(supabase, cacheKey);
    if (cachedIds) return await respond(parseSuggestResult(cachedIds));

    // Before the embedding, which is a paid call too: it used to be made
    // first, so a caller over the limit could still make one per request.
    const rl = await checkRateLimit(supabase, userId);
    if (!rl.allowed) return res.status(429).json({ error: `Daily AI call limit reached (${rl.limit} calls/day). Resets at midnight UTC.` });

    let queryEmbedding: number[] | null = null;
    let vectorRecipes: any[] = [];
    try {
      const client = getGeminiClient(apiKey);
      const embedResponse = await client.models.embedContent({ model: EMBEDDING_MODEL, contents: `Available ingredients: ${userIngredients.join(', ')}`, config: { outputDimensionality: 768 } });
      if (embedResponse.embeddings?.[0]?.values) queryEmbedding = embedResponse.embeddings[0].values;
      if (queryEmbedding) {
        const { data: matchedVector } = await supabase.rpc('match_recipes', { query_embedding: queryEmbedding, match_threshold: 0.1, match_count: 30, filter_user_id: userId });
        if (matchedVector && matchedVector.length > 0) vectorRecipes = matchedVector;
      }
    } catch (vectorErr) {
      console.warn('Vector similarity search failed, using fallback:', vectorErr);
    }

    let topCandidates: any[] = [];
    if (vectorRecipes.length > 0) {
      topCandidates = vectorRecipes.map((r) => ({ recipe: r, ingredientsText: Array.isArray(r.ingredients) ? r.ingredients.map((i: any) => (typeof i === 'object' && i !== null && 'name' in i ? (i as { name: string }).name : String(i))).join(', ') : String(r.ingredients ?? '') }));
    } else {
      const { data: recipes } = await supabase.from('recipes').select('id, title, ingredients').in('user_id', visibleUserIds).order('created_at', { ascending: false }).limit(200);
      if (!recipes || recipes.length === 0) return res.status(200).json({ suggestions: [] });
      const scored = recipes.map((r) => {
        const ingList = Array.isArray(r.ingredients) ? r.ingredients.map((i: unknown) => (typeof i === 'object' && i !== null && 'name' in i ? (i as { name: string }).name : String(i))) : [];
        const lower = ingList.map((n: string) => n.toLowerCase());
        let matches = 0;
        for (const userIng of userIngredients) {
          const q = userIng.toLowerCase().trim();
          if (q && lower.some((ing: string) => ing.includes(q) || q.includes(ing))) matches++;
        }
        return { recipe: r, score: matches, ingredientsText: ingList.join(', ') };
      });
      topCandidates = scored.filter((c) => c.score > 0 || scored.length <= 30).sort((a, b) => b.score - a.score).slice(0, 30);
    }

    if (topCandidates.length === 0) return res.status(200).json({ suggestions: [] });

    const recipeList = topCandidates.map((c) => `ID: ${c.recipe.id} | Title: ${c.recipe.title} | Ingredients: ${c.ingredientsText}`).join('\n');
    const prompt = suggestPrompt(userIngredients, recipeList);

    const client = getGeminiClient(apiKey);
    const suggestedIds = parseSuggestResult(await generateJson(client, modelFor(settings, 'suggest'), prompt, { supabase, endpoint: 'suggest', userId }, { responseSchema: suggestResponseSchema, thinking: thinkingFor('suggest') }));
    const candidateIds = new Set(topCandidates.map((c) => String(c.recipe.id)));
    const validIds = suggestedIds.filter((id) => candidateIds.has(id));
    setCached(supabase, cacheKey, 'suggest', validIds, 1);
    return await respond(validIds);
  } catch (err: unknown) {
    if (err instanceof ZodError) return res.status(400).json({ error: err.issues[0]?.message ?? 'Invalid request' });
    captureException(err);
    console.error('Suggest error:', err);
    // Never pass err.message through: for a Gemini failure that is the raw
    // API envelope, which reads as though the user's recipe is at fault.
    const described = describeGeminiError(err, 'Failed to suggest recipes');
    return res.status(described.status).json({ error: described.message });
  }
}
