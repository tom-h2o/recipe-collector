import type { GoogleGenAI } from '@google/genai';
import type { SupabaseClient } from '@supabase/supabase-js';
import { isAdminUser, userCanReadRecipe, userOwnsRecipe } from './supabase.js';
import { checkRateLimit } from './rateLimit.js';
import { DailyLimitError } from './enrich.js';
import { readSketchModel } from './sketch.js';
import { paintNow, createScene, type SceneRow, type ScenePicture } from './painting.js';
import { queueStyles, collectBatches } from './pictureBatch.js';
import { sceneNeeds, type JobState } from './styleNeeds.js';
import { removeUnusedFiles } from './recipeFiles.js';
import { captureException } from './sentry.js';
import { DEFAULT_SKETCH_STYLE, PICTURE_STYLES, isPictureStyle, variantFor, type PictureStyleId } from '../../shared/sketchPrompt.js';
import { PICTURE_BUCKET, PICTURE_DAILY_LIMIT } from '../../shared/usage.js';

/**
 * What a person's taps do to a recipe's pictures (migration 0093): a new scene,
 * a style painted again, a scene chosen, pictures deleted, batches collected.
 * One function per action; api/account.ts only routes. In every action that
 * paints, the checks come in one order and a unit of the allowance is taken
 * only when a picture will really be painted or queued: Zod (400, in the
 * route) → may read (403) → pictures on (409) → something to do (404/422) →
 * the day's paintings, when one is painted now (429) → the allowance (429) →
 * the AI. Every answer carries `view`, the caller's
 * picture_view, read with the service key (my_picture_view reads auth.uid(),
 * which is null here).
 */

export class PictureActionError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const COULD_NOT_PAINT = 'The picture could not be created. The recipe stays as it was.';
export const ONCE_PER_SCENE = 'This style is painted once per scene. A new scene paints it again.';
export const EARLIER_SCENE = 'An earlier picture cannot be painted in other styles. Make a new scene.';
const NO_LOOK = 'This recipe has no description of the dish yet. Regenerate its tags first.';

export type PictureView = {
  scene_id: string | null; style: string | null; wanted_style: string | null; own_style: string | null;
  recipe_style: string | null; picture_id: string | null; url: string | null; variant: string | null;
  shown: Record<string, string> | null; painting_over_photo: boolean | null;
} | null;

type Options = { client?: GoogleGenAI };

async function viewOf(supabase: SupabaseClient, recipeId: string, viewer: string): Promise<PictureView> {
  const { data, error } = await supabase.rpc('picture_view', { p_recipe: recipeId, p_viewer: viewer });
  if (error) throw error;
  return (data ?? null) as PictureView;
}

async function mustRead(supabase: SupabaseClient, recipeId: string, userId: string) {
  if (!await userCanReadRecipe(supabase, recipeId, userId)) throw new PictureActionError(403, 'Forbidden');
}

async function mustHaveModel(supabase: SupabaseClient): Promise<string> {
  const model = await readSketchModel(supabase);
  if (!model) throw new PictureActionError(409, 'Pictures are not switched on.');
  return model;
}

async function mustHaveLook(supabase: SupabaseClient, recipeId: string) {
  const { data, error } = await supabase.from('recipes').select('user_id, title, dish_look, sketch_ingredients, tags, image_url, cover_shows_dish').eq('id', recipeId).maybeSingle();
  if (error) throw error;
  const row = data as { user_id: string | null; cover_shows_dish: boolean | null; title: string; dish_look: string | null; sketch_ingredients: string[] | null; tags?: string[] | null; image_url: string | null } | null;
  if (!row) throw new PictureActionError(404, 'Not found');
  if (!row.dish_look?.trim()) throw new PictureActionError(422, NO_LOOK);
  return { ...row, dish_look: row.dish_look };
}

/**
 * One unit of the allowance, and first one of the day's paintings when a
 * picture is painted now. Paintings first: a person at their twenty keeps
 * their allowance for everything else instead of losing a unit per refused tap.
 */
async function mustTakeUnit(supabase: SupabaseClient, userId: string, { paints }: { paints: boolean }) {
  if (paints) {
    const pictures = await checkRateLimit(supabase, userId, { endpoint: PICTURE_BUCKET, limit: PICTURE_DAILY_LIMIT });
    if (!pictures.allowed) {
      throw new PictureActionError(429, `You have had ${pictures.limit} pictures painted today, the most for one day. More tomorrow.`);
    }
  }
  const rl = await checkRateLimit(supabase, userId);
  if (!rl.allowed) throw new PictureActionError(429, new DailyLimitError(rl.limit).message);
}

async function sceneOf(supabase: SupabaseClient, recipeId: string, sceneId: string): Promise<SceneRow> {
  const { data, error } = await supabase.from('recipe_scenes').select('id, recipe_id, scene, direction, kind').eq('id', sceneId).eq('recipe_id', recipeId).maybeSingle();
  if (error) throw error;
  if (!data) throw new PictureActionError(404, 'Not found');
  return data as SceneRow;
}

async function stylesOf(supabase: SupabaseClient, sceneId: string): Promise<Set<string>> {
  const { data, error } = await supabase.from('scene_pictures').select('style').eq('scene_id', sceneId);
  if (error) throw error;
  return new Set(((data ?? []) as { style: string }[]).map((p) => p.style));
}

/**
 * Styles that need a new job (styleNeeds.ts): no picture in the scene, no job
 * waiting, and no failed job that the next batch sends again anyway. Read
 * right before queueing.
 */
async function stylesToQueue(supabase: SupabaseClient, sceneId: string, except: string[] = []): Promise<PictureStyleId[]> {
  const have = await stylesOf(supabase, sceneId);
  const { data, error } = await supabase.from('picture_jobs').select('style, status, tries').eq('scene_id', sceneId);
  if (error) throw error;
  const { fresh } = sceneNeeds(have, (data ?? []) as JobState[]);
  return fresh.filter((s) => !except.includes(s));
}

function wantedStyleOf(view: PictureView): PictureStyleId {
  return isPictureStyle(view?.wanted_style) ? view!.wanted_style as PictureStyleId : DEFAULT_SKETCH_STYLE;
}

async function queueMissing(supabase: SupabaseClient, scene: SceneRow, model: string, userId: string, except: string[], options: Options) {
  try {
    const styles = await stylesToQueue(supabase, scene.id, except);
    if (styles.length > 0) await queueStyles(supabase, { scene, styles, model, userId, client: options.client });
  } catch (err) {
    // The picture is made; the other styles can be queued again later.
    captureException(err);
  }
}

/** New scene (and Create a picture, for a recipe with no scene yet). */
export async function newScene(
  supabase: SupabaseClient,
  input: { recipeId: string; userId: string },
  options: Options = {},
): Promise<{ view: PictureView; picture: ScenePicture; imageUrl: string | null }> {
  const { recipeId, userId } = input;
  await mustRead(supabase, recipeId, userId);
  const model = await mustHaveModel(supabase);
  const recipe = await mustHaveLook(supabase, recipeId);
  const before = await viewOf(supabase, recipeId, userId);
  await mustTakeUnit(supabase, userId, { paints: true });

  let avoid: string | null = null;
  if (before?.scene_id) {
    const { data } = await supabase.from('recipe_scenes').select('direction').eq('id', before.scene_id).maybeSingle();
    avoid = (data as { direction: string | null } | null)?.direction ?? null;
  }
  const style = wantedStyleOf(before);
  let created: Awaited<ReturnType<typeof createScene>>;
  try {
    created = await createScene(supabase, {
      recipe: { id: recipeId, title: recipe.title, dish_look: recipe.dish_look, sketch_ingredients: recipe.sketch_ingredients, tags: recipe.tags },
      avoid, createdBy: userId, style, model, userId, chooseFor: userId,
      client: options.client, paint: paintNow,
    });
  } catch (err) {
    captureException(err);
    throw new PictureActionError(502, COULD_NOT_PAINT);
  }

  // The picture exists: a failure reading the answer is a 500, not "could not be created".
  // The cover as it is now: a browser on the previous build writes it back.
  const { data: now } = await supabase.from('recipes').select('image_url').eq('id', recipeId).maybeSingle();
  return {
    view: await viewOf(supabase, recipeId, userId),
    picture: created.picture,
    imageUrl: (now as { image_url: string | null } | null)?.image_url ?? recipe.image_url ?? null,
  };
}

/** One style of a scene painted again, with the variant given. */
export async function repaint(
  supabase: SupabaseClient,
  input: { recipeId: string; sceneId: string; style: PictureStyleId; variant?: string; userId: string },
  options: Options = {},
): Promise<{ view: PictureView }> {
  const { recipeId, userId } = input;
  await mustRead(supabase, recipeId, userId);
  const scene = await sceneOf(supabase, recipeId, input.sceneId);
  // A style is painted once per scene; only Creative may be painted again. Checked before anything is spent.
  if (scene.kind === 'legacy') throw new PictureActionError(422, EARLIER_SCENE);
  if (input.style !== 'surprise') {
    const hasVariants = !!PICTURE_STYLES.find((st) => st.id === input.style)?.variants?.length;
    const variant = hasVariants ? input.variant ?? variantFor(input.style, scene.id) : null;
    const { data, error } = await supabase.from('scene_pictures').select('variant').eq('scene_id', scene.id).eq('style', input.style);
    if (error) throw error;
    const painted = ((data ?? []) as { variant: string | null }[]).some((p) => (p.variant ?? null) === variant);
    if (painted) throw new PictureActionError(409, ONCE_PER_SCENE);
  }
  const model = await mustHaveModel(supabase);
  await mustHaveLook(supabase, recipeId);
  await mustTakeUnit(supabase, userId, { paints: true });
  try {
    await paintNow(supabase, {
      scene, style: input.style, variant: input.variant ?? null, model, userId, client: options.client, chooseFor: userId, pick: true,
    });
  } catch (err) {
    captureException(err);
    throw new PictureActionError(502, COULD_NOT_PAINT);
  }
  return { view: await viewOf(supabase, recipeId, userId) };
}

/**
 * The caller sees this scene from now on, in their own style. Switching never
 * paints: a style the scene lacks shows another picture of it (the gap rule in
 * picture_view). A scene of today's kind that lacks styles gets them queued for
 * Batch mode when pictures are on, the recipe has a look and the allowance
 * allows; any refusal only skips the queueing. An earlier scene is left as it is.
 */
export async function chooseScene(
  supabase: SupabaseClient,
  input: { recipeId: string; sceneId: string; userId: string },
  options: Options = {},
): Promise<{ view: PictureView }> {
  const { recipeId, userId } = input;
  await mustRead(supabase, recipeId, userId);
  const scene = await sceneOf(supabase, recipeId, input.sceneId);
  const have = await stylesOf(supabase, scene.id);
  if (have.size === 0) throw new PictureActionError(422, 'This scene has no picture yet.');

  if (scene.kind !== 'legacy' && (await stylesToQueue(supabase, scene.id)).length > 0) {
    try {
      const model = await mustHaveModel(supabase);
      await mustHaveLook(supabase, recipeId);
      await mustTakeUnit(supabase, userId, { paints: false });
      await queueMissing(supabase, scene, model, userId, [], options);
    } catch (err) {
      if (!(err instanceof PictureActionError) || ![409, 422, 429].includes(err.status)) throw err;
    }
  }

  const { data, error } = await supabase.from('recipe_picture_choices')
    .upsert({ user_id: userId, recipe_id: recipeId, scene_id: scene.id }, { onConflict: 'user_id,recipe_id' }).select();
  if (error) throw error;
  if (!data?.length) throw new PictureActionError(403, 'Forbidden');
  return { view: await viewOf(supabase, recipeId, userId) };
}

/** Owner only. Never what anyone sees; a scene stays even when its last picture goes. */
export async function deletePictures(
  supabase: SupabaseClient,
  input: { recipeId: string; sceneId: string; pictureId?: string; userId: string },
): Promise<{ view: PictureView; removedFiles: number }> {
  const { recipeId, sceneId, pictureId, userId } = input;
  if (!await userOwnsRecipe(supabase, recipeId, userId)) throw new PictureActionError(403, 'Forbidden');
  await sceneOf(supabase, recipeId, sceneId);

  const { data: rows, error } = await supabase.from('scene_pictures').select('id, storage_path').eq('scene_id', sceneId);
  if (error) throw error;
  const pictures = (rows ?? []) as { id: string; storage_path: string | null }[];
  const doomed = pictureId ? pictures.filter((p) => p.id === pictureId) : pictures;
  if (pictureId && doomed.length === 0) throw new PictureActionError(404, 'Not found');

  const own = await viewOf(supabase, recipeId, userId);
  const { data: recipeRow, error: recipeError } = await supabase.from('recipes').select('image_url, cover_shows_dish').eq('id', recipeId).maybeSingle();
  if (recipeError) throw recipeError;
  const photo = recipeRow as { image_url: string | null; cover_shows_dish: boolean | null } | null;
  // The owner uses a painting only where it is on screen (the same rule as pictures_in_use):
  // a recipe whose photo shows the dish keeps the photo, so a mistaken Create a picture can be undone.
  const paintingShown = own?.painting_over_photo === true || !photo?.image_url?.trim() || photo?.cover_shows_dish === false;
  const ownUses = !paintingShown ? false : pictureId
    ? own?.picture_id === pictureId || Object.values(own?.shown ?? {}).includes(pictureId)
    : own?.scene_id === sceneId;
  if (ownUses) throw new PictureActionError(409, 'This is what you see. Choose another one first.');

  const { data: used, error: usedError } = await supabase.rpc('pictures_in_use', { p_recipe: recipeId });
  if (usedError) throw usedError;
  const inUse = ((used ?? []) as { scene_id: string; picture_id: string }[])
    .some((u) => pictureId ? u.picture_id === pictureId : u.scene_id === sceneId);
  if (inUse) throw new PictureActionError(409, 'Someone else shows this.');

  const query = pictureId
    ? supabase.from('scene_pictures').delete().eq('id', pictureId).eq('scene_id', sceneId)
    : supabase.from('recipe_scenes').delete().eq('id', sceneId).eq('recipe_id', recipeId);
  const { error: deleteError } = await query;
  if (deleteError) throw deleteError;

  const paths = doomed.map((p) => p.storage_path).filter((p): p is string => !!p);
  const removed = await removeUnusedFiles(supabase, paths);
  return { view: await viewOf(supabase, recipeId, userId), removedFiles: removed.length };
}

/** Collects finished batches for one recipe (any reader), or everything (the admin). No unit. */
export async function collectPictures(
  supabase: SupabaseClient,
  input: { recipeId?: string; userId: string },
  options: Options = {},
): Promise<{ done: number; failed: number; waiting: number; view?: PictureView }> {
  const { recipeId, userId } = input;
  if (recipeId) {
    await mustRead(supabase, recipeId, userId);
    const totals = await collectBatches(supabase, { recipeId, client: options.client });
    return { ...totals, view: await viewOf(supabase, recipeId, userId) };
  }
  if (!await isAdminUser(supabase, userId)) throw new PictureActionError(403, 'Forbidden');
  return await collectBatches(supabase, { client: options.client });
}
