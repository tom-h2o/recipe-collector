import type { VercelRequest, VercelResponse } from '@vercel/node';
import { ZodError } from 'zod';
import { setCorsHeaders } from './_lib/cors.js';
import { getServerSupabase, getSettings, resolveApiKey, getUserId, modelFor, thinkingFor } from './_lib/supabase.js';
import { extractedRecipeResponseSchema } from './_lib/responseSchemas.js';
import { getGeminiClient, generateJson, generateFromParts, describeGeminiError } from './_lib/gemini.js';
import { captureException } from './_lib/sentry.js';
import { extractedRecipeSchema, extractSchema, extractPhotoSchema, extractPdfSchema, extractTextSchema, normaliseExtractPhotoBody } from './_lib/schemas.js';
import { extractRecipeFromImages, pdfPrompt, textPrompt } from './_lib/photoExtraction.js';
import { handleShortcutImport } from './_lib/shortcutImport.js';
import { extractRecipeFromHtml, validateExtractedRecipe } from './_lib/pageExtraction.js';
import { DailyLimitError } from './_lib/enrich.js';
import { checkRateLimit } from './_lib/rateLimit.js';
import { getCached, makeCacheKey, setCached } from './_lib/cache.js';
import { fetchPage, noRecipeOnPage } from './_lib/sharedPage.js';

/** What the user sees when pasted text turns out not to hold a recipe. */
const NO_RECIPE_IN_TEXT = 'No recipe was found in that text. Paste the ingredients and the steps, then try again.';


// Moved to _lib/sharedPage.ts, which the Shortcut's link import shares; kept
// exported here for the callers and tests that import it from this file.
export { describePageRefusal } from './_lib/sharedPage.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  setCorsHeaders(res);
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  // The iPhone Shortcut: authenticated by its own key rather than a session,
  // and it saves the recipe instead of returning it (_lib/shortcutImport.ts).
  // A branch here rather than a new function: the Hobby plan allows 12.
  if (req.query?.via === 'shortcut') return handleShortcutImport(req, res);

  const supabase = getServerSupabase();
  const userId = await getUserId(req.headers.authorization as string | undefined);
  if (!userId) return res.status(401).json({ error: 'Unauthorized' });
  const settings = await getSettings(supabase, userId);
  const apiKey = resolveApiKey(settings);
  if (!apiKey) return res.status(500).json({ error: 'GEMINI_API_KEY is not configured.' });

  const body = req.body ?? {};

  try {
    // ── Photo extraction ───────────────────────────────────────────────────────
    if (body.imageBase64 !== undefined || body.images !== undefined) {
      const { images, kind } = extractPhotoSchema.parse(normaliseExtractPhotoBody(body));
      // After validating: an allowed answer has already taken a unit.
      const rl = await checkRateLimit(supabase, userId);
      if (!rl.allowed) return res.status(429).json({ error: `Daily AI call limit reached (${rl.limit} calls/day). Resets at midnight UTC.` });
      // Shared with the iPhone Shortcut import: same prompt, same task per kind
      // (a camera photo runs as `photo`, a screenshot as `extract`), same log row.
      const recipeData = await extractRecipeFromImages({ supabase, client: getGeminiClient(apiKey), settings, userId, images, kind });
      return res.status(200).json(recipeData);
    }

    // ── PDF extraction ─────────────────────────────────────────────────────────
    if (body.pdfBase64 !== undefined) {
      const { pdfBase64 } = extractPdfSchema.parse(body);
      const rl = await checkRateLimit(supabase, userId);
      if (!rl.allowed) return res.status(429).json({ error: `Daily AI call limit reached (${rl.limit} calls/day). Resets at midnight UTC.` });
      const client = getGeminiClient(apiKey);
      const startTime = Date.now();
      const progress = { attempts: 0, model: modelFor(settings, 'extract') };
      try {
        const response = await generateFromParts(client, progress.model, [{ inlineData: { mimeType: 'application/pdf', data: pdfBase64 } }, { text: pdfPrompt(settings.temperature_unit) }], { responseSchema: extractedRecipeResponseSchema }, progress);
        const text = response.text;
        if (!text) throw new Error('The AI returned an empty response.');
        const recipeData = validateExtractedRecipe(JSON.parse(text));
        await supabase.from('gemini_logs').insert({ endpoint: 'extract-pdf', model: progress.model, model_version: response.modelVersion ?? null, attempts: progress.attempts, status: 'success', latency_ms: Date.now() - startTime, input_preview: '[PDF document]', output_preview: text.substring(0, 300), user_id: userId }).then(() => {}, () => {});
        return res.status(200).json(recipeData);
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : String(err);
        await supabase.from('gemini_logs').insert({ endpoint: 'extract-pdf', model: progress.model, attempts: progress.attempts, status: 'error', latency_ms: Date.now() - startTime, input_preview: '[PDF document]', error_message: errorMessage, user_id: userId }).then(() => {}, () => {});
        throw err;
      }
    }

    // ── Pasted text ────────────────────────────────────────────────────────────
    if (body.text !== undefined) {
      const { text } = extractTextSchema.parse(body);
      const prompt = textPrompt(settings.temperature_unit, text);

      // Same order as the URL path: a repeat of the same paste is answered
      // from the cache and costs none of the daily allowance.
      const cacheKey = makeCacheKey('extract-text', { model: modelFor(settings, 'extract'), prompt });
      const cached = extractedRecipeSchema.safeParse(await getCached(supabase, cacheKey));
      if (cached.success) return res.status(200).json({ ...cached.data, cached: true });

      const rl = await checkRateLimit(supabase, userId);
      if (!rl.allowed) return res.status(429).json({ error: `Daily AI call limit reached (${rl.limit} calls/day). Resets at midnight UTC.` });

      const client = getGeminiClient(apiKey);
      const raw = await generateJson(client, modelFor(settings, 'extract'), prompt, { supabase, endpoint: 'extract-text', userId }, { responseSchema: extractedRecipeResponseSchema, thinking: thinkingFor('extract') });

      // The prompt tells the model to return an empty recipe rather than invent
      // one. That fails the schema by design, and the schema's own wording
      // ("Too small: expected string to have >=1 characters") is no use to the
      // person who pasted a shopping list by mistake.
      const parsed = extractedRecipeSchema.safeParse(raw);
      if (!parsed.success) return res.status(422).json({ error: NO_RECIPE_IN_TEXT });

      setCached(supabase, cacheKey, 'extract-text', parsed.data, 24 * 7);
      return res.status(200).json({ ...parsed.data, cached: false });
    }

    // ── URL extraction ─────────────────────────────────────────────────────────
    const { url } = extractSchema.parse(body);

    // A refused page (bot protection, a hidden Instagram post) costs no AI call.
    const fetched = await fetchPage(url);
    if ('refusal' in fetched) return res.status(422).json(fetched.refusal);
    try {
      const { recipe, cached, structuredDataFound } = await extractRecipeFromHtml({ supabase, client: getGeminiClient(apiKey), settings, userId, endpoint: 'extract' }, fetched.page.html);
      console.info(cached ? 'extract cache hit' : 'extract gemini verified', { url, structuredDataFound });
      return res.status(200).json({ ...recipe, cached, structured_data_found: structuredDataFound });
    } catch (err) {
      if (err instanceof DailyLimitError) return res.status(429).json({ error: err.message });
      // An answer without a title, ingredients or method: there was no recipe
      // to read. The schema's own wording ("Too small: expected string…")
      // used to reach the form as a 400.
      if (err instanceof ZodError) return res.status(422).json({ error: noRecipeOnPage(url) });
      throw err;
    }

  } catch (err: unknown) {
    if (err instanceof ZodError) return res.status(400).json({ error: err.issues[0]?.message ?? 'Invalid request' });
    captureException(err);
    // The raw error is kept in gemini_logs above — that is how the 403 outage on
    // 15 Sept 2026 was diagnosed. What goes back to the browser is sanitised:
    // err.message for a Gemini failure is the provider's JSON envelope.
    const described = describeGeminiError(err, 'Failed to extract recipe');
    return res.status(described.status).json({ error: described.message });
  }
}
