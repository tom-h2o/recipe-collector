import { randomUUID } from 'node:crypto';
import type { GoogleGenAI, Part } from '@google/genai';
import type { SupabaseClient } from '@supabase/supabase-js';
import { callWithRetry, generateFromParts, getGeminiClient, insertGeminiLog } from './gemini.js';
import { GLOBAL_SETTINGS_ID, getSettings, modelFor, resolveApiKey } from './supabase.js';
import { coverCheckPrompt } from './prompts.js';
import { coverCheckResponseSchema } from './responseSchemas.js';
import { coverCheckResultSchema } from './schemas.js';
import { sniffImageType } from './imageBytes.js';
import { captureException } from './sentry.js';
import { recipePicture } from '../../shared/recipePicture.js';
import { DEFAULT_SKETCH_STYLE, isSketchStyle, sketchPrompt, sketchStyleFor } from '../../shared/sketchPrompt.js';
import { onEvenPaper } from './evenPaper.js';
import { isSketchModel } from '../../shared/sketchModels.js';
import { isOwnPhotoUrl } from '../../shared/photoUrl.js';

/**
 * Drawings of dishes (migration 0085). Prepared before any image model runs:
 * nothing here calls one until the admin chooses a model in Admin → System
 * (settings.sketch_model on the global row), and image output has no free
 * allowance, so the Gemini key needs billing first.
 *
 * A recipe gets a drawing when it has a description of how the dish looks
 * (dish_look, 0084) and no photo of the dish: no picture at all, or its own
 * photo turned out to be a cookbook page or a handwritten card. A picture
 * from a web page is taken to show the dish without asking. Each recipe is
 * looked at once (cover_shows_dish is stored) and drawn once (sketch_url).
 *
 * Neither call takes from the person's daily allowance: each happens at most
 * once per recipe, and the admin turns it on knowing it is paid. Both leave a
 * gemini_logs row (endpoints `cover-check` and `sketch`).
 */

const BUCKET = 'recipe-images';
const MAX_COVER_BYTES = 8 * 1024 * 1024;
const COVER_TIMEOUT_MS = 15_000;
/** Within the function's time; a drawing has taken 10–30 s in Google's examples. */
const DRAW_DEADLINE_MS = 120_000;

/** The image model the admin chose, or null: drawing is off. */
export async function readSketchModel(supabase: SupabaseClient): Promise<string | null> {
  try {
    const { data } = await supabase.from('settings').select('sketch_model').eq('id', GLOBAL_SETTINGS_ID).single();
    const id = (data as { sketch_model?: unknown } | null)?.sketch_model;
    return isSketchModel(id) ? id : null;
  } catch {
    // The column is missing in the minutes before the migration job: off.
    return null;
  }
}

/**
 * The style every new picture is made in (settings.sketch_style on the global
 * row, migration 0092; shared/sketchPrompt.ts). Unset, unknown, or the column
 * not there yet (the minutes before the migration job): the first style.
 */
export async function readSketchStyle(supabase: SupabaseClient): Promise<string> {
  try {
    const { data } = await supabase.from('settings').select('sketch_style').eq('id', GLOBAL_SETTINGS_ID).single();
    const id = (data as { sketch_style?: unknown } | null)?.sketch_style;
    return isSketchStyle(id) ? id : DEFAULT_SKETCH_STYLE;
  } catch {
    return DEFAULT_SKETCH_STYLE;
  }
}

/** Sets the style of new pictures. Service key only; the caller checked the id. */
export async function saveSketchStyle(supabase: SupabaseClient, style: string): Promise<void> {
  const { error } = await supabase.from('settings').update({ sketch_style: style }).eq('id', GLOBAL_SETTINGS_ID);
  if (error) throw error;
}

/** Sets or clears the image model. Service key only, like the other models. */
export async function saveSketchModel(supabase: SupabaseClient, model: string | null): Promise<void> {
  const { error } = await supabase.from('settings').update({ sketch_model: model }).eq('id', GLOBAL_SETTINGS_ID);
  if (error) throw error;
}

export class SketchError extends Error {}

/** The first picture in an image model's answer, or why there is none. */
export function pictureFromAnswer(answer: {
  candidates?: { content?: { parts?: Part[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
}): { bytes: Uint8Array; mimeType: string } {
  if (answer.promptFeedback?.blockReason) throw new SketchError(`The image model refused the prompt (${answer.promptFeedback.blockReason}).`);
  const candidate = answer.candidates?.[0];
  for (const part of candidate?.content?.parts ?? []) {
    const data = part.inlineData?.data;
    const mimeType = part.inlineData?.mimeType ?? '';
    if (data && mimeType.startsWith('image/')) return { bytes: new Uint8Array(Buffer.from(data, 'base64')), mimeType };
  }
  throw new SketchError(`The image model answered without a picture${candidate?.finishReason ? ` (${candidate.finishReason})` : ''}.`);
}

/**
 * An ink-on-paper picture laid on the style's one paper colour, or null to
 * keep it as it came: a picture it cannot read is still a picture.
 */
function evenPaperOrNull(picture: { bytes: Uint8Array; mimeType: string }, colours: { paper: string; ink: string }) {
  try {
    return onEvenPaper(picture, colours);
  } catch (err) {
    captureException(err);
    return null;
  }
}

function extensionFor(mimeType: string): string {
  if (mimeType === 'image/jpeg') return 'jpg';
  if (mimeType === 'image/webp') return 'webp';
  return 'png';
}

/**
 * Draws one dish and stores the picture; returns its public address. Does not
 * write the recipe row: the caller does, so a test can draw without one.
 */
export async function drawDish(
  supabase: SupabaseClient,
  input: { recipeId: string; dishLook: string; ingredients?: readonly string[] | null; style?: string; model: string; userId?: string | null; client?: GoogleGenAI },
): Promise<{ url: string; path: string }> {
  // The setting (for a painted style) is picked by the recipe's id, so the
  // prompt Admin copies for a recipe is the prompt sent here.
  const style = sketchStyleFor(input.style);
  const prompt = sketchPrompt(input.dishLook, input.ingredients, { style: style.id, recipeId: input.recipeId });
  const client = input.client ?? getGeminiClient(resolveApiKey({ gemini_model: '', task_models: {}, temperature_unit: 'C' }));
  const startedAt = Date.now();
  let attempts = 0;
  let modelVersion: string | undefined;
  let output: string | null = null;
  let errorMessage: string | null = null;
  try {
    const { value } = await callWithRetry(
      () => client.models.generateContent({
        model: input.model,
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        config: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: '4:3', imageSize: '1K' } },
      }),
      { deadlineMs: DRAW_DEADLINE_MS, onAttempt: () => { attempts += 1; } },
    );
    modelVersion = value.modelVersion;
    const drawn = pictureFromAnswer(value);
    const even = style.onPaper ? evenPaperOrNull(drawn, style.onPaper) : null;
    const picture = even ?? drawn;
    output = `${picture.mimeType}, ${Math.round(picture.bytes.length / 1024)} KB${even ? ', on even paper' : ''}`;

    // The style is in the file's name (`<recipe>-<style>-<8 hex>`), so any
    // picture's address says how it was made.
    const path = `sketches/${input.recipeId}-${style.id}-${randomUUID().slice(0, 8)}.${extensionFor(picture.mimeType)}`;
    const { error } = await supabase.storage.from(BUCKET).upload(path, picture.bytes, { contentType: picture.mimeType, upsert: false });
    if (error) throw new SketchError(`The drawing could not be stored: ${error.message}`);
    return { url: supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl, path };
  } catch (err) {
    errorMessage = err instanceof Error ? err.message : String(err);
    throw err;
  } finally {
    await insertGeminiLog(supabase, {
      endpoint: 'sketch',
      model: input.model,
      model_version: modelVersion ?? null,
      attempts: Math.max(attempts, 1),
      status: errorMessage ? 'error' : 'success',
      latency_ms: Date.now() - startedAt,
      input: prompt,
      output,
      input_preview: prompt.substring(0, 300),
      output_preview: output,
      error_message: errorMessage,
      recipe_id: input.recipeId,
      user_id: input.userId ?? null,
    });
  }
}

/** Whether a picture shows the finished dish, as a vision model sees it. */
export async function coverShowsDish(
  supabase: SupabaseClient,
  input: { recipeId: string; imageUrl: string; model: string; userId?: string | null; client?: GoogleGenAI },
): Promise<boolean> {
  const prompt = coverCheckPrompt();
  const client = input.client ?? getGeminiClient(resolveApiKey({ gemini_model: '', task_models: {}, temperature_unit: 'C' }));
  const progress = { attempts: 0, model: input.model };
  const startedAt = Date.now();
  let modelVersion: string | undefined;
  let output: string | null = null;
  let errorMessage: string | null = null;
  try {
    const response = await fetch(input.imageUrl, { signal: AbortSignal.timeout(COVER_TIMEOUT_MS) });
    if (!response.ok) throw new SketchError(`The cover could not be fetched (${response.status}).`);
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length > MAX_COVER_BYTES) throw new SketchError('The cover is too large to look at.');
    const mimeType = sniffImageType(bytes);
    if (!mimeType || mimeType === 'image/heic') throw new SketchError('The cover is not a picture the model can read.');

    const answer = await generateFromParts(
      client,
      input.model,
      [{ text: prompt }, { inlineData: { mimeType, data: Buffer.from(bytes).toString('base64') } }],
      { responseSchema: coverCheckResponseSchema },
      progress,
    );
    modelVersion = answer.modelVersion;
    output = answer.text ?? null;
    return coverCheckResultSchema.parse(JSON.parse(answer.text ?? '')).shows_dish;
  } catch (err) {
    errorMessage = err instanceof Error ? err.message : String(err);
    throw err;
  } finally {
    await insertGeminiLog(supabase, {
      endpoint: 'cover-check',
      model: progress.model,
      model_version: modelVersion ?? null,
      attempts: Math.max(progress.attempts, 1),
      status: errorMessage ? 'error' : 'success',
      latency_ms: Date.now() - startedAt,
      input: prompt,
      output,
      input_preview: prompt.substring(0, 300),
      output_preview: output?.substring(0, 300) ?? null,
      error_message: errorMessage,
      recipe_id: input.recipeId,
      user_id: input.userId ?? null,
    });
  }
}

const PHOTO_PATH_MARKER = '/storage/v1/object/public/recipe-images/';

/** Adds the cover to the recipe's gallery if it is not there yet. */
export async function keepCoverInGallery(
  supabase: SupabaseClient,
  recipe: { id: string; user_id: string | null; image_url: string },
): Promise<void> {
  const { data, error } = await supabase.from('recipe_images').select('id').eq('recipe_id', recipe.id).eq('url', recipe.image_url).limit(1);
  if (error) throw error;
  if (data?.length) return;
  const path = recipe.image_url.split(PHOTO_PATH_MARKER)[1]?.split('?')[0];
  const { error: insertError } = await supabase.from('recipe_images').insert({
    recipe_id: recipe.id,
    user_id: recipe.user_id,
    url: recipe.image_url,
    storage_path: path ? decodeURIComponent(path) : null,
    source: 'upload',
    sort_order: 0,
  });
  if (insertError) throw insertError;
}

/**
 * Recipes to paint again in `style` (the admin's "Paint again in this style"):
 * the picture they are shown with is one the app made (recipePicture), in
 * another style, none of the pictures the app made for them is in that style,
 * and they have a description of the dish to paint from. The style is in a
 * picture's file name, sketches/<recipe>-<style>-<hex>; a name without one
 * counts as another style. A recipe shown with a photo of the dish is left
 * alone. The new picture takes the old one's place on screen by itself.
 */
export async function restyleCandidates(supabase: SupabaseClient, style: string): Promise<{ id: string; title: string }[]> {
  const inStyle = (url: unknown) => typeof url === 'string' && url.includes(`/sketches/`) && url.includes(`-${style}-`);
  const { data, error } = await supabase.from('recipes').select('id, title, image_url, cover_shows_dish, sketch_url, dish_look').not('sketch_url', 'is', null).limit(1000);
  if (error) throw error;
  const others = (data ?? []).filter((r) => recipePicture(r)?.url === r.sketch_url && !inStyle(r.sketch_url) && String(r.dish_look ?? '').trim());
  if (others.length === 0) return [];
  const painted = new Set<unknown>();
  // A hundred ids at a time keeps the request's address short.
  for (let i = 0; i < others.length; i += 100) {
    const { data: pictures, error: picturesError } = await supabase.from('recipe_images').select('recipe_id, url')
      .eq('source', 'sketch').in('recipe_id', others.slice(i, i + 100).map((r) => r.id));
    if (picturesError) throw picturesError;
    for (const p of pictures ?? []) if (inStyle(p.url)) painted.add(p.recipe_id);
  }
  return others.filter((r) => !painted.has(r.id)).map((r) => ({ id: r.id as string, title: r.title as string }));
}

export type IllustrateOutcome =
  | 'drawn'
  | 'off'
  | 'missing'
  | 'has-sketch'
  | 'no-look'
  | 'cover-shows-dish'
  | 'failed';

/** The recipe columns a drawing depends on. */
export const SKETCH_COLUMNS = 'id, user_id, image_url, cover_shows_dish, sketch_url, dish_look, sketch_ingredients';

/**
 * Gives a recipe a drawing if it needs one and drawing is on. Never throws:
 * it runs after a save (in the background) and in the admin's batch, and a
 * failure there must not undo anything. `model` skips reading the setting.
 */
type SketchRow = { id: string; user_id: string | null; image_url: string | null; cover_shows_dish: boolean | null; sketch_url: string | null; dish_look: string | null; sketch_ingredients?: string[] | null };

/**
 * Puts a new drawing on the recipe: sketch_url, a gallery entry (source
 * `sketch`, so it can be chosen as the cover like any photo), and, when the
 * old drawing was the chosen cover, the cover too. The old drawing stays in
 * the gallery: it may be in another style (0092) and cannot be made again,
 * so only the person removes it.
 */
async function storeDrawing(supabase: SupabaseClient, row: SketchRow, drawing: { url: string; path: string }): Promise<{ image_url: string | null }> {
  const old = row.sketch_url;
  const image_url = old && row.image_url === old ? drawing.url : row.image_url;
  const { error } = await supabase.from('recipes').update({ sketch_url: drawing.url, image_url }).eq('id', row.id);
  if (error) throw error;

  const { data: last } = await supabase.from('recipe_images').select('sort_order').eq('recipe_id', row.id).order('sort_order', { ascending: false }).limit(1);
  const next = ((last as { sort_order?: number }[] | null)?.[0]?.sort_order ?? -1) + 1;
  const { error: galleryError } = await supabase.from('recipe_images').insert({
    recipe_id: row.id, user_id: row.user_id, url: drawing.url, storage_path: drawing.path, source: 'sketch', sort_order: next,
  });
  if (galleryError) throw galleryError;
  return { image_url };
}

/**
 * Gives a recipe a drawing if it needs one and drawing is on. Never throws:
 * it runs after a save (in the background) and in the admin's batch, and a
 * failure there must not undo anything; the recipe keeps its picture.
 * `model` and `style` skip reading those settings. `force` is the person's
 * own "Create a picture" / "New picture": no cover check, an existing drawing
 * is replaced (and kept in the gallery).
 */
export async function illustrateRecipe(
  supabase: SupabaseClient,
  recipeId: string,
  options: { model?: string | null; style?: string; client?: GoogleGenAI; force?: boolean } = {},
): Promise<{ outcome: IllustrateOutcome; error?: string; sketch_url?: string; image_url?: string | null }> {
  try {
    const model = options.model === undefined ? await readSketchModel(supabase) : options.model;
    if (!model) return { outcome: 'off' };

    let { data: recipe, error } = await supabase.from('recipes').select(SKETCH_COLUMNS).eq('id', recipeId).maybeSingle();
    if (error && /sketch_ingredients/.test(error.message ?? '')) {
      // The minutes after a deploy, before the migration job has run (0091):
      // draw the dish without anything beside it.
      ({ data: recipe, error } = await supabase.from('recipes').select(SKETCH_COLUMNS.replace(', sketch_ingredients', '')).eq('id', recipeId).maybeSingle());
    }
    if (error) throw error;
    if (!recipe) return { outcome: 'missing' };
    const row = recipe as SketchRow;
    if (row.sketch_url && !options.force) return { outcome: 'has-sketch' };
    if (!row.dish_look?.trim()) return { outcome: 'no-look' };

    if (!options.force && row.image_url?.trim() && row.cover_shows_dish !== false) {
      if (row.cover_shows_dish === true) return { outcome: 'cover-shows-dish' };
      // A picture from a web page is the site's photo of the dish; only our
      // own uploads can be a page of a book or a handwritten card.
      const shows = isOwnPhotoUrl(row.image_url, process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL)
        ? await coverShowsDish(supabase, {
          recipeId,
          imageUrl: row.image_url,
          model: modelFor(await getSettings(supabase), 'tag'),
          userId: row.user_id,
          client: options.client,
        })
        : true;
      await supabase.from('recipes').update({ cover_shows_dish: shows }).eq('id', recipeId);
      if (shows) return { outcome: 'cover-shows-dish' };
    }
    // The drawing may take the cover's place on screen; the cover itself must
    // stay visible in the gallery, where nearly every own photo already is.
    if (row.image_url?.trim() && row.image_url !== row.sketch_url) {
      await keepCoverInGallery(supabase, { id: row.id, user_id: row.user_id, image_url: row.image_url });
    }

    const style = options.style ?? await readSketchStyle(supabase);
    const drawing = await drawDish(supabase, { recipeId, dishLook: row.dish_look, ingredients: row.sketch_ingredients, style, model, userId: row.user_id, client: options.client });
    const { image_url } = await storeDrawing(supabase, row, drawing);
    return { outcome: 'drawn', sketch_url: drawing.url, image_url };
  } catch (err) {
    captureException(err);
    return { outcome: 'failed', error: err instanceof Error ? err.message : String(err) };
  }
}
