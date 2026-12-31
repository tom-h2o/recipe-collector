import { findShortcutLink } from '../shared/shortcutLink.js';
import { PAINTING_FIELDS, RECIPE_SELECT, readWithPainting } from '../shared/paintingFields.js';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import type { SupabaseClient } from '@supabase/supabase-js';
import { timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { setCorsHeaders } from './_lib/cors.js';
import {
  getServerSupabase, getUserId, getSettings, userOwnsRecipe, resolveApiKey, saveModelConfig, GLOBAL_SETTINGS_ID, isAdminUser,
  AI_TASK_IDS, OFFERED_MODELS, type AiTask,
} from './_lib/supabase.js';
import { captureException } from './_lib/sentry.js';
import { getGeminiClient } from './_lib/gemini.js';
import { configReport, reasoningReport, runLiveCheck, EXPECTED_SCHEMA, type UsageRow } from './_lib/systemCheck.js';
import { hashShortcutKey, newShortcutKey } from './_lib/shortcutImport.js';
import { addSearchWordsAndQuestions, addYieldUnit } from './_lib/enrich.js';
import { cupBackfillStep } from './_lib/cupBackfill.js';
import { deletePhotoAndFile, deleteRecipeAndFiles } from './_lib/recipeFiles.js';

/** A recipe the backfill still has to read: no search words (0080), no questions (0083) or no look of the dish (0084). */
import { readSketchModel, readSketchStyle, saveSketchModel, saveSketchStyle } from './_lib/sketch.js';
import { BACKFILL_LIMIT, PicturesNotReadyError, SHRINK_LIMIT, backfillStep, pictureCounts, scenesOfRecipe, shrinkStoredStep } from './_lib/pictureAdmin.js';
import { collectBatches } from './_lib/pictureBatch.js';
import { newScene, repaint, chooseScene, deletePictures, collectPictures, PictureActionError } from './_lib/pictureActions.js';
import { newSceneSchema, repaintSchema, useSceneSchema, deletePicturesSchema, collectPicturesSchema } from './_lib/schemas.js';
import { isPictureStyle, type PictureStyleId } from '../shared/sketchPrompt.js';
import { isSketchModel } from '../shared/sketchModels.js';

const MISSING_READING = 'search_keywords.is.null,ask_questions.is.null,dish_look.is.null,sketch_ingredients.is.null';
/**
 * Recipes the yield backfill (0088) reads: no unit yet, and something that
 * suggests portions may be the wrong count: baked, no number, or more than 8.
 * A recipe "for 4" untagged Baking is left as servings without a call.
 */
const LIKELY_NOT_SERVINGS = 'tags.cs.{Baking},servings.is.null,servings.gt.8';
import { promptCatalog } from './_lib/promptCatalog.js';

const MAX_PAGE_SIZE = 100;

/**
 * POST /api/account?action=models — the admin's model choice for everyone.
 * Only ids the app offers: a typo here would fail every AI call in the app,
 * and nothing else stands between this body and the global settings row.
 * Kept here rather than in _lib/schemas.ts because it is built from
 * supabase.ts's constants, and every endpoint test mocks that module.
 */
const offeredModel = z.enum(OFFERED_MODELS as [string, ...string[]], { error: 'Not a model this app offers' });

export const modelConfigSchema = z.object({
  gemini_model: offeredModel,
  task_models: z.partialRecord(z.enum(AI_TASK_IDS as [AiTask, ...AiTask[]]), offeredModel),
}).strict();

/**
 * The iCloud link Apple's Shortcuts app makes with "Copy iCloud Link". Only
 * that: every user gets a button that opens this address, so it must not be
 * able to point anywhere else. An empty value removes the link.
 */

/** What the admin may set a report to (the CHECK on feedback.status). */
export /** The search-words backfill: how many recipes this request reads, and which to leave out. */
const searchWordsSchema = z.object({
  limit: z.number().int().min(0).max(5).default(3),
  // Recipes that failed earlier in this run, so one bad recipe cannot stall it.
  skip: z.array(z.string().uuid()).max(200).default([]),
});

/** The drawings card (migration 0085): the image model, or null to stop drawing. */
const sketchModelSchema = z.object({
  model: z.string().nullable().refine((id) => id === null || isSketchModel(id), { message: 'Not an image model this app offers' }),
}).strict();

/**
 * The default style for everyone who has not chosen one (0092; a person's own
 * choice since 0093). Creative is no one's default: it is written anew for
 * every scene. Black marker, the first style, is no longer offered.
 */
const sketchStyleSchema = z.object({
  style: z.string().refine((id) => isPictureStyle(id) && id !== 'surprise', { message: 'Not a picture style this app offers' }),
}).strict();

/** One gallery photo, for deleting it. */
const imageIdSchema = z.object({ imageId: z.string().uuid() }).strict();

/** One recipe, for drawing it and for deleting it. */
const recipeIdSchema = z.object({ recipeId: z.string().uuid() }).strict();

/** The pictures backfill (0093): how much this request does, and which recipes and scenes the run leaves out. */
const sketchesSchema = z.object({
  limit: z.number().int().min(1).max(BACKFILL_LIMIT.max).default(BACKFILL_LIMIT.default),
  skip: z.array(z.string().uuid()).max(200).default([]),
}).strict();

/** The cup weights backfill: the recipe the last step stopped at. */
const cupWeightsSchema = z.object({ after: z.string().uuid().nullable().optional() }).strict();

/** The one-time shrink of stored paintings: where the last step stopped. */
const shrinkPicturesSchema = z.object({ after: z.string().max(500).nullable().optional() }).strict();

const feedbackStatusSchema = z.object({
  id: z.string().uuid(),
  status: z.enum(['new', 'seen', 'done']),
});

export const shortcutUrlSchema = z.object({
  // Empty or null removes the link. Anything else must contain an iCloud
  // Shortcut link, which is kept in its canonical form (shared/shortcutLink.ts):
  // a paste may carry the Shortcut's name or a query around it.
  url: z.string().nullable().transform((value, ctx) => {
    if (value === null || !value.trim()) return null;
    const link = findShortcutLink(value);
    if (!link) {
      ctx.addIssue({ code: 'custom', message: 'Paste the iCloud link from the Shortcuts app (it starts with https://www.icloud.com/shortcuts/).' });
      return z.NEVER;
    }
    return link;
  }),
  /** photos: "In die Speisekammer (Foto)" (0071). safari: "In die Speisekammer (Link)", pages and links (0072). */
  kind: z.enum(['photos', 'safari']).default('photos'),
}).strict();

/** The global settings column each shared Shortcut's link is kept in. */
export const SHORTCUT_URL_COLUMNS = { photos: 'shortcut_url', safari: 'safari_shortcut_url' } as const;

class HttpError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** Throws unless the caller is the admin; returns their user id. See isAdminIdentity(). */
async function assertAdmin(authHeader: string | undefined): Promise<string> {
  const userId = await getUserId(authHeader);
  if (!userId) throw new HttpError(401, 'Unauthorized');
  if (!await isAdminUser(getServerSupabase(), userId)) throw new HttpError(403, 'Forbidden');
  return userId;
}

/**
 * Notes that this person opened the app today: one row per person per UTC
 * day, the date and nothing else (app_opens, migration 0075). Without it,
 * someone who only reads and cooks from their recipes never shows as active.
 * Never fails the request it rides on.
 */
export async function recordAppOpen(supabase: SupabaseClient, userId: string): Promise<void> {
  try {
    const day = new Date().toISOString().slice(0, 10);
    await supabase.from('app_opens').upsert({ user_id: userId, day }, { onConflict: 'user_id,day', ignoreDuplicates: true });
  } catch {
    // Counting is a courtesy; answering whoami is not.
  }
}

/** The usage report's period, in days: what the Usage tab offers, clamped like the SQL. */
export function usageDays(raw: string | undefined): number {
  const days = parseInt(raw ?? '30', 10);
  return Number.isFinite(days) ? Math.min(90, Math.max(1, days)) : 30;
}

/** The least time between two live system checks. */
const HEALTH_CHECK_SPACING_MS = 60 * 1000;

/** Seven days: long enough to see every task used, short enough to reflect a change. */
const REASONING_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * The free half of the System tab: configuration (set or missing, never a
 * value) and reasoning per task, configured and as logged. No external calls.
 */
export async function getHealthOverview(supabase: SupabaseClient, adminId: string) {
  const since = new Date(Date.now() - REASONING_WINDOW_MS).toISOString();
  const [settings, usage] = await Promise.all([
    getSettings(supabase, adminId),
    supabase.rpc('gemini_thinking_usage', { since }),
  ]);
  // Missing in the minutes before migration 0067 runs: the configured column
  // still shows, the evidence column says it is unavailable.
  if (usage.error) console.error('Reasoning usage unavailable:', usage.error);
  return {
    config: configReport(),
    expected_schema: EXPECTED_SCHEMA,
    reasoning: {
      since,
      usage_available: !usage.error,
      tasks: reasoningReport(settings, usage.error ? null : (usage.data as UsageRow[])),
    },
  };
}

const PHOTO_PATH_MARKER = '/storage/v1/object/public/recipe-images/';
const CHUNK = 100;

function chunks<T>(items: T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += CHUNK) out.push(items.slice(i, i + CHUNK));
  return out;
}

function failIf(what: string, result: { error: { message?: string } | null }) {
  if (result.error) throw new Error(`Deleting ${what} failed: ${result.error.message ?? 'unknown error'}`);
}

/**
 * The photo files only this person uses. Their gallery rows name the files we
 * hold (storage_path), and so may their covers; a file still named by somebody
 * else stays, because copies point at the same file: a recipe someone accepted
 * from them, or one a linked account adopted.
 */
async function photosOnlyTheyUse(supabase: SupabaseClient, userId: string): Promise<string[]> {
  const [gallery, covers, sketches] = await Promise.all([
    supabase.from('recipe_images').select('storage_path').eq('user_id', userId).not('storage_path', 'is', null),
    supabase.from('recipes').select('image_url').eq('user_id', userId).like('image_url', `%${PHOTO_PATH_MARKER}%`),
    // Drawings of dishes (0085). A shared copy of a recipe shows the same file.
    supabase.from('recipes').select('sketch_url').eq('user_id', userId).like('sketch_url', `%${PHOTO_PATH_MARKER}%`),
  ]);
  if (gallery.error) throw gallery.error;
  if (covers.error) throw covers.error;
  const paths = new Set<string>();
  const pathOf = (url: unknown) => {
    const path = String(url ?? '').split(PHOTO_PATH_MARKER)[1]?.split('?')[0];
    if (path) paths.add(decodeURIComponent(path));
  };
  for (const row of gallery.data ?? []) if (row.storage_path) paths.add(row.storage_path as string);
  for (const row of covers.data ?? []) pathOf(row.image_url);
  // Missing in the minutes before the migration job: no drawings yet then.
  if (!sketches.error) for (const row of sketches.data ?? []) pathOf(row.sketch_url);
  // Pictures of the scenes of their recipes (0093). Missing in the minutes
  // before the migration job: no scenes yet then.
  // Only a missing table is tolerated; any other error stops the deletion
  // before anything is removed, since a file wrongly counted as theirs alone
  // would be removed from under a copy.
  const missingRelation = (err: { code?: string } | null) => err?.code === 'PGRST205' || err?.code === '42P01';
  let scenesExist = true;
  let scenePathCount = 0;
  const mine = await supabase.from('recipes').select('id').eq('user_id', userId);
  if (mine.error) throw mine.error;
  const sceneIds: string[] = [];
  for (const group of chunks((mine.data ?? []).map((r) => r.id as string))) {
    const scenes = await supabase.from('recipe_scenes').select('id').in('recipe_id', group);
    if (scenes.error) {
      if (!missingRelation(scenes.error)) throw scenes.error;
      scenesExist = false;
      break;
    }
    sceneIds.push(...(scenes.data ?? []).map((s) => s.id as string));
  }
  for (const group of scenesExist ? chunks(sceneIds) : []) {
    const pictures = await supabase.from('scene_pictures').select('url, storage_path').in('scene_id', group);
    if (pictures.error) throw pictures.error;
    for (const row of pictures.data ?? []) {
      const before = paths.size;
      if (row.storage_path) paths.add(row.storage_path as string);
      else pathOf(row.url);
      if (paths.size > before) scenePathCount++;
    }
  }
  if (paths.size === 0) return [];

  const shared = new Set<string>();
  for (const group of chunks([...paths])) {
    const { data, error } = await supabase.from('recipe_images').select('storage_path').in('storage_path', group).neq('user_id', userId);
    if (error) throw error;
    for (const row of data ?? []) shared.add(row.storage_path as string);
  }
  // Covers are stored as the public address the app made for the file, so
  // the same address finds every other recipe that shows it.
  const byUrl = new Map([...paths].map((path) => [supabase.storage.from('recipe-images').getPublicUrl(path).data.publicUrl, path]));
  for (const group of chunks([...byUrl.keys()])) {
    const { data, error } = await supabase.from('recipes').select('image_url').in('image_url', group).neq('user_id', userId);
    if (error) throw error;
    for (const row of data ?? []) {
      const path = byUrl.get(row.image_url as string);
      if (path) shared.add(path);
    }
    const drawn = await supabase.from('recipes').select('sketch_url').in('sketch_url', group).neq('user_id', userId);
    if (!drawn.error) {
      for (const row of drawn.data ?? []) {
        const path = byUrl.get(row.sketch_url as string);
        if (path) shared.add(path);
      }
    }
  }
  // A scene of another user's recipe that names the same file, by path or by
  // address (a legacy picture has no path): a copy shows it.
  const sceneUrls = new Map([...paths].map((path) => [supabase.storage.from('recipe-images').getPublicUrl(path).data.publicUrl, path]));
  const named = async (column: 'storage_path' | 'url', values: string[]) => {
    const found: { path: string; sceneId: string }[] = [];
    for (const group of chunks(values)) {
      const { data, error } = await supabase.from('scene_pictures').select('storage_path, url, scene_id').in(column, group);
      if (error) {
        // Before the migration job there are no scenes, so none to keep a file
        // for, unless this account's own scenes were found.
        if (missingRelation(error) && scenePathCount === 0) return found;
        throw error;
      }
      for (const row of data ?? []) {
        const path = column === 'storage_path' ? (row.storage_path as string) : sceneUrls.get(row.url as string);
        if (path) found.push({ path, sceneId: row.scene_id as string });
      }
    }
    return found;
  };
  const namedBy = [...(await named('storage_path', [...paths])), ...(await named('url', [...sceneUrls.keys()]))];
  if (namedBy.length > 0) {
    const sceneRecipe = new Map<string, string>();
    for (const group of chunks([...new Set(namedBy.map((n) => n.sceneId))])) {
      const { data, error } = await supabase.from('recipe_scenes').select('id, recipe_id').in('id', group);
      if (error) throw error;
      for (const row of data ?? []) sceneRecipe.set(row.id as string, row.recipe_id as string);
    }
    const theirs = new Set<string>();
    for (const group of chunks([...new Set(sceneRecipe.values())])) {
      const { data, error } = await supabase.from('recipes').select('id').in('id', group).neq('user_id', userId);
      if (error) throw error;
      for (const row of data ?? []) theirs.add(row.id as string);
    }
    for (const n of namedBy) {
      const recipeId = sceneRecipe.get(n.sceneId);
      if (recipeId && theirs.has(recipeId)) shared.add(n.path);
    }
  }
  return [...paths].filter((p) => !shared.has(p));
}

/**
 * Deletes an account and what it leaves behind. Every step is checked: this
 * used to ignore every error but the last, so a failed delete still answered
 * "ok" and left the person's data in place. Each step can be run again, so a
 * failure part-way is fixed by trying again.
 *
 * Beyond the account's own rows (many tables cascade from auth.users, the
 * ones without a cascade are deleted here): its photo files, which stayed
 * public in the bucket; its AI log rows, which hold the full text of what it
 * sent and got back; and recipes and invitations still waiting for its
 * address, which would otherwise be handed to whoever signs up with it next.
 */
export async function deleteUserData(supabase: SupabaseClient, userId: string): Promise<void> {
  const { data: found, error: findError } = await supabase.auth.admin.getUserById(userId);
  if (findError) throw findError;
  const email = found?.user?.email?.toLowerCase() ?? null;

  const photos = await photosOnlyTheyUse(supabase, userId);

  failIf('the meal plan', await supabase.from('meal_plan').delete().eq('user_id', userId));
  failIf('the shopping list', await supabase.from('shopping_list').delete().eq('user_id', userId));
  failIf('settings', await supabase.from('settings').delete().eq('user_id', userId));
  failIf('the AI log', await supabase.from('gemini_logs').delete().eq('user_id', userId));
  if (email) {
    failIf('recipes waiting for this address', await supabase.from('recipe_shares').delete().eq('recipient_email', email).eq('status', 'pending'));
    failIf('invitations to this address', await supabase.from('account_links').delete().eq('addressee_email', email).eq('status', 'pending'));
    // The send forms of everyone they shared with offer them by name (0090):
    // the account is gone, and so is its name from those suggestions.
    failIf('suggestions of this person', await supabase.from('contacts').delete().eq('contact_email', email));
  }
  failIf('recipes', await supabase.from('recipes').delete().eq('user_id', userId));
  for (const group of chunks(photos)) {
    failIf('photos', await supabase.storage.from('recipe-images').remove(group));
  }

  const { error } = await supabase.auth.admin.deleteUser(userId);
  if (error) throw error;
}

function queryParam(req: VercelRequest, key: string): string | undefined {
  const raw = req.query[key];
  return Array.isArray(raw) ? raw[0] : raw;
}

function parsePageParams(req: VercelRequest): { page: number; pageSize: number } {
  const page = Math.max(0, parseInt(queryParam(req, 'page') ?? '0', 10) || 0);
  const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, parseInt(queryParam(req, 'pageSize') ?? '25', 10) || 25));
  return { page, pageSize };
}

// Bounded to the user ids present on the current page — never scans the full user table.
async function emailMapFor(supabase: SupabaseClient, userIds: (string | null)[]): Promise<Record<string, string>> {
  const uniqueIds = [...new Set(userIds.filter((id): id is string => !!id))];
  const entries = await Promise.all(uniqueIds.map(async (id) => {
    const { data } = await supabase.auth.admin.getUserById(id);
    return [id, data?.user?.email ?? ''] as const;
  }));
  return Object.fromEntries(entries);
}

export async function getStats(supabase: SupabaseClient) {
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
  const weekStart = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();

  const [userCountRes, totalRecipesRes, totalAiCallsRes, callsTodayRes, callsThisWeekRes, modelUsageRes] = await Promise.all([
    supabase.auth.admin.listUsers({ page: 1, perPage: 1 }),
    supabase.from('recipes').select('*', { count: 'exact', head: true }),
    supabase.from('gemini_logs').select('*', { count: 'exact', head: true }),
    supabase.from('gemini_logs').select('*', { count: 'exact', head: true }).gte('created_at', todayStart),
    supabase.from('gemini_logs').select('*', { count: 'exact', head: true }).gte('created_at', weekStart),
    supabase.rpc('gemini_model_usage'),
  ]);

  // Counted in the database (migration 0066), grouped by the model that
  // actually ran rather than the id that was requested. This used to select
  // every row and tally them here, which was not just unbounded but wrong: the
  // API returns at most 1000 rows per request, silently, so past a thousand
  // logged calls the chart counted an arbitrary thousand of them while
  // total_ai_calls beside it showed the real figure.
  //
  // A failure here costs the chart, not the page — which is also what happens
  // in the minutes after a deploy, before the migration job has created the
  // function.
  if (modelUsageRes.error) {
    captureException(modelUsageRes.error);
    console.error('Model usage breakdown failed:', modelUsageRes.error);
  }
  const usageRows = (modelUsageRes.data ?? []) as { model: string; call_count: number | string }[];
  // Already ordered by count; bigint can arrive as a string.
  const model_breakdown = usageRows.map((r) => ({ model: r.model, count: Number(r.call_count) }));

  const totalUsers = (userCountRes.data as { total?: number } | null)?.total ?? 0;

  return {
    total_users: totalUsers,
    total_recipes: totalRecipesRes.count ?? 0,
    total_ai_calls: totalAiCallsRes.count ?? 0,
    calls_today: callsTodayRes.count ?? 0,
    calls_this_week: callsThisWeekRes.count ?? 0,
    model_breakdown,
  };
}

/**
 * When someone was last seen: the latest of their last sign-in, the last day
 * they opened the app (`app_opens`, written by whoami) and the last thing
 * they did that left a row (`activityAt`: a recipe saved, an iPhone import,
 * an AI call). The sign-in alone fell behind by days or weeks, because
 * Supabase sets `last_sign_in_at` only when a person signs in, not when the
 * app opens on a session it kept; and an iPhone Shortcut import never opens
 * the app at all, so on 2026-12-08 someone who had sent a recipe the evening
 * before still showed the day before that. An open is a day without a time,
 * so it is given as noon UTC (the same day in Europe and the Americas), and
 * only when it is a later day than every timestamp.
 */
export function lastSeen(signInAt: string | null, openDay: string | null, activityAt: string | null = null): string | null {
  const stamps = [signInAt, activityAt].filter((s): s is string => !!s);
  const latest = stamps.length ? stamps.reduce((a, b) => (Date.parse(b) > Date.parse(a) ? b : a)) : null;
  if (!openDay) return latest;
  if (latest && latest.slice(0, 10) >= openDay) return latest;
  return `${openDay}T12:00:00Z`;
}

/**
 * A recipe as the admin's view of it may carry it: without the owner's notes.
 * The admin view never showed them, but this endpoint sent the whole row, so
 * the recipe said its notes were "visible to an app administrator". They are
 * not sent now, and the recipe no longer says so.
 */
export function withoutNotes<T extends Record<string, unknown>>(recipe: T): Omit<T, 'notes'> {
  const { notes: _notes, ...rest } = recipe;
  void _notes;
  return rest;
}

/** The latest `created_at` of one person's rows in a table, or null. */
async function latestRow(supabase: SupabaseClient, table: string, userId: string, exclude?: { column: string; value: string }): Promise<string | null> {
  let query = supabase.from(table).select('created_at').eq('user_id', userId);
  if (exclude) query = query.neq(exclude.column, exclude.value);
  const { data } = await query.order('created_at', { ascending: false }).limit(1);
  return (data?.[0] as { created_at?: string } | undefined)?.created_at ?? null;
}

// Per-user head-only counts, bounded to the page of users being displayed —
// avoids downloading every recipes/gemini_logs row just to tally them in JS.
async function getUsersPage(supabase: SupabaseClient, page: number, pageSize: number) {
  const { data, error } = await supabase.auth.admin.listUsers({ page: page + 1, perPage: pageSize });
  if (error) throw error;
  const authUsers = data.users;
  const total = (data as { total?: number }).total ?? authUsers.length;

  const counts = await Promise.all(authUsers.map(async (u) => {
    const [recipeCountRes, aiCountRes, lastOpenRes, lastRecipe, lastImport, lastAi] = await Promise.all([
      supabase.from('recipes').select('*', { count: 'exact', head: true }).eq('user_id', u.id),
      supabase.from('gemini_logs').select('*', { count: 'exact', head: true }).eq('user_id', u.id),
      supabase.from('app_opens').select('day').eq('user_id', u.id).order('day', { ascending: false }).limit(1),
      latestRow(supabase, 'recipes', u.id),
      latestRow(supabase, 'recipe_imports', u.id),
      // The admin's System check is logged under the admin, and is not a visit.
      latestRow(supabase, 'gemini_logs', u.id, { column: 'endpoint', value: 'health-check' }),
    ]);
    const lastOpen = (lastOpenRes.data?.[0] as { day?: string } | undefined)?.day ?? null;
    const activity = [lastRecipe, lastImport, lastAi].filter((s): s is string => !!s)
      .reduce<string | null>((a, b) => (!a || Date.parse(b) > Date.parse(a) ? b : a), null);
    return { recipe_count: recipeCountRes.count ?? 0, ai_call_count: aiCountRes.count ?? 0, last_open: lastOpen, last_activity: activity };
  }));

  const users = authUsers.map((u, i) => ({
    id: u.id,
    email: u.email ?? '',
    created_at: u.created_at,
    last_sign_in_at: u.last_sign_in_at ?? null,
    last_seen_at: lastSeen(u.last_sign_in_at ?? null, counts[i].last_open, counts[i].last_activity),
    recipe_count: counts[i].recipe_count,
    ai_call_count: counts[i].ai_call_count,
  }));

  return { users, total };
}

const RECIPE_ROW_COLUMNS = `id, title, description, image_url, sketch_url, cover_shows_dish, tags, created_at, user_id, is_favourite, servings, prep_time_mins, cook_time_mins, ${PAINTING_FIELDS}`;

async function getRecipesPage(supabase: SupabaseClient, page: number, pageSize: number, search: string | undefined, ownerId: string | undefined) {
  const ask = (columns: string) => {
    let query = supabase
      .from('recipes')
      .select(columns, { count: 'exact' })
      .order('created_at', { ascending: false })
      .range(page * pageSize, page * pageSize + pageSize - 1);
    if (search) query = query.ilike('title', `%${search}%`);
    if (ownerId) query = query.eq('user_id', ownerId);
    return query;
  };
  // With the service key the painting fields answer for each recipe's owner.
  const { data: rows, count, error } = await readWithPainting(ask, RECIPE_ROW_COLUMNS);
  if (error) throw error;
  const data = (rows ?? []) as unknown as { id: string; user_id: string | null; [key: string]: unknown }[];

  const emailMap = await emailMapFor(supabase, (data ?? []).map((r) => r.user_id));
  const recipes = (data ?? []).map((r) => ({ ...r, user_email: r.user_id ? (emailMap[r.user_id] ?? null) : null }));

  return { recipes, total: count ?? 0 };
}

/**
 * Admin → Feedback: reports sent from the app (migration 0078), newest first,
 * one page at a time, with who sent each.
 */
async function getFeedbackPage(supabase: SupabaseClient, page: number, pageSize: number) {
  const { data, count, error } = await supabase
    .from('feedback')
    .select('id, created_at, user_id, kind, message, context, status', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(page * pageSize, page * pageSize + pageSize - 1);
  if (error) throw error;
  const emailMap = await emailMapFor(supabase, (data ?? []).map((r) => r.user_id));
  const feedback = (data ?? []).map((r) => ({ ...r, user_email: emailMap[r.user_id] ?? null }));
  return { feedback, total: count ?? 0 };
}

/**
 * How many reports nobody has looked at, for the badge on the Feedback tab.
 * A failure costs the badge, not the dashboard (also the minutes after a
 * deploy, before the migration job has made the table).
 */
async function countNewFeedback(supabase: SupabaseClient): Promise<number> {
  const { count, error } = await supabase.from('feedback').select('id', { count: 'exact', head: true }).eq('status', 'new');
  if (error) {
    console.warn('Counting new feedback failed:', error.message);
    return 0;
  }
  return count ?? 0;
}

const LOG_COLUMNS = 'id, created_at, endpoint, model, model_version, status, latency_ms, user_id';

async function getLogsPage(supabase: SupabaseClient, page: number, pageSize: number) {
  const fetchPage = (columns: string) => supabase
    .from('gemini_logs')
    .select(columns, { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(page * pageSize, page * pageSize + pageSize - 1);
  let { data, count, error } = await fetchPage(`${LOG_COLUMNS}, thinking`);
  // Code is live a few minutes before the migration job adds `thinking`
  // (0067); the tab shows the rows without it rather than failing.
  if (error && /thinking/i.test(error.message)) ({ data, count, error } = await fetchPage(LOG_COLUMNS));
  if (error) throw error;

  // The column list is a variable, so supabase-js cannot infer the row shape.
  const rows = (data ?? []) as unknown as { user_id: string | null }[];
  const emailMap = await emailMapFor(supabase, rows.map((l) => l.user_id));
  const logs = rows.map((l) => ({ ...l, user_email: l.user_id ? (emailMap[l.user_id] ?? null) : null }));

  return { logs, total: count ?? 0 };
}

/** Answers 503 for the minutes before the migration job has made the pictures' tables. */
function picturesNotReady(res: VercelResponse, err: unknown) {
  if (err instanceof PicturesNotReadyError) return res.status(503).json({ error: err.message });
  throw err;
}

/**
 * The pictures card's numbers (migration 0093): which image model and default
 * style are set, the recipes that show a painting and have no scene of their
 * own, the scenes somebody sees that lack a style, and the jobs waiting in or
 * failed by Batch mode. Reads only; no AI call (the card collects finished
 * pictures through collect-pictures itself).
 */
async function sketchCountsRoute(res: VercelResponse, auth: string | undefined) {
  await assertAdmin(auth);
  const supabase = getServerSupabase();
  try {
    const [model, style, counts] = await Promise.all([readSketchModel(supabase), readSketchStyle(supabase), pictureCounts(supabase)]);
    return res.status(200).json({ model, style, ...counts });
  } catch (err) {
    return picturesNotReady(res, err);
  }
}

/**
 * One step of the pictures backfill (pictureAdmin.ts): a scene for a few
 * recipes, every style of it queued for Batch mode, then the styles seen
 * scenes lack. Paints nothing at once and takes from nobody's allowance.
 */
async function sketchesRoute(res: VercelResponse, auth: string | undefined, input: unknown) {
  await assertAdmin(auth);
  const parsed = sketchesSchema.safeParse(input ?? {});
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid request' });
  const supabase = getServerSupabase();
  const model = await readSketchModel(supabase);
  if (!model) return res.status(409).json({ error: 'Drawing is off: choose an image model first.' });
  try {
    return res.status(200).json(await backfillStep(supabase, { ...parsed.data, model }));
  } catch (err) {
    return picturesNotReady(res, err);
  }
}

/**
 * One step of the one-time shrink of stored paintings (pictureAdmin.ts): a few
 * files re-encoded in place. No AI, no allowance.
 */
async function shrinkPicturesRoute(res: VercelResponse, auth: string | undefined, input: unknown) {
  await assertAdmin(auth);
  const parsed = shrinkPicturesSchema.safeParse(input ?? {});
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid request' });
  try {
    return res.status(200).json(await shrinkStoredStep(getServerSupabase(), { after: parsed.data.after ?? null, limit: SHRINK_LIMIT }));
  } catch (err) {
    return picturesNotReady(res, err);
  }
}

/** Whether the call carries the schedule's secret (compared in constant time). Never true without one set. */
function isCronCall(authorization: string | undefined): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const given = Buffer.from(authorization ?? '');
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  setCorsHeaders(res);
  if (req.method === 'OPTIONS') return res.status(200).end();

  const auth = req.headers.authorization as string | undefined;

  try {
    // ── GET /api/account?tab=collect-pictures — the daily schedule ────────────
    // Vercel sends `Authorization: Bearer <CRON_SECRET>` itself. Handled before
    // anything that asks for a signed-in person, and never open: with no secret
    // set every call is refused.
    if (req.method === 'GET' && queryParam(req, 'tab') === 'collect-pictures') {
      if (!isCronCall(auth)) return res.status(401).json({ error: 'Unauthorized' });
      return res.status(200).json(await collectBatches(getServerSupabase(), {}));
    }

    // ── The iPhone Shortcut key — any signed-in user, their own key only ──────
    // Handled first and only on these exact tab/action values, so nothing here
    // can fall through to the admin routes or to DELETE (account deletion).
    // The key is shown once on creation; only its hash is stored.
    const shortcutRoute = req.method === 'GET' && queryParam(req, 'tab') === 'shortcut-key'
      ? 'status'
      : req.method === 'POST' && queryParam(req, 'action') === 'shortcut-key'
        ? 'create'
        : req.method === 'POST' && queryParam(req, 'action') === 'shortcut-key-revoke'
          ? 'revoke'
          : null;
    if (shortcutRoute) {
      const userId = await getUserId(auth);
      if (!userId) return res.status(401).json({ error: 'Unauthorized' });
      const supabase = getServerSupabase();
      if (shortcutRoute === 'status') {
        const { data, error } = await supabase.from('shortcut_keys').select('created_at, last_used_at').eq('user_id', userId).maybeSingle();
        if (error) throw error;
        return res.status(200).json({ hasKey: !!data, created_at: data?.created_at ?? null, last_used_at: data?.last_used_at ?? null });
      }
      if (shortcutRoute === 'create') {
        // A new key replaces the old one, which stops working at once.
        const key = newShortcutKey();
        const created_at = new Date().toISOString();
        const { error } = await supabase
          .from('shortcut_keys')
          .upsert({ user_id: userId, key_hash: hashShortcutKey(key), created_at, last_used_at: null }, { onConflict: 'user_id' });
        if (error) throw error;
        return res.status(200).json({ key, created_at });
      }
      const { error } = await supabase.from('shortcut_keys').delete().eq('user_id', userId);
      if (error) throw error;
      return res.status(200).json({ ok: true });
    }

    // ── GET /api/account?tab=whoami — any signed-in user: am I the admin? ─────
    // The app asks rather than comparing an address compiled into its code:
    // that put the admin's address in every visitor's browser.
    // It is also the one call every signed-in load makes, so it records the
    // day the app was opened, for the admin's Usage tab (migration 0075).
    if (req.method === 'GET' && queryParam(req, 'tab') === 'whoami') {
      const userId = await getUserId(auth);
      if (!userId) return res.status(401).json({ error: 'Unauthorized' });
      const supabase = getServerSupabase();
      await recordAppOpen(supabase, userId);
      return res.status(200).json({ isAdmin: await isAdminUser(supabase, userId) });
    }

    // ── GET /api/account?recipeId=… — admin: open one user's full recipe ──────
    // The paginated dashboard only carries card-level fields; this returns the
    // full row (ingredients, instructions, nutrition) for the viewer.
    const viewRecipeId = queryParam(req, 'recipeId');
    if (req.method === 'GET' && viewRecipeId) {
      await assertAdmin(auth);

      const supabase = getServerSupabase();
      // With the service key the painting fields answer for the owner.
      const { data: recipe, error } = await readWithPainting(
        (columns) => supabase.from('recipes').select(columns).eq('id', viewRecipeId).single(),
        RECIPE_SELECT,
      ) as { data: (Record<string, unknown> & { user_id?: string | null }) | null; error: unknown };

      if (error || !recipe) return res.status(404).json({ error: 'Recipe not found' });

      let user_email: string | null = null;
      if (recipe.user_id) {
        const { data: owner } = await supabase.auth.admin.getUserById(recipe.user_id);
        user_email = owner?.user?.email ?? null;
      }

      // Its scenes and every picture's prompt (0093); none before the migration job.
      const scenes = await scenesOfRecipe(supabase, viewRecipeId).catch((err: unknown) => {
        console.warn('Could not read the recipe\'s scenes:', err instanceof Error ? err.message : String(err));
        return [];
      });

      return res.status(200).json({ recipe: withoutNotes(recipe), user_email, scenes });
    }

    // ── GET /api/account — admin dashboard, paginated per tab ─────────────────
    // ── GET /api/account?tab=sketches — admin: the pictures card's numbers ────
    if (req.method === 'GET' && queryParam(req, 'tab') === 'sketches') {
      return await sketchCountsRoute(res, auth);
    }

    if (req.method === 'GET') {
      const adminId = await assertAdmin(auth);
      const supabase = getServerSupabase();
      const tab = queryParam(req, 'tab') ?? 'overview';

      if (tab === 'overview') {
        const [stats, new_feedback] = await Promise.all([getStats(supabase), countNewFeedback(supabase)]);
        return res.status(200).json({ stats: { ...stats, new_feedback } });
      }

      if (tab === 'users') {
        const { page, pageSize } = parsePageParams(req);
        const { users, total } = await getUsersPage(supabase, page, pageSize);
        return res.status(200).json({ users, total });
      }

      if (tab === 'recipes') {
        const { page, pageSize } = parsePageParams(req);
        const search = queryParam(req, 'search')?.trim() || undefined;
        const ownerId = queryParam(req, 'userId') || undefined;
        const { recipes, total } = await getRecipesPage(supabase, page, pageSize, search, ownerId);
        return res.status(200).json({ recipes, total });
      }

      if (tab === 'logs') {
        const { page, pageSize } = parsePageParams(req);
        const { logs, total } = await getLogsPage(supabase, page, pageSize);
        return res.status(200).json({ logs, total });
      }

      if (tab === 'feedback') {
        const { page, pageSize } = parsePageParams(req);
        const { feedback, total } = await getFeedbackPage(supabase, page, pageSize);
        return res.status(200).json({ feedback, total });
      }

      // Every prompt the app sends, made by the functions the endpoints call
      // (promptCatalog.ts), with the model each task runs on. Read-only.
      if (tab === 'prompts') {
        return res.status(200).json({ prompts: promptCatalog(await getSettings(supabase, adminId)) });
      }

      if (tab === 'health') {
        return res.status(200).json(await getHealthOverview(supabase, adminId));
      }

      // Counted in the database by admin_usage() (migration 0075): fetching
      // rows to count them would stop at the API's 1000-row limit.
      if (tab === 'usage') {
        const { data, error } = await supabase.rpc('admin_usage', { p_days: usageDays(queryParam(req, 'days')) });
        if (error) {
          // The minutes after a deploy, before the migration job has run.
          if (error.code === 'PGRST202' || /admin_usage/.test(error.message ?? '')) {
            return res.status(503).json({ error: 'The usage report needs the latest database migration. Try again in a few minutes.' });
          }
          throw error;
        }
        return res.status(200).json({ usage: data });
      }

      return res.status(400).json({ error: 'Invalid tab' });
    }

    // ── POST /api/account?action=health-check — admin: run the live checks ────
    // A POST, not part of the GET above, because it costs something: one small
    // Gemini call per model, an embedding and an Unsplash search. The System
    // tab sends it only when the admin presses "Run check". The calls are
    // logged as health-check, which NON_AI_ENDPOINTS keeps out of the limit.
    if (req.method === 'POST' && queryParam(req, 'action') === 'health-check') {
      const adminId = await assertAdmin(auth);
      const supabase = getServerSupabase();
      // Each run is a paid call per model, outside the daily allowance (it is
      // logged as health-check), so runs are spaced out rather than unlimited.
      const since = new Date(Date.now() - HEALTH_CHECK_SPACING_MS).toISOString();
      const { count: recent, error: recentError } = await supabase.from('gemini_logs').select('id', { count: 'exact', head: true }).eq('endpoint', 'health-check').gte('created_at', since);
      if (recentError) throw recentError;
      if ((recent ?? 0) > 0) return res.status(429).json({ error: 'The check ran less than a minute ago. Please wait a moment before running it again.' });
      const apiKey = resolveApiKey(await getSettings(supabase, adminId));
      const report = await runLiveCheck({ supabase, client: apiKey ? getGeminiClient(apiKey) : null, userId: adminId });
      return res.status(200).json(report);
    }

    // ── POST /api/account?action=models — admin: the models everyone runs on ──
    // The only way to change them. Users read the result from the global
    // settings row (RLS lets them select it, never write it) to see which model
    // each task runs on; getSettings() reads nothing else for models.
    if (req.method === 'POST' && queryParam(req, 'action') === 'models') {
      await assertAdmin(auth);
      const parsed = modelConfigSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid model configuration' });
      }
      const saved = await saveModelConfig(getServerSupabase(), parsed.data);
      return res.status(200).json(saved);
    }

    // ── POST /api/account?action=search-words — admin: backfill ───────────────
    // Recipes tagged before migration 0080 have no German/English search words,
    // and before 0083 no questions for "Ask about this recipe". Each request
    // reads a few recipes missing either (one small AI call each, logged as
    // search-words and not taken from anyone's allowance) and says how many
    // are left; the System tab repeats it until none are. Tags are not touched,
    // and words a recipe already has are kept. `limit: 0` only counts.
    if (req.method === 'POST' && queryParam(req, 'action') === 'search-words') {
      const adminId = await assertAdmin(auth);
      const parsed = searchWordsSchema.safeParse(req.body ?? {});
      if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid request' });
      const supabase = getServerSupabase();
      const missing = () => {
        let q = supabase.from('recipes').select('id', { count: 'exact', head: true }).or(MISSING_READING);
        if (parsed.data.skip.length) q = q.not('id', 'in', `(${parsed.data.skip.join(',')})`);
        return q;
      };
      const before = await missing();
      if (before.error) {
        // The minutes after a deploy, before the migration job has run.
        if (before.error.code === '42703' || /search_keywords|ask_questions|dish_look|sketch_ingredients/.test(before.error.message ?? '')) {
          return res.status(503).json({ error: 'Search words and questions need the latest database migration. Try again in a few minutes.' });
        }
        throw before.error;
      }
      if (parsed.data.limit === 0 || (before.count ?? 0) === 0) {
        return res.status(200).json({ done: 0, failed: [], remaining: before.count ?? 0 });
      }

      let rows = supabase.from('recipes').select('id, title, description, ingredients, instructions, search_keywords, ask_questions, dish_look, sketch_ingredients').or(MISSING_READING);
      if (parsed.data.skip.length) rows = rows.not('id', 'in', `(${parsed.data.skip.join(',')})`);
      const { data: batch, error: batchError } = await rows.order('created_at', { ascending: true }).limit(parsed.data.limit);
      if (batchError) throw batchError;

      const settings = await getSettings(supabase, adminId);
      const apiKey = resolveApiKey(settings);
      if (!apiKey) return res.status(503).json({ error: 'GEMINI_API_KEY is not configured.' });
      const ctx = { supabase, client: getGeminiClient(apiKey), settings, userId: adminId };
      const results = await Promise.allSettled((batch ?? []).map((r) => addSearchWordsAndQuestions(ctx, r)));
      const failed: string[] = [];
      results.forEach((result, i) => {
        if (result.status === 'rejected') {
          failed.push(batch![i].id);
          console.error('Search words and questions failed for recipe', batch![i].id, result.reason);
        }
      });
      const after = await missing();
      if (after.error) throw after.error;
      return res.status(200).json({ done: results.length - failed.length, failed, remaining: Math.max(0, (after.count ?? 0) - failed.length) });
    }

    // ── POST /api/account?action=yield-units — admin: backfill (0088) ─────────
    // Recipes saved before the unit existed had their number read as servings:
    // "50 Portionen" of cookies, "10" for one banana bread, or none for a cake.
    // Each request reads a few likely ones (one small AI call each, logged as
    // yield-unit, from no one's allowance), stores the unit and, where the
    // unit is not servings, the number in it, and estimates the nutrition
    // again when the number changed. Same loop and `skip` as search-words.
    if (req.method === 'POST' && queryParam(req, 'action') === 'yield-units') {
      const adminId = await assertAdmin(auth);
      const parsed = searchWordsSchema.safeParse(req.body ?? {});
      if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid request' });
      const supabase = getServerSupabase();
      const skipped = parsed.data.skip.length ? `(${parsed.data.skip.join(',')})` : null;
      const missing = () => {
        let q = supabase.from('recipes').select('id', { count: 'exact', head: true }).is('yield_unit', null).or(LIKELY_NOT_SERVINGS);
        if (skipped) q = q.not('id', 'in', skipped);
        return q;
      };
      const before = await missing();
      if (before.error) {
        if (before.error.code === '42703' || (before.error.message ?? '').includes('yield_unit')) {
          return res.status(503).json({ error: 'What recipes make needs the latest database migration. Try again in a few minutes.' });
        }
        throw before.error;
      }
      if (parsed.data.limit === 0 || (before.count ?? 0) === 0) {
        return res.status(200).json({ done: 0, changed: 0, failed: [], remaining: before.count ?? 0 });
      }

      let rows = supabase.from('recipes').select('id, title, description, ingredients, instructions, servings, original_servings, nutrition')
        .is('yield_unit', null).or(LIKELY_NOT_SERVINGS);
      if (skipped) rows = rows.not('id', 'in', skipped);
      const { data: batch, error: batchError } = await rows.order('created_at', { ascending: true }).limit(parsed.data.limit);
      if (batchError) throw batchError;

      const settings = await getSettings(supabase, adminId);
      const apiKey = resolveApiKey(settings);
      if (!apiKey) return res.status(503).json({ error: 'GEMINI_API_KEY is not configured.' });
      const ctx = { supabase, client: getGeminiClient(apiKey), settings, userId: adminId };
      const results = await Promise.allSettled((batch ?? []).map((r) => addYieldUnit(ctx, r)));
      const failed: string[] = [];
      let changed = 0;
      results.forEach((result, i) => {
        if (result.status === 'rejected') {
          failed.push(batch![i].id);
          console.error('Yield unit failed for recipe', batch![i].id, result.reason);
        } else if (result.value.yield_unit !== 'servings') {
          changed += 1;
        }
      });
      const after = await missing();
      if (after.error) throw after.error;
      return res.status(200).json({ done: results.length - failed.length, changed, failed, remaining: Math.max(0, (after.count ?? 0) - failed.length) });
    }

    // ── POST /api/account?action=cup-weights — admin: what a cup weighs ───────
    // Recipes read before the AI was asked for it have no estimate for what
    // the app's own list does not know ("1 cup red pepper, diced"), which is
    // then shown in millilitres. Each request looks on from `after`, asks
    // about a few recipes (one small AI call each, logged as cup-weights, from
    // no one's allowance) and says where it stopped (`next`, null at the end).
    if (req.method === 'POST' && queryParam(req, 'action') === 'cup-weights') {
      const adminId = await assertAdmin(auth);
      const parsed = cupWeightsSchema.safeParse(req.body ?? {});
      if (!parsed.success) return res.status(400).json({ error: 'Invalid request' });
      const supabase = getServerSupabase();
      const settings = await getSettings(supabase, adminId);
      const apiKey = resolveApiKey(settings);
      if (!apiKey) return res.status(503).json({ error: 'GEMINI_API_KEY is not configured.' });
      const ctx = { supabase, client: getGeminiClient(apiKey), settings, userId: adminId };
      return res.status(200).json(await cupBackfillStep(ctx, parsed.data.after ?? null));
    }

    // ── Pictures (0093): a person's taps on a recipe's scenes ────────────────
    // new-scene (also Create a picture), repaint, use-scene, delete-pictures,
    // collect-pictures; the logic and the order of checks are in
    // _lib/pictureActions.ts. `draw` is the same as new-scene, kept for a
    // browser on the previous build, which also wants the two columns back.
    const pictureAction = req.method === 'POST' ? queryParam(req, 'action') : undefined;
    if (pictureAction && ['draw', 'new-scene', 'repaint', 'use-scene', 'delete-pictures', 'collect-pictures'].includes(pictureAction)) {
      const userId = await getUserId(auth);
      if (!userId) return res.status(401).json({ error: 'Unauthorized' });
      const supabase = getServerSupabase();
      const body = req.body ?? {};
      if (pictureAction === 'draw' || pictureAction === 'new-scene') {
        const parsed = (pictureAction === 'draw' ? recipeIdSchema : newSceneSchema).safeParse(body);
        if (!parsed.success) return res.status(400).json({ error: 'Invalid request' });
        const done = await newScene(supabase, { recipeId: parsed.data.recipeId, userId });
        if (pictureAction === 'new-scene') return res.status(200).json({ view: done.view });
        return res.status(200).json({ sketch_url: done.picture.url, image_url: done.imageUrl, view: done.view });
      }
      if (pictureAction === 'repaint') {
        const parsed = repaintSchema.safeParse(body);
        if (!parsed.success) return res.status(400).json({ error: 'Invalid request' });
        return res.status(200).json(await repaint(supabase, { ...parsed.data, style: parsed.data.style as PictureStyleId, userId }));
      }
      if (pictureAction === 'use-scene') {
        const parsed = useSceneSchema.safeParse(body);
        if (!parsed.success) return res.status(400).json({ error: 'Invalid request' });
        return res.status(200).json(await chooseScene(supabase, { ...parsed.data, userId }));
      }
      if (pictureAction === 'delete-pictures') {
        const parsed = deletePicturesSchema.safeParse(body);
        if (!parsed.success) return res.status(400).json({ error: 'Invalid request' });
        return res.status(200).json(await deletePictures(supabase, { ...parsed.data, userId }));
      }
      const parsed = collectPicturesSchema.safeParse(body);
      if (!parsed.success) return res.status(400).json({ error: 'Invalid request' });
      return res.status(200).json(await collectPictures(supabase, { ...parsed.data, userId }));
    }

    // ── POST /api/account?action=delete-recipe — a person: delete a recipe ────
    // Own recipes only, as the delete policy allows. Through the server
    // because the browser cannot remove the files the server stored (a
    // drawing, a Shortcut photo, a copied Instagram picture: no owner), and
    // left every other file behind too. A file still shown elsewhere stays.
    if (req.method === 'POST' && queryParam(req, 'action') === 'delete-recipe') {
      const userId = await getUserId(auth);
      if (!userId) return res.status(401).json({ error: 'Unauthorized' });
      const parsed = recipeIdSchema.safeParse(req.body ?? {});
      if (!parsed.success) return res.status(400).json({ error: 'Invalid request' });
      const supabase = getServerSupabase();
      if (!await userOwnsRecipe(supabase, parsed.data.recipeId, userId)) return res.status(403).json({ error: 'Forbidden' });
      return res.status(200).json(await deleteRecipeAndFiles(supabase, parsed.data.recipeId));
    }

    // ── POST /api/account?action=delete-photo — a person: delete a gallery photo ─
    // Own photos only. Through the server because copies of a recipe name the
    // same file, which only the server can check before removing it.
    if (req.method === 'POST' && queryParam(req, 'action') === 'delete-photo') {
      const userId = await getUserId(auth);
      if (!userId) return res.status(401).json({ error: 'Unauthorized' });
      const parsed = imageIdSchema.safeParse(req.body ?? {});
      if (!parsed.success) return res.status(400).json({ error: 'Invalid request' });
      const result = await deletePhotoAndFile(getServerSupabase(), parsed.data.imageId, userId);
      if (result === 'not-found') return res.status(404).json({ error: 'Not found' });
      if (result === 'forbidden') return res.status(403).json({ error: 'Forbidden' });
      return res.status(200).json(result);
    }

    // ── POST /api/account?action=sketch-model — admin: drawings on or off ─────
    // The image model for drawings of dishes (settings.sketch_model, 0085), on
    // the global row like the other models. Null turns drawing off; it is off
    // until set, because image output has no free allowance.
    if (req.method === 'POST' && queryParam(req, 'action') === 'sketch-model') {
      await assertAdmin(auth);
      const parsed = sketchModelSchema.safeParse(req.body ?? {});
      if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid request' });
      await saveSketchModel(getServerSupabase(), parsed.data.model);
      return res.status(200).json({ model: parsed.data.model });
    }

    // ── POST /api/account?action=sketch-style — admin: the default style ──────
    // settings.sketch_style (0092) on the global row: since 0093 the style of
    // everyone who has not chosen their own. Every style is painted with each
    // scene, so switching paints nothing.
    if (req.method === 'POST' && queryParam(req, 'action') === 'sketch-style') {
      await assertAdmin(auth);
      const parsed = sketchStyleSchema.safeParse(req.body ?? {});
      if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid request' });
      await saveSketchStyle(getServerSupabase(), parsed.data.style);
      return res.status(200).json({ style: parsed.data.style });
    }

    // ── POST /api/account?action=sketches — admin: pictures backfill ──────────
    // A scene for each recipe that shows a painting and has none of its own,
    // every style of it queued for Batch mode, then the styles seen scenes
    // lack; a few per request, none painted at once, none from an allowance.
    if (req.method === 'POST' && queryParam(req, 'action') === 'sketches') {
      return await sketchesRoute(res, auth, req.body);
    }

    // ── POST /api/account?action=shrink-pictures — admin: shrink stored paintings ──
    // A few stored .jpg paintings re-encoded in place, from `after` on.
    if (req.method === 'POST' && queryParam(req, 'action') === 'shrink-pictures') {
      return await shrinkPicturesRoute(res, auth, req.body);
    }

    // ── POST /api/account?action=feedback-status — admin: new / seen / done ───
    // People cannot change a report they sent (no update policy, 0078); the
    // admin's handling of it goes through the service key here.
    if (req.method === 'POST' && queryParam(req, 'action') === 'feedback-status') {
      await assertAdmin(auth);
      const parsed = feedbackStatusSchema.safeParse(req.body ?? {});
      if (!parsed.success) return res.status(400).json({ error: 'Invalid feedback status' });
      const { data, error } = await getServerSupabase()
        .from('feedback')
        .update({ status: parsed.data.status })
        .eq('id', parsed.data.id)
        .select('id');
      if (error) throw error;
      if (!data?.length) return res.status(404).json({ error: 'Report not found' });
      return res.status(200).json(parsed.data);
    }

    // ── POST /api/account?action=shortcut-url — admin: a shared Shortcut ──────
    // Stored on the global settings row (migrations 0071, 0072), which every
    // user reads to show an "Add to Shortcuts" button for each Shortcut.
    if (req.method === 'POST' && queryParam(req, 'action') === 'shortcut-url') {
      await assertAdmin(auth);
      const parsed = shortcutUrlSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid link' });
      }
      const url = parsed.data.url || null;
      const { kind } = parsed.data;
      const { error } = await getServerSupabase()
        .from('settings')
        .upsert({ id: GLOBAL_SETTINGS_ID, user_id: null, [SHORTCUT_URL_COLUMNS[kind]]: url }, { onConflict: 'id' });
      if (error) throw error;
      return res.status(200).json({ url, kind });
    }

    // ── PATCH /api/account?recipeId=… — admin: edit any user's recipe ─────────
    // RLS (recipes_update) restricts the browser client to the owner's own rows,
    // so admin edits have to go through the service key here.
    if (req.method === 'PATCH' && viewRecipeId) {
      await assertAdmin(auth);

      const body = (req.body ?? {}) as Record<string, unknown>;

      // Whitelist — never let a request rewrite user_id, id, or created_at
      const EDITABLE = [
        'title', 'description', 'ingredients', 'instructions', 'image_url',
        'servings', 'original_servings', 'yield_unit', 'prep_time_mins', 'cook_time_mins',
        'source_url', 'source_name', 'original_language',
        // Sent with a new picture only: it shows the dish (RecipeForm).
        'cover_shows_dish',
      ] as const;

      const updates: Record<string, unknown> = {};
      for (const field of EDITABLE) {
        if (body[field] !== undefined) updates[field] = body[field];
      }
      if (Object.keys(updates).length === 0) {
        return res.status(400).json({ error: 'No editable fields supplied' });
      }

      const supabase = getServerSupabase();
      const write = () => supabase
        .from('recipes')
        .update(updates)
        .eq('id', viewRecipeId)
        .select('*')
        .single();
      let { data: recipe, error } = await write();
      // The minutes after a deploy before migration 0088: save the rest.
      if (error && 'yield_unit' in updates && (error.code === 'PGRST204' || error.code === '42703') && (error.message ?? '').includes('yield_unit')) {
        delete updates.yield_unit;
        ({ data: recipe, error } = await write());
      }

      if (error) throw error;
      if (!recipe) return res.status(404).json({ error: 'Recipe not found' });

      return res.status(200).json({ recipe: withoutNotes(recipe) });
    }

    // ── DELETE /api/account — delete own account or (admin) any user ──────────
    if (req.method === 'DELETE') {
      const targetUserId = req.query.userId as string | undefined;

      if (targetUserId) {
        await assertAdmin(auth);
        await deleteUserData(getServerSupabase(), targetUserId);
      } else {
        const userId = await getUserId(auth);
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        await deleteUserData(getServerSupabase(), userId);
      }

      return res.status(200).json({ ok: true });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    if (err instanceof HttpError || err instanceof PictureActionError) return res.status(err.status).json({ error: err.message });
    captureException(err);
    console.error('Account error:', err);
    // Never the raw message: a database error names tables and constraints.
    return res.status(500).json({ error: 'Request failed.' });
}
}
