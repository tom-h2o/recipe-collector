import { PICTURE_STYLE_IDS, type PictureStyleId } from '../../shared/sketchPrompt.js';

/**
 * What one style of a scene still needs (migration 0093). The one rule for
 * every path that queues pictures: a person's (pictureActions.ts), the
 * admin's backfill (pictureAdmin.ts), and queueStyles when it sends failed
 * jobs again (pictureBatch.ts). Kept apart from pictureBatch.ts so that tests
 * which replace the batch still run the real rule.
 *
 * - nothing: the style has a picture in the scene, or a job is waiting for it;
 * - resend: a failed job may still be tried (sent fewer than MAX_TRIES times).
 *   That job goes out again with the next batch, never a new one beside it,
 *   or the scene would get the style twice;
 * - fresh: no job can still bring it (there is none, or each is done or was
 *   sent MAX_TRIES times): a new job.
 */

/** A job is sent at most this many times; after that its style needs a new job. */
export const MAX_TRIES = 3;

export interface JobState { style: string; status: string; tries: number }

export type StyleNeed = 'nothing' | 'resend' | 'fresh';

/** Whether a job is sent again with the next batch. */
export const mayRetry = (job: { status: string; tries: number }) => job.status === 'failed' && job.tries < MAX_TRIES;

/** What one style needs, from whether the scene has a picture of it and the style's jobs. */
export function styleNeed(hasPicture: boolean, jobs: readonly { status: string; tries: number }[]): StyleNeed {
  if (hasPicture || jobs.some((job) => job.status === 'waiting')) return 'nothing';
  return jobs.some(mayRetry) ? 'resend' : 'fresh';
}

/** A scene's styles that need a new job, and those whose failed job is sent again. */
export function sceneNeeds(pictureStyles: Iterable<string>, jobs: readonly JobState[]): { fresh: PictureStyleId[]; resend: PictureStyleId[] } {
  const have = new Set(pictureStyles);
  const fresh: PictureStyleId[] = [];
  const resend: PictureStyleId[] = [];
  for (const style of PICTURE_STYLE_IDS) {
    const need = styleNeed(have.has(style), jobs.filter((job) => job.style === style));
    if (need === 'fresh') fresh.push(style);
    else if (need === 'resend') resend.push(style);
  }
  return { fresh, resend };
}
