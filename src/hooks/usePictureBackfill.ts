import { useCallback, useEffect, useRef, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { t, translateMessage } from '@/i18n';
import { DEFAULT_SKETCH_STYLE } from '../../shared/sketchPrompt';

/** What GET /api/account?tab=sketches answers (api/_lib/pictureAdmin.ts). */
export interface PictureCounts {
  /** Recipes that show a painting and have no scene of their own. */
  candidates: number;
  /** Scenes of their own that lack a style: no picture and no job waiting for it. */
  missing: number;
  /** Pictures in Batch mode, waiting to be collected. */
  waiting: number;
  failed: number;
  /** Delivered by Batch mode in the last 7 days. */
  arrived: number;
  /** Of those, the ones with Gemini's finish time (kept since migration 0094). */
  timed: number;
  /** Gemini's average from order to finish over the timed ones; null: none timed. */
  averageSeconds: number | null;
}

export interface BackfillResult { id: string; title: string; outcome: 'queued' | 'failed'; error?: string }
export interface Collected { done: number; failed: number; waiting: number }

/** Recipes and scenes per request of the backfill (the server allows up to 10). */
const PER_REQUEST = 5;
/** A run stops once it has left this many out: the server takes no longer list. */
const MAX_SKIPPED = 200;

async function send<T>(url: string, body?: unknown): Promise<T> {
  const res = await apiFetch(url, body === undefined ? undefined : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const answer = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(translateMessage(answer.error ?? 'Request failed.'));
  return answer as T;
}

const messageOf = (err: unknown) => (err instanceof Error ? err.message : t('Request failed.'));

/**
 * The state of Admin → System → Pictures of dishes (migration 0093): the
 * counts, the image model, the default style, a backfill run and collecting.
 * Opening it reads the counts and collects what Batch mode has finished,
 * once; nothing else calls an AI until the admin presses a button.
 */
export function usePictureBackfill() {
  const [counts, setCounts] = useState<PictureCounts | null>(null);
  const [model, setModel] = useState<string | null>(null);
  const [style, setStyle] = useState<string | null>(null);
  const [savingModel, setSavingModel] = useState(false);
  const [savingStyle, setSavingStyle] = useState(false);
  const [running, setRunning] = useState(false);
  const [queuedNow, setQueuedNow] = useState(0);
  const [failures, setFailures] = useState<BackfillResult[]>([]);
  /** Why Batch mode refused every batch of the step that stopped the run. */
  const [refused, setRefused] = useState<string | null>(null);
  const [collecting, setCollecting] = useState(false);
  const [collected, setCollected] = useState<Collected | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [shrinking, setShrinking] = useState(false);
  const [shrinkChecked, setShrinkChecked] = useState(0);
  const [shrinkResult, setShrinkResult] = useState<{ shrunk: number; savedBytes: number; failed: number } | null>(null);
  const stop = useRef(false);
  const collectedOnOpen = useRef(false);

  const readCounts = useCallback(async () => {
    const answer = await send<PictureCounts & { model: string | null; style?: string }>('/api/account?tab=sketches');
    setModel(answer.model);
    // Answered before migration 0092: the default.
    setStyle(answer.style ?? DEFAULT_SKETCH_STYLE);
    setCounts({
      candidates: answer.candidates ?? 0, missing: answer.missing ?? 0, waiting: answer.waiting ?? 0, failed: answer.failed ?? 0,
      arrived: answer.arrived ?? 0, timed: answer.timed ?? 0, averageSeconds: answer.averageSeconds ?? null,
    });
  }, []);

  /** Collects every finished batch (the admin's collect: no recipe named). Quiet on opening. */
  const collect = useCallback(async (quiet = false) => {
    if (!quiet) { setCollecting(true); setError(null); }
    try {
      const done = await send<Partial<Collected>>('/api/account?action=collect-pictures', {});
      const result = { done: done.done ?? 0, failed: done.failed ?? 0, waiting: done.waiting ?? 0 };
      if (!quiet) setCollected(result);
      if (!quiet || result.done > 0 || result.failed > 0) await readCounts();
    } catch (err) {
      // On opening the counts say what is wrong; a press says it here.
      if (quiet) console.warn('Collecting pictures failed:', messageOf(err));
      else setError(messageOf(err));
    } finally {
      if (!quiet) setCollecting(false);
    }
  }, [readCounts]);

  useEffect(() => {
    readCounts().catch((err) => setError(messageOf(err)));
    // Once, also where React runs effects twice in development.
    if (collectedOnOpen.current) return;
    collectedOnOpen.current = true;
    void collect(true);
  }, [readCounts, collect]);

  async function chooseModel(next: string | null) {
    setSavingModel(true);
    setError(null);
    try {
      await send('/api/account?action=sketch-model', { model: next });
      setModel(next);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setSavingModel(false);
    }
  }

  async function chooseStyle(next: string) {
    setSavingStyle(true);
    setError(null);
    try {
      await send('/api/account?action=sketch-style', { style: next });
      setStyle(next);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setSavingStyle(false);
    }
  }

  /**
   * Scenes and their styles, a few per request, until none are left; a
   * failure is left out of the rest of the run. A step whose every batch Batch
   * mode refused ends the run: going on would only write scenes for a refusing
   * API. What it left is sent again by the next run.
   */
  async function run() {
    stop.current = false;
    setRunning(true);
    setError(null);
    setRefused(null);
    setQueuedNow(0);
    setFailures([]);
    const skip: string[] = [];
    try {
      for (;;) {
        const step = await send<{ results: BackfillResult[]; remaining: number; refused?: string }>('/api/account?action=sketches', { limit: PER_REQUEST, skip });
        const failed = step.results.filter((r) => r.outcome === 'failed');
        skip.push(...failed.map((r) => r.id));
        setFailures((list) => [...list, ...failed]);
        setQueuedNow((n) => n + step.results.filter((r) => r.outcome === 'queued').length);
        if (step.refused) { setRefused(step.refused); break; }
        if (step.remaining === 0 || step.results.length === 0 || skip.length >= MAX_SKIPPED || stop.current) break;
      }
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setRunning(false);
    }
    await readCounts().catch((err) => setError(messageOf(err)));
  }

  /**
   * The one-time shrink of stored paintings: a few files per request, each
   * replaced in place when at least 20 % smaller, until the server has none
   * left. A file that failed is left as it was; running it again is harmless.
   */
  async function shrink() {
    setShrinking(true);
    setError(null);
    setShrinkResult(null);
    setShrinkChecked(0);
    const total = { shrunk: 0, savedBytes: 0, failed: 0 };
    try {
      let after: string | null = null;
      for (;;) {
        const step: { checked: number; shrunk: number; savedBytes: number; failed: string[]; next: string | null } =
          await send('/api/account?action=shrink-pictures', { after });
        total.shrunk += step.shrunk;
        total.savedBytes += step.savedBytes;
        total.failed += step.failed.length;
        setShrinkChecked((n) => n + step.checked);
        setShrinkResult({ ...total });
        if (step.next === null) break;
        after = step.next;
      }
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setShrinking(false);
    }
  }

  return {
    counts, model, style, savingModel, savingStyle, running, queuedNow, failures, refused, collecting, collected, error,
    shrinking, shrinkChecked, shrinkResult, shrink,
    chooseModel, chooseStyle, run, collect: () => collect(false), stop: () => { stop.current = true; },
  };
}
