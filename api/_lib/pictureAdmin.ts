import type { GoogleGenAI } from '@google/genai';
import type { SupabaseClient } from '@supabase/supabase-js';
import { writeScene } from './scenes.js';
import { MAX_TRIES, queueStyles } from './pictureBatch.js';
import type { SceneRow } from './painting.js';
import { captureException } from './sentry.js';
import { PICTURE_STYLE_IDS, type PictureStyleId } from '../../shared/sketchPrompt.js';

/**
 * The admin's side of the pictures (migration 0093): what the backfill in
 * Admin → System still has to do, one step of it, and a recipe's scenes with
 * the prompt of every picture for Admin → Recipes.
 *
 * The backfill paints nothing at once. A recipe that shows a painting (the
 * owner chose it over the photo, or there is no photo of the dish) and has no
 * scene of its own gets one, written by one text call, and all seven styles of
 * it go to Gemini's Batch mode; the card's Collect, its opening and the daily
 * schedule bring the pictures in. A scene somebody sees that lacks a style (a
 * style added later, or a picture that failed MAX_TRIES times) has that style
 * queued. An earlier drawing (kind `legacy`) is not given new styles: it is
 * seen only until the new scene has a picture. Nothing here takes from
 * anyone's allowance, and every AI call leaves its own gemini_logs row where
 * it is made (scenes.ts). The scenes are the owner's default: created_by,
 * choose_for and the log rows' user all stay null.
 *
 * Counted from rows read in pages of PAGE, never from one request: the API
 * stops at 1000 rows without saying so.
 */

const PAGE = 1000;
/** Ids per `in (…)` filter, to keep the address of a request short. */
const IDS_PER_REQUEST = 100;
/** pictures_in_use() calls at a time. */
const VIEWS_AT_ONCE = 10;

export const BACKFILL_LIMIT = { default: 5, max: 10 } as const;

/** The minutes after a deploy, before the migration job has made the tables. */
export class PicturesNotReadyError extends Error {
  constructor() {
    super('Pictures need the latest database migration. Try again in a few minutes.');
    this.name = 'PicturesNotReadyError';
  }
}

type DbError = { message?: string; code?: string };

function fail(error: DbError): never {
  const missing = ['42P01', '42703', '42883', 'PGRST202', 'PGRST204', 'PGRST205'].includes(error.code ?? '')
    || /recipe_scenes|scene_pictures|picture_jobs|pictures_in_use|painting_over_photo/.test(error.message ?? '');
  if (missing) throw new PicturesNotReadyError();
  throw error;
}

async function readAll<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: DbError | null }>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) fail(error);
    const got = (data ?? []) as T[];
    rows.push(...got);
    if (got.length < PAGE) return rows;
  }
}

function inGroups<T>(items: T[], size: number): T[][] {
  const groups: T[][] = [];
  for (let i = 0; i < items.length; i += size) groups.push(items.slice(i, i + size));
  return groups;
}

const messageOf = (err: unknown) => (err instanceof Error ? err.message : String(err)).slice(0, 500) || 'Unknown error';

type RecipeRow = {
  id: string; title: string; created_at: string; image_url: string | null; cover_shows_dish: boolean | null;
  dish_look: string | null; sketch_ingredients: string[] | null; painting_over_photo: boolean | null;
};

/** `painting_over_photo` is computed (0093); with the service key it answers for the owner. */
const RECIPE_COLUMNS = 'id, title, created_at, image_url, cover_shows_dish, dish_look, sketch_ingredients, painting_over_photo';

/** The rule pictures_in_use() uses: no cover, or a cover that is not the dish. */
const noPhotoOfDish = (r: RecipeRow) => !r.image_url?.trim() || r.cover_shows_dish === false;

export interface Candidate { id: string; title: string; dish_look: string; sketch_ingredients: string[] | null }
export interface MissingScene { scene: SceneRow; title: string; styles: PictureStyleId[] }

/** What the backfill has left, without what this run skips (recipe ids and scene ids). */
async function readWork(supabase: SupabaseClient, skip: ReadonlySet<string>): Promise<{ candidates: Candidate[]; missing: MissingScene[] }> {
  const [recipes, scenes] = await Promise.all([
    readAll<RecipeRow>((a, b) => supabase.from('recipes').select(RECIPE_COLUMNS)
      .order('created_at', { ascending: true }).order('id', { ascending: true }).range(a, b)),
    readAll<SceneRow>((a, b) => supabase.from('recipe_scenes').select('id, recipe_id, scene, direction, kind')
      .order('id', { ascending: true }).range(a, b)),
  ]);
  const byId = new Map(recipes.map((r) => [r.id, r]));
  const own = scenes.filter((s) => s.kind === 'scene');
  const withScene = new Set(own.map((s) => s.recipe_id));

  const candidates = recipes
    .filter((r) => !withScene.has(r.id) && !skip.has(r.id) && !!r.dish_look?.trim() && (r.painting_over_photo === true || noPhotoOfDish(r)))
    .sort((x, y) => x.created_at.localeCompare(y.created_at) || x.id.localeCompare(y.id))
    .map((r) => ({ id: r.id, title: r.title, dish_look: r.dish_look!.trim(), sketch_ingredients: r.sketch_ingredients ?? null }));

  // The scenes somebody sees: the owner's, and any a connected account chose.
  const seen = new Set<string>();
  for (const group of inGroups([...new Set(own.filter((s) => !skip.has(s.id)).map((s) => s.recipe_id))], VIEWS_AT_ONCE)) {
    const answers = await Promise.all(group.map((recipeId) => supabase.rpc('pictures_in_use', { p_recipe: recipeId })));
    for (const { data, error } of answers) {
      if (error) fail(error);
      for (const row of (data ?? []) as { scene_id: string }[]) seen.add(row.scene_id);
    }
  }
  const seenScenes = own.filter((s) => seen.has(s.id) && !skip.has(s.id));

  // A style is there when it has a picture or a job still to come: waiting,
  // or failed and sent again with the next batch.
  const present = new Map<string, Set<string>>();
  const mark = (sceneId: string, style: string) => present.set(sceneId, (present.get(sceneId) ?? new Set()).add(style));
  for (const group of inGroups(seenScenes.map((s) => s.id), IDS_PER_REQUEST)) {
    const [pictures, jobs] = await Promise.all([
      readAll<{ scene_id: string; style: string }>((a, b) => supabase.from('scene_pictures').select('id, scene_id, style')
        .in('scene_id', group).order('id', { ascending: true }).range(a, b)),
      readAll<{ scene_id: string; style: string; status: string; tries: number }>((a, b) => supabase.from('picture_jobs')
        .select('id, scene_id, style, status, tries').in('scene_id', group).order('id', { ascending: true }).range(a, b)),
    ]);
    for (const p of pictures) mark(p.scene_id, p.style);
    for (const j of jobs) if (j.status === 'waiting' || (j.status === 'failed' && j.tries < MAX_TRIES)) mark(j.scene_id, j.style);
  }
  const missing = seenScenes
    .map((scene) => ({
      scene,
      title: byId.get(scene.recipe_id)?.title ?? '',
      styles: PICTURE_STYLE_IDS.filter((style) => !present.get(scene.id)?.has(style)),
    }))
    .filter((m) => m.styles.length > 0);

  return { candidates, missing };
}

async function countJobs(supabase: SupabaseClient, status: 'waiting' | 'failed'): Promise<number> {
  const { count, error } = await supabase.from('picture_jobs').select('id', { count: 'exact', head: true }).eq('status', status);
  if (error) fail(error);
  return count ?? 0;
}

/** The card's numbers. Reads only; no AI call. */
export async function pictureCounts(supabase: SupabaseClient): Promise<{ candidates: number; missing: number; waiting: number; failed: number }> {
  const [work, waiting, failed] = await Promise.all([readWork(supabase, new Set()), countJobs(supabase, 'waiting'), countJobs(supabase, 'failed')]);
  return { candidates: work.candidates.length, missing: work.missing.length, waiting, failed };
}

export interface BackfillResult {
  /** The recipe's id for a new scene, the scene's id for styles it lacked. */
  id: string;
  title: string;
  outcome: 'queued' | 'failed';
  error?: string;
}

/** Writes a scene for a recipe and stores it as the owner's default. */
async function writeOwnersScene(supabase: SupabaseClient, recipe: Candidate): Promise<SceneRow> {
  const written = await writeScene(supabase, {
    recipeId: recipe.id,
    title: recipe.title,
    dishLook: recipe.dish_look,
    ingredients: recipe.sketch_ingredients,
    userId: null,
  });
  const { data, error } = await supabase.from('recipe_scenes').insert({
    recipe_id: recipe.id,
    scene: written.scene,
    title_en: written.title_en,
    title_de: written.title_de,
    direction: written.direction,
    kind: 'scene',
    created_by: null,
  }).select().single();
  if (error) throw error;
  return data as SceneRow;
}

/**
 * Queues styles of a scene. A refused batch leaves its jobs failed, to be sent
 * again with the next one; a new scene with no job at all (no prompt could be
 * made) is deleted, so the recipe stays a candidate.
 */
async function queueScene(
  supabase: SupabaseClient,
  scene: SceneRow,
  styles: readonly PictureStyleId[],
  input: { model: string; client?: GoogleGenAI },
  isNew: boolean,
): Promise<Pick<BackfillResult, 'outcome' | 'error'>> {
  const { batchName } = await queueStyles(supabase, { scene, styles: [...styles], model: input.model, userId: null, client: input.client });
  if (batchName) return { outcome: 'queued' };
  const { data, error } = await supabase.from('picture_jobs').select('error').eq('scene_id', scene.id).limit(1);
  const job = error ? undefined : ((data ?? []) as { error: string | null }[])[0];
  if (isNew && !error && !job) {
    await supabase.from('recipe_scenes').delete().eq('id', scene.id);
    return { outcome: 'failed', error: 'No picture of this scene could be queued.' };
  }
  return { outcome: 'failed', error: job?.error ?? 'The batch was refused; its pictures are sent again with the next one.' };
}

/**
 * One step of the backfill: at most `limit` items, recipes without a scene
 * first (oldest first), then seen scenes lacking a style. `remaining` is what
 * is left after it, without the skipped ids.
 */
export async function backfillStep(
  supabase: SupabaseClient,
  input: { limit: number; skip: string[]; model: string; client?: GoogleGenAI },
): Promise<{ results: BackfillResult[]; remaining: number }> {
  const work = await readWork(supabase, new Set(input.skip));
  const recipes = work.candidates.slice(0, input.limit);
  const scenes = work.missing.slice(0, Math.max(0, input.limit - recipes.length));

  // The scenes are written side by side, one text call each…
  const written = await Promise.all(recipes.map((recipe) => writeOwnersScene(supabase, recipe).then(
    (scene) => ({ scene }),
    (err: unknown) => { captureException(err); return { error: messageOf(err) }; },
  )));

  // …and queued one after another: each batch also carries the failed jobs
  // still to be sent again, which two batches at once would both send.
  const results: BackfillResult[] = [];
  for (const [i, recipe] of recipes.entries()) {
    const done = written[i];
    results.push('error' in done
      ? { id: recipe.id, title: recipe.title, outcome: 'failed', error: done.error }
      : { id: recipe.id, title: recipe.title, ...await queueScene(supabase, done.scene, PICTURE_STYLE_IDS, input, true) });
  }
  for (const missing of scenes) {
    results.push({ id: missing.scene.id, title: missing.title, ...await queueScene(supabase, missing.scene, missing.styles, input, false) });
  }

  return {
    results,
    remaining: work.candidates.length - recipes.length + work.missing.length - scenes.length,
  };
}

export interface AdminScenePicture {
  id: string; scene_id: string; style: string; variant: string | null; url: string;
  prompt: string | null; created_at: string; created_by: string | null;
}
export interface AdminScene {
  id: string; recipe_id: string; scene: string; title_en: string; title_de: string; direction: string | null;
  kind: 'scene' | 'legacy'; created_at: string; created_by: string | null; pictures: AdminScenePicture[];
}

/** A recipe's scenes, newest first, each with its pictures (oldest first) and the prompt each was painted with. */
export async function scenesOfRecipe(supabase: SupabaseClient, recipeId: string): Promise<AdminScene[]> {
  const { data: sceneRows, error } = await supabase.from('recipe_scenes')
    .select('id, recipe_id, scene, title_en, title_de, direction, kind, created_at, created_by')
    .eq('recipe_id', recipeId).order('created_at', { ascending: false });
  if (error) fail(error);
  const scenes = (sceneRows ?? []) as Omit<AdminScene, 'pictures'>[];
  if (scenes.length === 0) return [];
  const pictures = await readAll<AdminScenePicture>((a, b) => supabase.from('scene_pictures')
    .select('id, scene_id, style, variant, url, prompt, created_at, created_by')
    .in('scene_id', scenes.map((s) => s.id)).order('created_at', { ascending: true }).range(a, b));
  return scenes.map((scene) => ({ ...scene, pictures: pictures.filter((p) => p.scene_id === scene.id) }));
}
