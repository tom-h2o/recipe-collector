import { useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { YieldIcon } from '@/components/recipe/YieldIcon';
import { apiFetch } from '@/lib/api';
import { translateMessage, useT } from '@/i18n';

interface Answer { done: number; changed: number; failed: string[]; remaining: number }

/**
 * Admin → System: what recipes saved before migration 0088 make. Their number
 * was always read as servings, so cookies said "50 servings" and a cake often
 * had none. The server reads the likely ones (baked, no number, more than 8)
 * a few per request; this repeats until none are left, a request fails, or
 * Stop is pressed, like the search-words card beside it. Nothing is sent until
 * the button is pressed.
 */
export function YieldBackfill() {
  const t = useT();
  const [running, setRunning] = useState(false);
  const [done, setDone] = useState(0);
  const [changed, setChanged] = useState(0);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [failed, setFailed] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const stop = useRef(false);

  async function run() {
    stop.current = false;
    setRunning(true);
    setError(null);
    setDone(0);
    setChanged(0);
    setFailed(0);
    const skip: string[] = [];
    try {
      for (;;) {
        const res = await apiFetch('/api/account?action=yield-units', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ limit: 3, skip }),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(translateMessage(body.error ?? 'Request failed.'));
        const answer = body as Answer;
        skip.push(...answer.failed);
        setDone((n) => n + answer.done);
        setChanged((n) => n + answer.changed);
        setFailed(skip.length);
        setRemaining(answer.remaining);
        if (answer.remaining === 0 || answer.done + answer.failed.length === 0 || skip.length >= 200 || stop.current) break;
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('Request failed.'));
    } finally {
      setRunning(false);
    }
  }

  return (
    <section aria-labelledby="yield-units-title" className="rounded-2xl border border-zinc-100 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-5 py-4 space-y-3">
      <h3 id="yield-units-title" className="text-sm font-bold text-zinc-800 dark:text-zinc-100 flex items-center gap-2">
        <YieldIcon unit="pieces" className="w-4 h-4 text-sk-primary dark:text-primary" />
        {t('What existing recipes make')}
      </h3>
      <p className="text-sm text-zinc-500 dark:text-zinc-400 max-w-2xl">
        {t('A recipe now says what its number counts: servings, pieces, a loaf, a cake, a tray or jars. Recipes saved before that were all read as servings, so cookies said “50 servings” and a cake often had no number. This reads the likely ones again (baked, no number, or more than 8): one small AI call per recipe, outside the daily limit. A recipe that stays in servings keeps its number; where the number changes, the nutrition is estimated again.')}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        {running ? (
          <Button variant="outline" onClick={() => { stop.current = true; }} className="gap-1.5">
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            {t('Stop')}
          </Button>
        ) : (
          <Button variant="outline" onClick={run}>{t('Check what recipes make')}</Button>
        )}
        <p role="status" className="text-sm text-zinc-600 dark:text-zinc-300">
          {remaining === null
            ? (running ? t('Working…') : '')
            : remaining === 0 && failed === 0
              ? (done === 0
                ? t('Nothing to check: every likely recipe has its unit.')
                : t('Done. {done} checked, {changed} now counted in something other than servings.', { done, changed }))
              : t('{done} checked, {changed} changed, {remaining} left.', { done, changed, remaining })}
          {failed > 0 && ` ${t('{failed} could not be read.', { failed })}`}
        </p>
      </div>
      {error && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{error}</p>}
    </section>
  );
}
