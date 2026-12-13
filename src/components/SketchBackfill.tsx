import { useEffect, useRef, useState } from 'react';
import { Loader2, PenLine } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { apiFetch } from '@/lib/api';
import { dateLocale, tn, translateMessage, useT } from '@/i18n';
import { SKETCH_MODELS } from '../../shared/sketchModels';
import { DEFAULT_SKETCH_STYLE, PICTURE_STYLES } from '../../shared/sketchPrompt';

interface Result { id: string; title: string; outcome: string; error?: string }
interface Answer { model: string | null; style?: string; drawn: number; restyle?: number; remaining: number; results: Result[] }
interface RestyleAnswer { results: Result[]; remaining: number }

/**
 * Admin → System: drawings of dishes (migration 0085).
 *
 * Off until an image model is chosen here: image output has no free
 * allowance, so the Gemini key needs billing first. Once chosen, every recipe
 * saved without a photo of the dish gets a drawing after it is tagged, and
 * this card draws the ones already there. Opening the card only counts (a GET,
 * no AI call). A drawing that fails leaves the recipe as it was, with its
 * photo; the next run tries again.
 *
 * The style (migration 0092) is what every new picture is made in, for
 * everyone; pictures already made keep theirs until they are drawn again.
 * **Paint again in this style** does that for the recipes whose shown picture
 * is a drawing in another style (a scene's other styles, painted from Task 6 on):
 * each gets one in the chosen style as its picture, and the old one stays
 * among its photos.
 */
export function SketchBackfill() {
  const t = useT();
  const [model, setModel] = useState<string | null>(null);
  const [drawn, setDrawn] = useState<number | null>(null);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [running, setRunning] = useState(false);
  const [savingModel, setSavingModel] = useState(false);
  const [style, setStyle] = useState<string | null>(null);
  const [savingStyle, setSavingStyle] = useState(false);
  const [madeNow, setMadeNow] = useState(0);
  const [failures, setFailures] = useState<Result[]>([]);
  const [otherStyle, setOtherStyle] = useState<number | null>(null);
  const [restyling, setRestyling] = useState(false);
  const [repaintedNow, setRepaintedNow] = useState(0);
  const [restyleFailures, setRestyleFailures] = useState<Result[]>([]);
  const [error, setError] = useState<string | null>(null);
  const stop = useRef(false);
  const busy = running || restyling;

  async function readCounts(): Promise<Answer> {
    const res = await apiFetch('/api/account?tab=sketches');
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(translateMessage(body.error ?? 'Request failed.'));
    return body as Answer;
  }

  useEffect(() => {
    let cancelled = false;
    readCounts()
      .then((answer) => {
        if (cancelled) return;
        setModel(answer.model);
        setStyle(answer.style ?? DEFAULT_SKETCH_STYLE);
        setDrawn(answer.drawn);
        setRemaining(answer.remaining);
        setOtherStyle(answer.restyle ?? 0);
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

  async function chooseStyle(next: string) {
    setSavingStyle(true);
    setError(null);
    try {
      const res = await apiFetch('/api/account?action=sketch-style', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ style: next }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(translateMessage(body.error ?? 'Request failed.'));
      setStyle(next);
      // Which pictures are in another style depends on the style just chosen.
      setRepaintedNow(0);
      setRestyleFailures([]);
      setOtherStyle((await readCounts()).restyle ?? 0);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('Request failed.'));
    } finally {
      setSavingStyle(false);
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
        // A recipe that already has a scene is not asked again either.
        skip.push(...answer.results.filter((r) => r.outcome === 'failed' || r.outcome === 'has-scene').map((r) => r.id));
        setFailures((list) => [...list, ...failed]);
        setMadeNow((n) => n + answer.results.filter((r) => r.outcome === 'painted').length);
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

  async function restyle() {
    stop.current = false;
    setRestyling(true);
    setError(null);
    setRepaintedNow(0);
    setRestyleFailures([]);
    const skip: string[] = [];
    try {
      for (;;) {
        const res = await apiFetch('/api/account?action=restyle', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ limit: 2, skip }),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(translateMessage(body.error ?? 'Request failed.'));
        const answer = body as RestyleAnswer;
        const failed = answer.results.filter((r) => r.outcome === 'failed');
        skip.push(...failed.map((r) => r.id));
        setRestyleFailures((list) => [...list, ...failed]);
        setRepaintedNow((n) => n + answer.results.filter((r) => r.outcome === 'drawn').length);
        setOtherStyle(answer.remaining);
        if (answer.remaining === 0 || answer.results.length === 0 || skip.length >= 200 || stop.current) break;
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('Request failed.'));
    } finally {
      setRestyling(false);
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
        {t('A recipe without a photo of the dish, or whose photo is a cookbook page or a handwritten card, can get a painted or drawn picture of the dish in its place. The photo stays in the recipe\'s gallery. Image models have no free allowance: the Gemini key needs billing, or every drawing fails and the recipe keeps its photo. Off until a model is chosen.')}
      </p>
      <label className="flex flex-wrap items-center gap-3 text-sm text-zinc-700 dark:text-zinc-200">
        <span>{t('Image model')}</span>
        <select
          value={model ?? ''}
          disabled={savingModel || busy}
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
      <div className="space-y-1">
        <label className="flex flex-wrap items-center gap-3 text-sm text-zinc-700 dark:text-zinc-200">
          <span>{t('Picture style')}</span>
          <select
            value={style ?? ''}
            disabled={style === null || savingStyle || busy}
            onChange={(e) => chooseStyle(e.target.value)}
            className="rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-1.5"
          >
            {style === null && <option value="" />}
            {PICTURE_STYLES.filter((s) => s.id !== 'surprise').map((s) => (
              <option key={s.id} value={s.id}>{t(s.label)}</option>
            ))}
          </select>
          {savingStyle && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
        </label>
        <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-2xl">
          {t('New pictures are made in this style, each dish in a setting of its own. Pictures already made keep theirs until they are drawn again.')}
        </p>
      </div>
      {(otherStyle !== null && (otherStyle > 0 || repaintedNow > 0 || restyleFailures.length > 0)) && (
        <div className="space-y-2 rounded-xl bg-zinc-50 dark:bg-zinc-800/50 px-4 py-3">
          {otherStyle > 0 && (
            <p className="text-sm text-zinc-700 dark:text-zinc-200 max-w-2xl">
              {tn(
                otherStyle,
                '{n} recipe shows a picture in another style. Painted again, the new picture becomes its cover; the old one stays among its photos.',
                '{n} recipes show a picture in another style. Painted again, each new picture becomes the cover; the old ones stay among the photos.',
              )}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-3">
            {restyling ? (
              <Button variant="outline" onClick={() => { stop.current = true; }} className="gap-1.5">
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                {t('Stop')}
              </Button>
            ) : otherStyle > 0 && (
              <Button variant="outline" onClick={restyle} disabled={!model || running}>
                {t('Paint again in this style')}
              </Button>
            )}
            {repaintedNow > 0 && (
              <p role="status" className="text-sm text-zinc-600 dark:text-zinc-300">
                {t('{made} new in this run.', { made: repaintedNow })}
              </p>
            )}
          </div>
          {restyleFailures.length > 0 && (
            <div role="alert" className="text-sm text-red-700 dark:text-red-400 space-y-1">
              <p>{t('{failed} could not be painted again; they keep their picture.', { failed: restyleFailures.length })}</p>
              <p className="text-xs break-words">{restyleFailures[0].title}: {restyleFailures[0].error}</p>
            </div>
          )}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        {running ? (
          <Button variant="outline" onClick={() => { stop.current = true; }} className="gap-1.5">
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            {t('Stop')}
          </Button>
        ) : (
          <Button variant="outline" onClick={run} disabled={!model || !remaining || restyling}>{t('Draw missing pictures')}</Button>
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
