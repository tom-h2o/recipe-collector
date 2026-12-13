import { randomUUID } from 'node:crypto';
import type { GoogleGenAI } from '@google/genai';
import type { SupabaseClient } from '@supabase/supabase-js';
import { callWithRetry, getGeminiClient, insertGeminiLog } from './gemini.js';
import { getSettings, modelFor, resolveApiKey } from './supabase.js';
import { captureException } from './sentry.js';
import { writeScene, writeSurprise } from './scenes.js';
import { queueStyles } from './pictureBatch.js';
import { coverShowsDish, keepCoverInGallery, pictureFromAnswer, readSketchModel } from './sketch.js';
import { isOwnPhotoUrl } from '../../shared/photoUrl.js';
import {
  DEFAULT_SKETCH_STYLE, PICTURE_STYLE_IDS, isPictureStyle, legacySetting, picturePrompt, surpriseTail, variantFor,
  type PictureStyleId,
} from '../../shared/sketchPrompt.js';

/**
 * Painting a scene (migration 0093): write a scene, paint one style of it now,
 * store it as a scene_pictures row. The other styles are queued for Gemini's
 * Batch mode (pictureBatch.ts). Nothing here takes from the allowance: the
 * route that a person's tap reaches does, and the save and the admin's
 * backfill take nothing. Every image call leaves one gemini_logs row.
 */

const BUCKET = 'recipe-images';
/** Within the function's time; a picture has taken 10–30 s in Google's examples. */
const PAINT_DEADLINE_MS = 120_000;

/** The image settings every picture call uses: the one paint-now call and the batch. */
export const IMAGE_CONFIG = { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: '4:3', imageSize: '1K' } } as const;

export type SceneRow = { id: string; recipe_id: string; scene: string; direction: string | null; kind: 'scene' | 'legacy' };

export type ScenePicture = {
  id: string;
  scene_id: string;
  style: string;
  variant: string | null;
  url: string;
  storage_path: string;
  prompt: string;
  created_at: string;
  created_by: string | null;
};

function extensionFor(mimeType: string): string {
  if (mimeType === 'image/jpeg') return 'jpg';
  if (mimeType === 'image/webp') return 'webp';
  return 'png';
}

/** The prompt for one style of a scene, and the variant it uses (none for Surprise me, which is written per scene). */
export async function promptFor(
  supabase: SupabaseClient,
  scene: SceneRow,
  style: PictureStyleId,
  variant?: string | null,
  userId?: string | null,
): Promise<{ prompt: string; variant: string | null }> {
  const { data, error } = await supabase.from('recipes').select('title, dish_look, sketch_ingredients').eq('id', scene.recipe_id).maybeSingle();
  if (error) throw error;
  const row = data as { title?: string; dish_look?: string | null; sketch_ingredients?: string[] | null } | null;
  const dishLook = row?.dish_look?.trim() ?? '';

  if (style === 'surprise') {
    const text = await writeSurprise(supabase, {
      recipeId: scene.recipe_id,
      title: row?.title ?? '',
      dishLook,
      direction: scene.direction ?? '',
      userId: userId ?? null,
    });
    return { prompt: `${text.trim()}\n\n${surpriseTail()}`, variant: null };
  }

  const chosen = variant ?? variantFor(style, scene.id);
  const prompt = picturePrompt({
    style,
    variant: chosen,
    scene: scene.kind === 'legacy' ? legacySetting(scene.recipe_id) : scene.scene,
    dishLook,
    ingredients: row?.sketch_ingredients,
  });
  return { prompt, variant: chosen };
}

/** Stores a picture's file and its scene_pictures row; sets the asker's choices where asked. */
export async function storePicture(
  supabase: SupabaseClient,
  input: {
    scene: SceneRow;
    style: string;
    variant: string | null;
    prompt: string;
    picture: { bytes: Uint8Array; mimeType: string };
    userId: string | null;
    chooseFor?: string | null;
    pick?: boolean;
  },
): Promise<ScenePicture> {
  const { scene } = input;
  // The style is in the file's name, so any picture's address says how it was made.
  const path = `sketches/${scene.recipe_id}-${input.style}-${randomUUID().slice(0, 8)}.${extensionFor(input.picture.mimeType)}`;
  const { error: uploadError } = await supabase.storage.from(BUCKET).upload(path, input.picture.bytes, { contentType: input.picture.mimeType, upsert: false });
  if (uploadError) throw new Error(`The picture could not be stored: ${uploadError.message}`);
  const url = supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;

  const { data: earlier, error: earlierError } = await supabase.from('scene_pictures').select('id').eq('scene_id', scene.id).limit(1);
  if (earlierError) throw earlierError;
  const first = (earlier ?? []).length === 0;

  const { data, error } = await supabase.from('scene_pictures').insert({
    scene_id: scene.id,
    style: input.style,
    variant: input.variant,
    url,
    storage_path: path,
    prompt: input.prompt,
    created_by: input.userId,
  }).select().single();
  if (error) {
    // No row: the file would be one nothing names.
    await supabase.storage.from(BUCKET).remove([path]);
    throw error;
  }
  const picture = data as ScenePicture;

  if (input.chooseFor && first) {
    const { error: chooseError } = await supabase.from('recipe_picture_choices')
      .upsert({ user_id: input.chooseFor, recipe_id: scene.recipe_id, scene_id: scene.id }, { onConflict: 'user_id,recipe_id' });
    if (chooseError) throw chooseError;
  }
  if (input.chooseFor && input.pick) {
    const { error: pickError } = await supabase.from('scene_picture_choices')
      .upsert({ user_id: input.chooseFor, scene_id: scene.id, style: input.style, picture_id: picture.id }, { onConflict: 'user_id,scene_id,style' });
    if (pickError) throw pickError;
  }
  return picture;
}

/** Paints one style of a scene with the image model and stores it. Throws on failure; logs one row either way. */
export async function paintNow(
  supabase: SupabaseClient,
  input: {
    scene: SceneRow; style: PictureStyleId; variant?: string | null; model: string; userId: string | null; client?: GoogleGenAI;
    /** A person's tap: their scene choice (on the scene's first picture) and, with `pick`, their picture of this style. */
    chooseFor?: string | null; pick?: boolean;
  },
): Promise<ScenePicture> {
  const { prompt, variant } = await promptFor(supabase, input.scene, input.style, input.variant, input.userId);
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
        config: { ...IMAGE_CONFIG, responseModalities: [...IMAGE_CONFIG.responseModalities] },
      }),
      { deadlineMs: PAINT_DEADLINE_MS, onAttempt: () => { attempts += 1; } },
    );
    modelVersion = value.modelVersion;
    const picture = pictureFromAnswer(value);
    output = `${picture.mimeType}, ${Math.round(picture.bytes.length / 1024)} KB`;
    return await storePicture(supabase, {
      scene: input.scene, style: input.style, variant, prompt, picture, userId: input.userId, chooseFor: input.chooseFor, pick: input.pick,
    });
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
      recipe_id: input.scene.recipe_id,
      user_id: input.userId,
    });
  }
}

/**
 * The sequence both the automatic first scene and a person's New scene follow:
 * write a scene, store it, paint one style now, then queue the other styles.
 * A failure before the picture exists deletes the empty scene and throws, so
 * no scene without pictures stays behind. `createdBy` is whose scene it is
 * (null: the owner's default, for the automatic one). The bridge, the
 * recipe's own `sketch_url` that the public link falls back on, is written
 * only when `bridge` is true: only the owner's painting may become it.
 * `paint` is injectable for the route's tests.
 */
export async function createScene(
  supabase: SupabaseClient,
  input: {
    recipe: { id: string; title: string; dish_look: string; sketch_ingredients?: string[] | null };
    avoid?: string | null;
    createdBy: string | null;
    style: PictureStyleId;
    model: string;
    userId: string | null;
    chooseFor?: string | null;
    bridge: boolean;
    client?: GoogleGenAI;
    paint?: typeof paintNow;
  },
): Promise<{ scene: SceneRow; picture: ScenePicture }> {
  const { recipe } = input;
  let sceneId: string | null = null;
  let scene: SceneRow;
  let picture: ScenePicture;
  try {
    const written = await writeScene(supabase, {
      recipeId: recipe.id,
      title: recipe.title,
      dishLook: recipe.dish_look,
      ingredients: recipe.sketch_ingredients ?? null,
      avoid: input.avoid,
      userId: input.userId,
    });
    const { data, error } = await supabase.from('recipe_scenes').insert({
      recipe_id: recipe.id,
      scene: written.scene,
      title_en: written.title_en,
      title_de: written.title_de,
      direction: written.direction,
      kind: 'scene',
      created_by: input.createdBy,
    }).select().single();
    if (error) throw error;
    scene = data as SceneRow;
    sceneId = scene.id;
    picture = await (input.paint ?? paintNow)(supabase, {
      scene, style: input.style, model: input.model, userId: input.userId, client: input.client, chooseFor: input.chooseFor,
    });
  } catch (err) {
    if (sceneId) await supabase.from('recipe_scenes').delete().eq('id', sceneId);
    throw err;
  }

  if (input.bridge) {
    const { error: bridgeError } = await supabase.from('recipes').update({ sketch_url: picture.url }).eq('id', recipe.id).is('sketch_url', null);
    if (bridgeError) console.warn('Could not set recipes.sketch_url:', bridgeError.message);
  }
  try {
    await queueStyles(supabase, { scene, styles: PICTURE_STYLE_IDS.filter((s) => s !== input.style), model: input.model, userId: input.userId, client: input.client });
  } catch (err) {
    // The picture is made; the other styles can be queued again later.
    captureException(err);
  }
  return { scene, picture };
}

export type FirstSceneOutcome = 'painted' | 'off' | 'missing' | 'has-scene' | 'no-look' | 'cover-shows-dish' | 'failed';

/** The recipe columns a first scene depends on. */
const FIRST_SCENE_COLUMNS = 'id, user_id, title, image_url, cover_shows_dish, sketch_url, dish_look, sketch_ingredients';

type RecipeRow = {
  id: string; user_id: string | null; title: string; image_url: string | null; cover_shows_dish: boolean | null;
  sketch_url: string | null; dish_look: string | null; sketch_ingredients?: string[] | null;
};

/** The owner's own style, as picture_view() decides it (the one place that rule lives). */
async function ownStyleOf(supabase: SupabaseClient, recipeId: string, ownerId: string | null): Promise<PictureStyleId> {
  if (!ownerId) return DEFAULT_SKETCH_STYLE;
  try {
    const { data, error } = await supabase.rpc('picture_view', { p_recipe: recipeId, p_viewer: ownerId });
    if (error) return DEFAULT_SKETCH_STYLE;
    const own = (data as { own_style?: unknown } | null)?.own_style;
    return isPictureStyle(own) ? own : DEFAULT_SKETCH_STYLE;
  } catch {
    return DEFAULT_SKETCH_STYLE;
  }
}

/**
 * Gives a recipe its first scene if it needs one and pictures are on: writes
 * the scene, paints the owner's own style now and queues the other styles.
 * Never throws: it runs after a save (in the background) and in the admin's
 * backfill, and a failure there must not undo anything; the recipe keeps its
 * picture. A recipe with any scene (an earlier drawing included) is left alone.
 * `model` skips reading the setting.
 */
export async function firstScene(
  supabase: SupabaseClient,
  recipeId: string,
  options: { model?: string | null; client?: GoogleGenAI } = {},
): Promise<{ outcome: FirstSceneOutcome; error?: string; url?: string; image_url?: string | null }> {
  try {
    const model = options.model === undefined ? await readSketchModel(supabase) : options.model;
    if (!model) return { outcome: 'off' };

    const { data: recipe, error } = await supabase.from('recipes').select(FIRST_SCENE_COLUMNS).eq('id', recipeId).maybeSingle();
    if (error) throw error;
    if (!recipe) return { outcome: 'missing' };
    const row = recipe as unknown as RecipeRow;

    // Any scene counts, an earlier drawing's included: those recipes get new
    // scenes from the admin's backfill, not a paid repaint on every save.
    const { data: scenes, error: scenesError } = await supabase.from('recipe_scenes').select('id').eq('recipe_id', recipeId).limit(1);
    if (scenesError) throw scenesError;
    if ((scenes ?? []).length > 0) return { outcome: 'has-scene' };
    if (!row.dish_look?.trim()) return { outcome: 'no-look' };

    if (row.image_url?.trim() && row.cover_shows_dish !== false) {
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
    // The picture may take the cover's place on screen; the cover itself must
    // stay visible in the gallery, where nearly every own photo already is.
    if (row.image_url?.trim()) {
      await keepCoverInGallery(supabase, { id: row.id, user_id: row.user_id, image_url: row.image_url });
    }

    const style = await ownStyleOf(supabase, recipeId, row.user_id);
    // Automatic, not a person's tap: created_by stays null (the owner's default).
    const { picture } = await createScene(supabase, {
      recipe: { id: recipeId, title: row.title, dish_look: row.dish_look, sketch_ingredients: row.sketch_ingredients },
      createdBy: null, style, model, userId: null, bridge: true, client: options.client,
    });
    return { outcome: 'painted', url: picture.url, image_url: row.image_url };
  } catch (err) {
    captureException(err);
    return { outcome: 'failed', error: err instanceof Error ? err.message : String(err) };
  }
}
