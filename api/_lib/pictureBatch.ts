import type { GoogleGenAI } from '@google/genai';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { PictureStyleId } from '../../shared/sketchPrompt.js';
import { getGeminiClient, insertGeminiLog } from './gemini.js';
import { IMAGE_CONFIG, promptFor, storePicture, type SceneRow } from './painting.js';
import { pictureFromAnswer } from './sketch.js';
import { captureException } from './sentry.js';
import { resolveApiKey, userCanReadRecipe } from './supabase.js';

/**
 * The other styles of a scene go to Gemini's Batch mode (cheaper, finished
 * within hours) and are collected later: when someone opens the overview, when
 * the admin card opens, and once a day by the schedule. A job is a
 * picture_jobs row: waiting, then done or failed. A failed job is sent again
 * with the next batch, until it has been sent MAX_TRIES times. Nothing here
 * takes from the allowance; nobody's view changes while a job is waiting (the
 * gap rule shows another picture).
 */

/** A job is sent at most this many times; after that its style counts as missing for the admin's backfill. */
export const MAX_TRIES = 3;
/** At most this many failed jobs are added to one batch. */
const MAX_RETRIED = 50;
/** A waiting job that never got a batch (the function stopped between the two writes) is given up after this. */
const ORPHAN_AFTER_MS = 60 * 60 * 1000;
/** A batch that cannot be read at all is given up after this (Batch mode promises 24 hours). */
const UNREADABLE_AFTER_MS = 72 * 60 * 60 * 1000;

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

/**
 * Queues the given styles of a scene and sends them, with every failed job that
 * may still be tried, as one batch. Never throws: a refused batch marks its
 * jobs failed and returns `queued: 0`.
 */
export async function queueStyles(
  supabase: SupabaseClient,
  input: { scene: SceneRow; styles: PictureStyleId[]; model: string; userId: string | null; client?: GoogleGenAI },
): Promise<{ batchName: string | null; queued: number }> {
  const created: JobRow[] = [];
  try {
    const rows: Record<string, unknown>[] = [];
    for (const style of input.styles) {
      // One style's prompt (Surprise me asks the AI) failing must not cost the others.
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

    const { data: failedBefore, error: failedError } = await supabase.from('picture_jobs').select().eq('status', 'failed').lt('tries', MAX_TRIES).limit(MAX_RETRIED);
    if (failedError) throw failedError;
    const jobs = [...created, ...((failedBefore ?? []) as JobRow[])];
    if (jobs.length === 0) return { batchName: null, queued: 0 };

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
      return { batchName: batch.name, queued: jobs.length };
    } catch (err) {
      // Refused (or not recorded): sent again with the next batch, up to the limit.
      await Promise.all(jobs.map((job) => markFailed(supabase, [job.id], messageOf(err), job.tries + 1)));
      captureException(err);
      return { batchName: null, queued: 0 };
    }
  } catch (err) {
    // Whatever went wrong before the batch: no job stays waiting without one.
    try { await markFailed(supabase, created.map((j) => j.id), messageOf(err), 1); } catch { /* the original error is the one to report */ }
    captureException(err);
    return { batchName: null, queued: 0 };
  }
}

type BatchAnswer = {
  metadata?: Record<string, string>;
  response?: Parameters<typeof pictureFromAnswer>[0] & { modelVersion?: string };
  error?: { message?: string };
};

/** Reads the batches of waiting jobs (only one recipe's when given) and stores what finished. */
export async function collectBatches(
  supabase: SupabaseClient,
  input: { recipeId?: string; client?: GoogleGenAI },
): Promise<{ done: number; failed: number; waiting: number }> {
  const totals = { done: 0, failed: 0, waiting: 0 };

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
  const now = Date.now();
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

  for (const [name, batchJobs] of byBatch) {
    try {
      const batch = await client.batches.get({ name });
      const state = String(batch.state ?? '');
      if (state === 'JOB_STATE_SUCCEEDED') {
        const answers = (batch.dest?.inlinedResponses ?? []) as BatchAnswer[];
        const byJob = new Map<string, BatchAnswer>();
        for (const answer of answers) { const id = answer.metadata?.job_id; if (id) byJob.set(id, answer); }
        for (const job of batchJobs) {
          const outcome = await collectOne(supabase, job, scenes.get(job.scene_id), byJob.get(job.id), modelName(batch.model));
          if (outcome !== 'lost') totals[outcome] += 1;
        }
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
): Promise<'done' | 'failed' | 'lost'> {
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
    const picture = pictureFromAnswer(answer.response ?? {});
    output = `${picture.mimeType}, ${Math.round(picture.bytes.length / 1024)} KB`;
    // A job's person may since have been disconnected from the recipe's owner: no choice then.
    const chooseFor = job.choose_for && await userCanReadRecipe(supabase, scene.recipe_id, job.choose_for) ? job.choose_for : null;
    await storePicture(supabase, { scene, style: job.style, variant: job.variant, prompt: job.prompt, picture, userId: job.choose_for, chooseFor });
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
