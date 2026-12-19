import type { GoogleGenAI } from '@google/genai';
import type { SupabaseClient } from '@supabase/supabase-js';
import { writeScene } from './scenes.js';
import { queueStyles } from './pictureBatch.js';
import type { SceneRow } from './painting.js';
import { captureException } from './sentry.js';
import { shrinkPicture } from './shrinkPicture.js';
import { sceneNeeds, type JobState } from './styleNeeds.js';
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
 * schedule bring the pictures in. Any scene of its own (kind `scene`, seen or
 * not, with pictures or none) that lacks a style, no picture of it and no job
 * waiting for it, is work too (styleNeeds.ts): its failed job is sent again
 * while it may still be tried, else the style gets a new job. So a picture
 * that failed in the batch, or a scene whose function stopped before its
 * batch, is left for the next run and never stranded. An earlier drawing (kind
 * `legacy`) is not given new styles: it is seen only until the new scene has a
 * picture. A scene without any job that is younger than BEING_CREATED_MS is
 * left out: createScene is still painting it, and queues its styles itself. A step in which Batch mode refused every batch says so, and the
 * card's run stops there, rather than writing a scene for every recipe against
 * a refusing API. Nothing here takes from anyone's allowance, and every AI
 * call leaves its own gemini_logs row where it is made (scenes.ts). The scenes
 * are the owner's default: created_by, choose_for and the log rows' user all
 * stay null.
 *
 * Counted from rows read in pages of PAGE, never from one request: the API
 * stops at 1000 rows without saying so.
 */

const PAGE = 1000;
/** Ids per `in (…)` filter, to keep the address of a request short. */
const IDS_PER_REQUEST = 100;

export const BACKFILL_LIMIT = { default: 5, max: 10 } as const;

/**
 * A scene with no job yet is still being made for this long: createScene
 * paints its first style (10–60 s) and only then queues the others, all
 * within one function, which stops at 300 s. Queued by the backfill in that
 * time, its styles would be paid for twice. After it, a scene still without
 * a job was stranded (its function stopped) and is the backfill's.
 */
export const BEING_CREATED_MS = 5 * 60 * 1000;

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
    || /recipe_scenes|scene_pictures|picture_jobs|painting_over_photo/.test(error.message ?? '');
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
  dish_look: string | null; sketch_ingredients: string[] | null; tags?: string[] | null; painting_over_photo: boolean | null;
};

/** `painting_over_photo` is computed (0093); with the service key it answers for the owner. */
const RECIPE_COLUMNS = 'id, title, created_at, image_url, cover_shows_dish, dish_look, sketch_ingredients, tags, painting_over_photo';

/** The rule pictures_in_use() uses: no cover, or a cover that is not the dish. */
const noPhotoOfDish = (r: RecipeRow) => !r.image_url?.trim() || r.cover_shows_dish === false;

export interface Candidate { id: string; title: string; dish_look: string; sketch_ingredients: string[] | null; tags: string[] | null }
/** A scene of its own lacking styles: `fresh` need a new job, `resend` have a failed job the next batch sends again. */
export interface MissingScene { scene: SceneRow; title: string; fresh: PictureStyleId[]; resend: PictureStyleId[] }

/** What the backfill has left, without what this run skips (recipe ids and scene ids). */
async function readWork(supabase: SupabaseClient, skip: ReadonlySet<string>): Promise<{ candidates: Candidate[]; missing: MissingScene[] }> {
  const [recipes, scenes] = await Promise.all([
    readAll<RecipeRow>((a, b) => supabase.from('recipes').select(RECIPE_COLUMNS)
      .order('created_at', { ascending: true }).order('id', { ascending: true }).range(a, b)),
    readAll<SceneRow & { created_at: string }>((a, b) => supabase.from('recipe_scenes').select('id, recipe_id, scene, direction, kind, created_at')
      .order('id', { ascending: true }).range(a, b)),
  ]);
  const byId = new Map(recipes.map((r) => [r.id, r]));
  const own = scenes.filter((s) => s.kind === 'scene');
  const withScene = new Set(own.map((s) => s.recipe_id));

  const candidates = recipes
    .filter((r) => !withScene.has(r.id) && !skip.has(r.id) && !!r.dish_look?.trim() && (r.painting_over_photo === true || noPhotoOfDish(r)))
    .sort((x, y) => x.created_at.localeCompare(y.created_at) || x.id.localeCompare(y.id))
    .map((r) => ({ id: r.id, title: r.title, dish_look: r.dish_look!.trim(), sketch_ingredients: r.sketch_ingredients ?? null, tags: r.tags ?? null }));

  // Every scene of its own, seen or not: what each style still needs.
  const open = own.filter((s) => !skip.has(s.id));
  const picturesOf = new Map<string, string[]>();
  const jobsOf = new Map<string, JobState[]>();
  for (const group of inGroups(open.map((s) => s.id), IDS_PER_REQUEST)) {
    const [pictures, jobs] = await Promise.all([
      readAll<{ scene_id: string; style: string }>((a, b) => supabase.from('scene_pictures').select('id, scene_id, style')
        .in('scene_id', group).order('id', { ascending: true }).range(a, b)),
      readAll<JobState & { scene_id: string }>((a, b) => supabase.from('picture_jobs')
        .select('id, scene_id, style, status, tries').in('scene_id', group).order('id', { ascending: true }).range(a, b)),
    ]);
    for (const p of pictures) picturesOf.set(p.scene_id, [...(picturesOf.get(p.scene_id) ?? []), p.style]);
    for (const j of jobs) jobsOf.set(j.scene_id, [...(jobsOf.get(j.scene_id) ?? []), j]);
  }
  // A scene createScene is still making has no job yet: left to it.
  const now = Date.now();
  const beingCreated = (scene: { id: string; created_at: string }) =>
    !jobsOf.has(scene.id) && now - new Date(scene.created_at).getTime() < BEING_CREATED_MS;
  const missing = open
    .filter((scene) => !beingCreated(scene))
    .map((scene) => ({
      scene,
      title: byId.get(scene.recipe_id)?.title ?? '',
      ...sceneNeeds(picturesOf.get(scene.id) ?? [], jobsOf.get(scene.id) ?? []),
    }))
    .filter((m) => m.fresh.length + m.resend.length > 0);

  return { candidates, missing };
}

async function countJobs(supabase: SupabaseClient, status: 'waiting' | 'failed'): Promise<number> {
  const { count, error } = await supabase.from('picture_jobs').select('id', { count: 'exact', head: true }).eq('status', status);
  if (error) fail(error);
  return count ?? 0;
}

/** How far back the card's numbers about Batch mode reach. */
export const STATS_DAYS = 7;

/** Pictures Batch mode delivered since `since`, by when they were collected. */
async function countArrived(supabase: SupabaseClient, since: string): Promise<number> {
  const { count, error } = await supabase.from('picture_jobs').select('id', { count: 'exact', head: true })
    .eq('status', 'done').gte('collected_at', since);
  if (error) fail(error);
  return count ?? 0;
}

/**
 * How long Gemini took, from the order to the batch's finish (finished_at,
 * 0094), over the pictures collected since `since` that have both times.
 * Before migration 0094 there is no finish time: none timed, no average.
 */
async function batchTimes(supabase: SupabaseClient, since: string): Promise<{ timed: number; averageSeconds: number | null }> {
  let rows: { requested_at: string; finished_at: string }[];
  try {
    rows = await readAll((a, b) => supabase.from('picture_jobs').select('id, requested_at, finished_at')
      .eq('status', 'done').gte('collected_at', since).not('finished_at', 'is', null)
      .order('id', { ascending: true }).range(a, b));
  } catch (err) {
    if (err instanceof PicturesNotReadyError) return { timed: 0, averageSeconds: null };
    throw err;
  }
  const seconds = rows
    .map((r) => (Date.parse(r.finished_at) - Date.parse(r.requested_at)) / 1000)
    .filter((s) => Number.isFinite(s) && s >= 0);
  if (seconds.length === 0) return { timed: 0, averageSeconds: null };
  return { timed: seconds.length, averageSeconds: Math.round(seconds.reduce((sum, s) => sum + s, 0) / seconds.length) };
}

/** The card's numbers. Reads only; no AI call. */
export async function pictureCounts(supabase: SupabaseClient, now = Date.now()): Promise<{
  candidates: number; missing: number; waiting: number; failed: number;
  /** Delivered by Batch mode in the last STATS_DAYS days. */
  arrived: number;
  /** Of those, the ones with a finish time, and Gemini's average from order to finish. */
  timed: number; averageSeconds: number | null;
}> {
  const since = new Date(now - STATS_DAYS * 86_400_000).toISOString();
  const [work, waiting, failed, arrived, times] = await Promise.all([
    readWork(supabase, new Set()), countJobs(supabase, 'waiting'), countJobs(supabase, 'failed'),
    countArrived(supabase, since), batchTimes(supabase, since),
  ]);
  return { candidates: work.candidates.length, missing: work.missing.length, waiting, failed, arrived, ...times };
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
    tags: recipe.tags,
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

/** A scene's outcome, and whether a batch was tried for it at all. */
type Sent = Pick<BackfillResult, 'outcome' | 'error'> & { tried: boolean };

/** Whether every style of a scene has its picture or a job on its way (styleNeeds.ts). */
async function nothingLacking(supabase: SupabaseClient, sceneId: string): Promise<boolean> {
  const [pictures, jobs] = await Promise.all([
    supabase.from('scene_pictures').select('style').eq('scene_id', sceneId),
    supabase.from('picture_jobs').select('style, status, tries').eq('scene_id', sceneId),
  ]);
  if (pictures.error || jobs.error) return false;
  const { fresh, resend } = sceneNeeds(((pictures.data ?? []) as { style: string }[]).map((p) => p.style), (jobs.data ?? []) as JobState[]);
  return fresh.length + resend.length === 0;
}

/**
 * Queues the styles of a scene that need a new job; queueStyles sends its
 * failed jobs that may still be tried with them. A refused batch leaves the
 * jobs failed, to be sent again with the next one. Nothing sent may mean an
 * earlier batch of the step already carried this scene's failed jobs.
 */
async function queueScene(
  supabase: SupabaseClient,
  scene: SceneRow,
  styles: readonly PictureStyleId[],
  input: { model: string; client?: GoogleGenAI },
): Promise<Sent> {
  const out = await queueStyles(supabase, { scene, styles: [...styles], model: input.model, userId: null, client: input.client });
  if (out.batchName) return { outcome: 'queued', tried: true };
  if (out.error) return { outcome: 'failed', error: out.error, tried: true };
  if (await nothingLacking(supabase, scene.id)) return { outcome: 'queued', tried: false };
  return { outcome: 'failed', error: 'No picture of this scene could be queued.', tried: false };
}

/**
 * One step of the backfill: at most `limit` items, recipes without a scene
 * first (oldest first), then scenes of their own lacking a style. `remaining`
 * is what is left after it, without the skipped ids. When Batch mode refused
 * every batch the step tried, `refused` says why, and the card's run stops:
 * the next step would only write more scenes for a refusing API.
 */
export async function backfillStep(
  supabase: SupabaseClient,
  input: { limit: number; skip: string[]; model: string; client?: GoogleGenAI },
): Promise<{ results: BackfillResult[]; remaining: number; refused?: string }> {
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
  const sent: Sent[] = [];
  const add = (id: string, title: string, { tried, ...outcome }: Sent) => {
    results.push({ id, title, ...outcome });
    sent.push({ tried, ...outcome });
  };
  for (const [i, recipe] of recipes.entries()) {
    const done = written[i];
    if ('error' in done) add(recipe.id, recipe.title, { outcome: 'failed', error: done.error, tried: false });
    else add(recipe.id, recipe.title, await queueScene(supabase, done.scene, PICTURE_STYLE_IDS, input));
  }
  for (const missing of scenes) {
    add(missing.scene.id, missing.title, await queueScene(supabase, missing.scene, missing.fresh, input));
  }

  const tried = sent.filter((s) => s.tried);
  const refused = tried.length > 0 && tried.every((s) => s.outcome === 'failed') ? tried[0].error : undefined;
  return {
    results,
    remaining: work.candidates.length - recipes.length + work.missing.length - scenes.length,
    ...(refused ? { refused } : {}),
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

/** A stored painting is replaced only when the new file is at least this much smaller. */
export const SHRINK_MIN_SAVING = 0.2;
/** Files per request of the one-time shrink: each is downloaded, re-encoded and uploaded. */
export const SHRINK_LIMIT = 5;
const SHRINK_BUCKET = 'recipe-images';

export interface ShrinkResult { checked: number; shrunk: number; savedBytes: number; failed: string[]; next: string | null }

/**
 * One step of the one-time shrink of stored paintings: the next `limit`
 * distinct .jpg/.jpeg files named by scene pictures, after `after`, each
 * re-encoded (shrinkPicture) and overwritten at the same address when at least
 * SHRINK_MIN_SAVING smaller, so a second run replaces nothing. PNG files (the
 * old drawings) are left alone, and a file several rows name (copies) is done
 * once. A download or upload that fails puts the path in `failed` and leaves
 * the file as it was; the step goes on. `next` is the last path checked, null
 * when none were left. Calls no AI and takes from nobody's allowance.
 */
export async function shrinkStoredStep(
  supabase: SupabaseClient,
  input: { after: string | null; limit: number },
): Promise<ShrinkResult> {
  const paths: string[] = [];
  const seen = new Set<string>();
  let cursor = input.after ?? '';
  // Paged on the path: the API stops at 1000 rows without saying so, and the
  // PNGs and repeated rows are skipped here, so a page may hold no new file.
  while (paths.length < input.limit) {
    const { data, error } = await supabase
      .from('scene_pictures')
      .select('storage_path')
      .not('storage_path', 'is', null)
      .gt('storage_path', cursor)
      .order('storage_path', { ascending: true })
      .range(0, PAGE - 1);
    if (error) fail(error);
    const rows = (data ?? []) as { storage_path: string }[];
    for (const { storage_path: path } of rows) {
      cursor = path;
      if (!/\.jpe?g$/i.test(path) || seen.has(path)) continue;
      seen.add(path);
      paths.push(path);
      if (paths.length >= input.limit) break;
    }
    if (rows.length < PAGE) break;
  }

  const result: ShrinkResult = { checked: 0, shrunk: 0, savedBytes: 0, failed: [], next: null };
  const bucket = supabase.storage.from(SHRINK_BUCKET);
  for (const path of paths) {
    result.checked += 1;
    result.next = path;
    try {
      const { data: blob, error: downloadError } = await bucket.download(path);
      if (downloadError || !blob) throw new Error(downloadError?.message ?? 'Download failed.');
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const out = await shrinkPicture({ bytes, mimeType: 'image/jpeg' });
      if (out.bytes === bytes || out.mimeType !== 'image/jpeg') continue;
      if (out.bytes.length > bytes.length * (1 - SHRINK_MIN_SAVING)) continue;
      const { error: uploadError } = await bucket.upload(path, out.bytes, { contentType: 'image/jpeg', upsert: true });
      if (uploadError) throw new Error(uploadError.message);
      result.shrunk += 1;
      result.savedBytes += bytes.length - out.bytes.length;
    } catch (err) {
      captureException(err);
      result.failed.push(path);
    }
  }
  return result;
}
