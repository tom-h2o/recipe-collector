import type { VercelRequest, VercelResponse } from '@vercel/node';
import { ZodError } from 'zod';
import { setCorsHeaders } from './_lib/cors.js';
import { getServerSupabase, getSettings, resolveApiKey, getUserId, modelFor, thinkingFor } from './_lib/supabase.js';
import { shoppingResponseSchema } from './_lib/responseSchemas.js';
import { getGeminiClient, generateJson, describeGeminiError } from './_lib/gemini.js';
import { captureException } from './_lib/sentry.js';
import { shoppingAnswerSchema, shoppingSchema } from './_lib/schemas.js';
import { makeCacheKey, getCached, setCached } from './_lib/cache.js';
import { SHOPPING_TEMPLATE } from './_lib/prompts.js';
import { checkRateLimit } from './_lib/rateLimit.js';

function parseShoppingResult(value: unknown) {
  const parsed = shoppingAnswerSchema.safeParse(value);
  if (!parsed.success) throw new Error(`Invalid AI shopping output: ${parsed.error.issues[0]?.message ?? 'Invalid response'}`);
  return parsed.data;
}

/** The language a list is written in, as the prompt names it. */
const LIST_LANGUAGES: Record<'en' | 'de' | 'fr' | 'es', string> = {
  en: 'English',
  de: 'German',
  fr: 'French',
  es: 'Spanish',
};

export default async function handler(req: VercelRequest, res: VercelResponse) {
  setCorsHeaders(res);
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const { ingredients, pantry, language } = shoppingSchema.parse(req.body);

    const supabase = getServerSupabase();
    const userId = await getUserId(req.headers.authorization as string | undefined);
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    const settings = await getSettings(supabase, userId);
    const apiKey = resolveApiKey(settings);
    if (!apiKey) return res.status(500).json({ error: 'GEMINI_API_KEY not configured.' });

    const pantryNames = pantry.map((p) => p.trim()).filter(Boolean);
    const prompt = `${SHOPPING_TEMPLATE}\n\nLANGUAGE: ${LIST_LANGUAGES[language]}`
      + `\n\nIngredients to process:\n${ingredients.join('\n')}`
      + (pantryNames.length ? `\n\nPANTRY (what the cook already has):\n${pantryNames.join('\n')}` : '');

    // v3: the list is written in the app's language, so the language is part
    // of the key; a v2 answer was in whatever language the recipes were.
    const cacheKey = makeCacheKey('shopping-v3', { ingredients, pantry: [...pantryNames].sort(), language });
    const cached = await getCached(supabase, cacheKey);
    if (cached) return res.status(200).json(parseShoppingResult(cached));

    const rl = await checkRateLimit(supabase, userId);
    if (!rl.allowed) return res.status(429).json({ error: `Daily AI call limit reached (${rl.limit} calls/day). Resets at midnight UTC.` });

    const client = getGeminiClient(apiKey);
    const answer = parseShoppingResult(await generateJson(client, modelFor(settings, 'shopping'), prompt, { supabase, endpoint: 'shopping', userId }, { responseSchema: shoppingResponseSchema, thinking: thinkingFor('shopping') }));
    setCached(supabase, cacheKey, 'shopping', answer, 24);
    return res.status(200).json(answer);
  } catch (err: unknown) {
    if (err instanceof ZodError) return res.status(400).json({ error: err.issues[0]?.message ?? 'Invalid request' });
    captureException(err);
    console.error('Shopping list error:', err);
    // Never pass err.message through: for a Gemini failure that is the raw
    // API envelope, which reads as though the user's recipe is at fault.
    const described = describeGeminiError(err, 'Failed to generate shopping list');
    return res.status(described.status).json({ error: described.message });
  }
}
