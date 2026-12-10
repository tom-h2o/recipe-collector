import { useEffect, useRef, useState } from 'react';
import { Loader2, PenLine } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { apiFetch } from '@/lib/api';
import { dateLocale, translateMessage, useT } from '@/i18n';
import { SKETCH_MODELS } from '../../shared/sketchModels';

interface Result { id: string; title: string; outcome: string; error?: string }
interface Answer { model: string | null; drawn: number; remaining: number; results: Result[] }

/**
 * Admin → System: drawings of dishes (migration 0085).
 *
 * Off until an image model is chosen here: image output has no free
 * allowance, so the Gemini key needs billing first. Once chosen, every recipe
 * saved without a photo of the dish gets a drawing after it is tagged, and
 * this card draws the ones already there. Opening the card only counts (a GET,
 * no AI call). A drawing that fails leaves the recipe as it was, with its
 * photo; the next run tries again.
 */
export function SketchBackfill() {
  const t = useT();
  const [model, setModel] = useState<string | null>(null);
  const [drawn, setDrawn] = useState<number | null>(null);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [running, setRunning] = useState(false);
  const [savingModel, setSavingModel] = useState(false);
  const [madeNow, setMadeNow] = useState(0);
  const [failures, setFailures] = useState<Result[]>([]);
  const [error, setError] = useState<string | null>(null);
  const stop = useRef(false);

  useEffect(() => {
    let cancelled = false;
    apiFetch('/api/account?tab=sketches')
      .then(async (res) => {
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(translateMessage(body.error ?? 'Request failed.'));
        if (cancelled) return;
        const answer = body as Answer;
        setModel(answer.model);
        setDrawn(answer.drawn);
        setRemaining(answer.remaining);
      })
      .catch((err) => { if (!cancelled) setError(err instanceof Error ? err.message : String(err)); });
    return () => { cancelled = true; };
  }, []);

  async function chooseModel(next: string | null) {
    setSavingModel(true);
    setError(null);
    try {
      const res = await apiFetch('/api/account?action=sketch-model', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: next }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(translateMessage(body.error ?? 'Request failed.'));
      setModel(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('Request failed.'));
    } finally {
      setSavingModel(false);
    }
  }

  async function run() {
    stop.current = false;
    setRunning(true);
    setError(null);
    setMadeNow(0);
    setFailures([]);
    const skip: string[] = [];
    try {
      for (;;) {
        const res = await apiFetch('/api/account?action=sketches', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ limit: 2, skip }),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(translateMessage(body.error ?? 'Request failed.'));
        const answer = body as Answer;
        const failed = answer.results.filter((r) => r.outcome === 'failed');
        skip.push(...failed.map((r) => r.id));
        setFailures((list) => [...list, ...failed]);
        setMadeNow((n) => n + answer.results.filter((r) => r.outcome === 'drawn').length);
        setDrawn(answer.drawn);
        setRemaining(answer.remaining);
        if (answer.remaining === 0 || answer.results.length === 0 || skip.length >= 200 || stop.current) break;
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('Request failed.'));
    } finally {
      setRunning(false);
    }
  }

  const cents = (value: number) => value.toLocaleString(dateLocale(), { maximumFractionDigits: 1 });

  return (
    <section aria-labelledby="sketches-title" className="rounded-2xl border border-zinc-100 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-5 py-4 space-y-3">
      <h3 id="sketches-title" className="text-sm font-bold text-zinc-800 dark:text-zinc-100 flex items-center gap-2">
        <PenLine className="w-4 h-4 text-sk-primary dark:text-primary" aria-hidden="true" />
        {t('Drawings of dishes')}
      </h3>
      <p className="text-sm text-zinc-500 dark:text-zinc-400 max-w-2xl">
        {t('A recipe without a photo of the dish, or whose photo is a cookbook page or a handwritten card, can get a simple drawing in its place. The photo stays in the recipe\'s gallery. Image models have no free allowance: the Gemini key needs billing, or every drawing fails and the recipe keeps its photo. Off until a model is chosen.')}
      </p>
      <label className="flex flex-wrap items-center gap-3 text-sm text-zinc-700 dark:text-zinc-200">
        <span>{t('Image model')}</span>
        <select
          value={model ?? ''}
          disabled={savingModel || running}
          onChange={(e) => chooseModel(e.target.value || null)}
          className="rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-1.5"
        >
          <option value="">{t('Off')}</option>
          {SKETCH_MODELS.map((m) => (
            <option key={m.id} value={m.id}>
              {t('{model}, about {cents} ct a picture', { model: m.label, cents: cents(m.centsPerPicture) })}
            </option>
          ))}
        </select>
        {savingModel && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
      </label>
      <div className="flex flex-wrap items-center gap-3">
        {running ? (
          <Button variant="outline" onClick={() => { stop.current = true; }} className="gap-1.5">
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            {t('Stop')}
          </Button>
        ) : (
          <Button variant="outline" onClick={run} disabled={!model || !remaining}>{t('Draw missing pictures')}</Button>
        )}
        <p role="status" className="text-sm text-zinc-600 dark:text-zinc-300">
          {remaining === null
            ? ''
            : t('{drawn} drawn so far, {remaining} recipes to look at.', { drawn: drawn ?? 0, remaining })}
          {madeNow > 0 && ` ${t('{made} new in this run.', { made: madeNow })}`}
        </p>
      </div>
      {failures.length > 0 && (
        <div role="alert" className="text-sm text-red-700 dark:text-red-400 space-y-1">
          <p>{t('{failed} could not be drawn; they keep their photo.', { failed: failures.length })}</p>
          <p className="text-xs break-words">{failures[0].title}: {failures[0].error}</p>
        </div>
      )}
      {error && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{error}</p>}
    </section>
  );
}
