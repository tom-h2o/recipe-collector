import type { GoogleGenAI } from '@google/genai';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { PictureStyleId } from '../../shared/sketchPrompt.js';
import { getGeminiClient, insertGeminiLog } from './gemini.js';
import { IMAGE_CONFIG, describePicture, promptFor, storePicture, type SceneRow } from './painting.js';
import { pictureFromAnswer } from './sketch.js';
import { captureException } from './sentry.js';
import { resolveApiKey, userCanReadRecipe } from './supabase.js';
import { MAX_TRIES, styleNeed } from './styleNeeds.js';

/**
 * The other styles of a scene go to Gemini's Batch mode (cheaper, finished
 * within hours) and are collected later: when someone opens the overview, when
 * the admin card opens, and once a day by the schedule. A job is a
 * picture_jobs row: waiting, then done or failed. A failed job is sent again
 * with the next batch, until it has been sent MAX_TRIES times, and only while
 * its style still needs it (styleNeeds.ts). Nothing here takes from the
 * allowance; nobody's view changes while a job is waiting (the gap rule shows
 * another picture).
 */

/** At most this many failed jobs are added to one batch. */
const MAX_RETRIED = 50;
/** A waiting job that never got a batch (the function stopped between the two writes) is given up after this. */
const ORPHAN_AFTER_MS = 60 * 60 * 1000;
/** A batch that cannot be read at all is given up after this (Batch mode promises 24 hours). */
const UNREADABLE_AFTER_MS = 72 * 60 * 60 * 1000;
/**
 * How long one collection may go on starting batches and jobs. A function
 * stops at 300 s (Vercel's default; vercel.json sets no maxDuration), and a
 * job is claimed before its picture is stored, so one cut off there would be
 * done without a picture and cost a repaint. What is left stays waiting for
 * the next collection: the first one after the admin's backfill is about 190
 * pictures.
 */
export const COLLECT_BUDGET_MS = 200_000;

type JobRow = {
  id: string; scene_id: string; style: string; variant: string | null; prompt: string;
  batch_name: string | null; status: string; tries: number; choose_for: string | null; requested_at: string;
};

const messageOf = (err: unknown) => (err instanceof Error ? err.message : String(err)).slice(0, 500) || 'Unknown error';

async function markFailed(supabase: SupabaseClient, ids: string[], error: string, tries?: number) {
  if (ids.length === 0) return;
  const { error: updateError } = await supabase.from('picture_jobs')
    .update({ status: 'failed', error, collected_at: new Date().toISOString(), ...(tries === undefined ? {} : { tries }) })
    .in('id', ids);
  if (updateError) throw updateError;
}

const keyOf = (row: { scene_id: string; style: string }) => `${row.scene_id}:${row.style}`;

/** Failed jobs that may still be tried: the scene's own first, so the limit never leaves them out, then any others. */
async function retriableJobs(supabase: SupabaseClient, sceneId: string): Promise<JobRow[]> {
  const read = async (own: boolean) => {
    let query = supabase.from('picture_jobs').select().eq('status', 'failed').lt('tries', MAX_TRIES);
    if (own) query = query.eq('scene_id', sceneId);
    const { data, error } = await query.order('requested_at', { ascending: false }).limit(MAX_RETRIED);
    if (error) throw error;
    return (data ?? []) as JobRow[];
  };
  const [own, others] = await Promise.all([read(true), read(false)]);
  return [...new Map([...own, ...others].map((job) => [job.id, job])).values()].slice(0, MAX_RETRIED);
}

/**
 * The failed jobs to send again: one per style of a scene, and only while the
 * style still needs it (no picture, no job waiting for it, which includes the
 * jobs just made). The others are marked as tried out so they stop coming
 * back; their style has its picture, or a job on its way.
 */
async function stillToResend(supabase: SupabaseClient, failed: JobRow[]): Promise<JobRow[]> {
  if (failed.length === 0) return [];
  const sceneIds = [...new Set(failed.map((job) => job.scene_id))];
  const [pictures, waiting] = await Promise.all([
    supabase.from('scene_pictures').select('scene_id, style').in('scene_id', sceneIds),
    supabase.from('picture_jobs').select('scene_id, style, status, tries').in('scene_id', sceneIds).eq('status', 'waiting'),
  ]);
  if (pictures.error) throw pictures.error;
  if (waiting.error) throw waiting.error;
  const pictured = new Set(((pictures.data ?? []) as { scene_id: string; style: string }[]).map(keyOf));
  const onItsWay = new Set(((waiting.data ?? []) as { scene_id: string; style: string }[]).map(keyOf));

  const resend: JobRow[] = [];
  const dropped: string[] = [];
  const taken = new Set<string>();
  for (const job of failed) {
    const key = keyOf(job);
    const need = styleNeed(pictured.has(key), onItsWay.has(key) ? [{ status: 'waiting', tries: 0 }, job] : [job]);
    if (need === 'resend' && !taken.has(key)) {
      taken.add(key);
      resend.push(job);
    } else {
      dropped.push(job.id);
    }
  }
  if (dropped.length > 0) {
    const { error } = await supabase.from('picture_jobs').update({ tries: MAX_TRIES }).in('id', dropped);
    // Not worth losing the batch over: they are left out again next time.
    if (error) captureException(error);
  }
  return resend;
}

/**
 * Queues the given styles of a scene and sends them, with the failed jobs that
 * may still be tried (stillToResend), as one batch. Callers pass the styles
 * that need a new job (styleNeeds.ts). Never throws: a refused batch marks its
 * jobs failed and returns `queued: 0` with the reason in `error`; nothing to
 * send returns `error: null`.
 */
export async function queueStyles(
  supabase: SupabaseClient,
  input: { scene: SceneRow; styles: PictureStyleId[]; model: string; userId: string | null; client?: GoogleGenAI },
): Promise<{ batchName: string | null; queued: number; error: string | null }> {
  const created: JobRow[] = [];
  try {
    const rows: Record<string, unknown>[] = [];
    for (const style of input.styles) {
      // One style's prompt (Creative asks the AI) failing must not cost the others.
      try {
        const { prompt, variant } = await promptFor(supabase, input.scene, style, null, input.userId);
        rows.push({ scene_id: input.scene.id, style, variant, prompt, status: 'waiting', tries: 0, choose_for: input.userId });
      } catch (err) {
        console.warn(`No prompt for style ${style}:`, messageOf(err));
        captureException(err);
      }
    }
    if (rows.length > 0) {
      const { data, error } = await supabase.from('picture_jobs').insert(rows).select();
      if (error) throw error;
      created.push(...((data ?? []) as JobRow[]));
    }

    const jobs = [...created, ...await stillToResend(supabase, await retriableJobs(supabase, input.scene.id))];
    if (jobs.length === 0) return { batchName: null, queued: 0, error: null };

    try {
      const client = input.client ?? getGeminiClient(resolveApiKey({ gemini_model: '', task_models: {}, temperature_unit: 'C' }));
      const batch = await client.batches.create({
        model: input.model,
        src: jobs.map((job) => ({
          contents: [{ role: 'user', parts: [{ text: job.prompt }] }],
          metadata: { job_id: job.id },
          config: { ...IMAGE_CONFIG, responseModalities: [...IMAGE_CONFIG.responseModalities] },
        })),
        config: { displayName: `pictures-${new Date().toISOString()}` },
      });
      if (!batch.name) throw new Error('The batch came back without a name.');
      for (const job of jobs) {
        const { error } = await supabase.from('picture_jobs')
          .update({ batch_name: batch.name, status: 'waiting', error: null, tries: job.tries + 1 }).eq('id', job.id);
        if (error) throw error;
      }
      return { batchName: batch.name, queued: jobs.length, error: null };
    } catch (err) {
      // Refused (or not recorded): sent again with the next batch, up to the limit.
      await Promise.all(jobs.map((job) => markFailed(supabase, [job.id], messageOf(err), job.tries + 1)));
      captureException(err);
      return { batchName: null, queued: 0, error: messageOf(err) };
    }
  } catch (err) {
    // Whatever went wrong before the batch: no job stays waiting without one.
    try { await markFailed(supabase, created.map((j) => j.id), messageOf(err), 1); } catch { /* the original error is the one to report */ }
    captureException(err);
    return { batchName: null, queued: 0, error: messageOf(err) };
  }
}

type BatchAnswer = {
  metadata?: Record<string, string>;
  response?: Parameters<typeof pictureFromAnswer>[0] & { modelVersion?: string };
  error?: { message?: string };
};

/**
 * Reads the batches of waiting jobs (only one recipe's when given) and stores
 * what finished, until `budgetMs` (COLLECT_BUDGET_MS) has passed: after that
 * no batch is read and no job claimed, and what is left counts as waiting.
 * `now` is injectable for the tests.
 */
export async function collectBatches(
  supabase: SupabaseClient,
  input: { recipeId?: string; client?: GoogleGenAI; budgetMs?: number; now?: () => number },
): Promise<{ done: number; failed: number; waiting: number }> {
  const totals = { done: 0, failed: 0, waiting: 0 };
  const clock = input.now ?? Date.now;
  const started = clock();
  const outOfTime = () => clock() - started >= (input.budgetMs ?? COLLECT_BUDGET_MS);

  const { data: waitingRows, error } = await supabase.from('picture_jobs').select().eq('status', 'waiting');
  if (error) throw error;
  let jobs = (waitingRows ?? []) as JobRow[];
  if (jobs.length === 0) return totals;

  const sceneIds = [...new Set(jobs.map((j) => j.scene_id))];
  const { data: sceneRows, error: sceneError } = await supabase.from('recipe_scenes').select('id, recipe_id, scene, direction, kind').in('id', sceneIds);
  if (sceneError) throw sceneError;
  const scenes = new Map(((sceneRows ?? []) as SceneRow[]).map((s) => [s.id, s]));
  if (input.recipeId) jobs = jobs.filter((j) => scenes.get(j.scene_id)?.recipe_id === input.recipeId);

  // A waiting job with no batch never got one.
  const now = started;
  const orphans = jobs.filter((j) => !j.batch_name && now - new Date(j.requested_at).getTime() > ORPHAN_AFTER_MS);
  await markFailed(supabase, orphans.map((j) => j.id), 'It was never sent to a batch.');
  totals.failed += orphans.length;
  jobs = jobs.filter((j) => !orphans.includes(j));

  const byBatch = new Map<string, JobRow[]>();
  for (const job of jobs) {
    if (!job.batch_name) { totals.waiting += 1; continue; }
    byBatch.set(job.batch_name, [...(byBatch.get(job.batch_name) ?? []), job]);
  }
  if (byBatch.size === 0) return totals;

  const client = input.client ?? getGeminiClient(resolveApiKey({ gemini_model: '', task_models: {}, temperature_unit: 'C' }));

  const batches = [...byBatch];
  for (const [index, [name, batchJobs]] of batches.entries()) {
    if (outOfTime()) {
      // Left for the next collection, still waiting.
      totals.waiting += batches.slice(index).reduce((sum, [, jobs]) => sum + jobs.length, 0);
      break;
    }
    try {
      const batch = await client.batches.get({ name });
      const state = String(batch.state ?? '');
      if (state === 'JOB_STATE_SUCCEEDED') {
        const answers = (batch.dest?.inlinedResponses ?? []) as BatchAnswer[];
        const byJob = new Map<string, BatchAnswer>();
        for (const answer of answers) { const id = answer.metadata?.job_id; if (id) byJob.set(id, answer); }
        for (const [at, job] of batchJobs.entries()) {
          if (outOfTime()) {
            totals.waiting += batchJobs.length - at;
            break;
          }
          const outcome = await collectOne(supabase, job, scenes.get(job.scene_id), byJob.get(job.id), modelName(batch.model));
          if (outcome !== 'lost' && outcome !== 'discarded') totals[outcome] += 1;
        }
        await recordFinish(supabase, name, finishedAt(batch));
      } else if (['JOB_STATE_FAILED', 'JOB_STATE_CANCELLED', 'JOB_STATE_EXPIRED'].includes(state)) {
        const reason = batch.error?.message ? `The batch ${state.replace('JOB_STATE_', '').toLowerCase()}: ${batch.error.message}` : `The batch ${state.replace('JOB_STATE_', '').toLowerCase()}.`;
        totals.failed += await failSent(supabase, batchJobs, scenes, reason.slice(0, 500), batch.model ?? '');
      } else {
        totals.waiting += batchJobs.length;
      }
    } catch (err) {
      const text = messageOf(err);
      const gone = (err as { status?: unknown }).status === 404;
      const old = batchJobs.every((j) => now - new Date(j.requested_at).getTime() > UNREADABLE_AFTER_MS);
      if (gone || old) {
        totals.failed += await failSent(supabase, batchJobs, scenes, gone ? 'The batch no longer exists.' : `The batch could not be read: ${text}`, '');
      } else {
        // Probably a passing fault: asked again next time.
        captureException(err);
        totals.waiting += batchJobs.length;
      }
    }
  }
  return totals;
}

/**
 * When Gemini finished a batch: its end time where reported (the SDK fills it
 * on Google Cloud's platform only), else its last update, which for a finished
 * batch is when it finished. Null when neither is a time.
 */
function finishedAt(batch: { endTime?: string; updateTime?: string }): string | null {
  for (const value of [batch.endTime, batch.updateTime]) {
    const ms = value ? Date.parse(value) : NaN;
    if (Number.isFinite(ms)) return new Date(ms).toISOString();
  }
  return null;
}

/**
 * Writes a batch's finish time on the pictures it stored, for the admin card's
 * average. Never throws: before migration 0094 there is no column, and a
 * missing time costs only the average, never a picture.
 */
async function recordFinish(supabase: SupabaseClient, batchName: string, at: string | null) {
  if (!at) return;
  try {
    const { error } = await supabase.from('picture_jobs').update({ finished_at: at })
      .eq('batch_name', batchName).eq('status', 'done').is('finished_at', null);
    const noColumn = error && (error.code === '42703' || error.code === 'PGRST204') && (error.message ?? '').includes('finished_at');
    if (error && !noColumn) captureException(error);
  } catch (err) {
    captureException(err);
  }
}

/** The batch reports `models/<id>`; the log and the admin's breakdown use the plain id. */
const modelName = (model: string | undefined) => (model ?? '').replace(/^models\//, '');

/** Logs one failed picture of a batch that was really sent. */
async function logFailure(supabase: SupabaseClient, job: JobRow, recipeId: string | null, model: string, errorMessage: string) {
  await insertGeminiLog(supabase, {
    endpoint: 'sketch-batch',
    model,
    model_version: null,
    attempts: 1,
    status: 'error',
    latency_ms: 0,
    input: job.prompt,
    output: null,
    input_preview: job.prompt.substring(0, 300),
    output_preview: null,
    error_message: errorMessage,
    recipe_id: recipeId,
    // Not the person's: the job row keeps who asked, and a log row with a user would count as their AI call and activity.
    user_id: null,
  });
}

/** Fails sent jobs that are still waiting (a second run may have got there first), one log row each. Returns how many this run failed. */
async function failSent(supabase: SupabaseClient, jobs: JobRow[], scenes: Map<string, SceneRow>, reason: string, model: string): Promise<number> {
  let count = 0;
  for (const job of jobs) {
    const { data, error } = await supabase.from('picture_jobs')
      .update({ status: 'failed', error: reason, collected_at: new Date().toISOString() })
      .eq('id', job.id).eq('status', 'waiting').select('id');
    if (error) throw error;
    if ((data ?? []).length === 0) continue;
    count += 1;
    await logFailure(supabase, job, scenes.get(job.scene_id)?.recipe_id ?? null, model, reason);
  }
  return count;
}

/** One job's answer: stored and done, or failed with the reason. Never throws. One log row either way. */
async function collectOne(
  supabase: SupabaseClient,
  job: JobRow,
  scene: SceneRow | undefined,
  answer: BatchAnswer | undefined,
  model: string,
): Promise<'done' | 'failed' | 'lost' | 'discarded'> {
  // Claimed before anything is stored: the schedule, the overview and the admin
  // card may collect at the same time, and only one of them may store the picture.
  const { data: claimed, error: claimError } = await supabase.from('picture_jobs')
    .update({ status: 'done', error: null, collected_at: new Date().toISOString() })
    .eq('id', job.id).eq('status', 'waiting').select('id');
  if (claimError) throw claimError;
  if ((claimed ?? []).length === 0) return 'lost';

  let modelVersion: string | null = null;
  let output: string | null = null;
  let errorMessage: string | null = null;
  try {
    if (!scene) throw new Error('The scene no longer exists.');
    if (!answer) throw new Error('The batch gave no answer for this picture.');
    if (answer.error) throw new Error(answer.error.message || 'The image model could not paint this picture.');
    modelVersion = answer.response?.modelVersion ?? null;
    // Painted meanwhile (Paint now): the scene has this style and variant, so a late batch picture would only be a duplicate.
    const { data: existing, error: existingError } = await supabase.from('scene_pictures').select('style, variant').eq('scene_id', job.scene_id).limit(200);
    if (existingError) throw existingError;
    if (((existing ?? []) as { style: string; variant: string | null }[]).some((p) => p.style === job.style && (p.variant ?? null) === (job.variant ?? null))) {
      const { error: discardError } = await supabase.from('picture_jobs').update({ status: 'discarded' }).eq('id', job.id);
      // Before 0095 the check refuses the status (23514): the job stays done, and nothing is stored either way.
      if (discardError && (discardError as { code?: string }).code !== '23514') throw discardError;
      output = 'Discarded: painted meanwhile';
      return 'discarded';
    }
    const picture = pictureFromAnswer(answer.response ?? {});
    output = describePicture(picture);
    // A job's person may since have been disconnected from the recipe's owner: no choice then.
    const chooseFor = job.choose_for && await userCanReadRecipe(supabase, scene.recipe_id, job.choose_for) ? job.choose_for : null;
    await storePicture(supabase, { scene, style: job.style, variant: job.variant, prompt: job.prompt, picture, userId: job.choose_for, chooseFor, onShrunk: (stored) => { output = describePicture(picture, stored); } });
    return 'done';
  } catch (err) {
    errorMessage = messageOf(err);
    try { await markFailed(supabase, [job.id], errorMessage); } catch (markError) { captureException(markError); }
    return 'failed';
  } finally {
    await insertGeminiLog(supabase, {
      endpoint: 'sketch-batch',
      model,
      model_version: modelVersion,
      attempts: 1,
      status: errorMessage ? 'error' : 'success',
      latency_ms: 0,
      input: job.prompt,
      output,
      input_preview: job.prompt.substring(0, 300),
      output_preview: output,
      error_message: errorMessage,
      recipe_id: scene?.recipe_id ?? null,
      // Not the person's: the job row keeps who asked, and a log row with a user would count as their AI call and activity.
      user_id: null,
    });
  }
}
