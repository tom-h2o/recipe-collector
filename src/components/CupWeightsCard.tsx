import { useId, useRef, useState } from 'react';
import { ChevronDown, CupSoda, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { apiFetch } from '@/lib/api';
import { CUP_GROUP_LABELS, CUP_LABELS, PREPARATION_LABELS } from '@/lib/cupWeightLabels';
import { dateLocale, translateMessage, useT } from '@/i18n';
import { useRecipeStore } from '@/store/recipeStore';
import type { Ingredient } from '@/types';
import { CUP_LIST, cupEntry, type CupGroup, type CupListEntry, type Preparation } from '../../shared/cupWeights';

interface Answer {
  total: number;
  checked: number;
  estimates: { name: string; details: string; grams: number }[];
  updated: { id: string; ingredients: Ingredient[] }[];
  failed: number;
  next: string | null;
}

const GROUPS = Object.keys(CUP_GROUP_LABELS) as CupGroup[];

/** A group's entries by their names in the app's language: the list's own order is the one its patterns are tried in. */
const entriesOf = (group: CupGroup, t: (key: string) => string) =>
  CUP_LIST.filter((e) => e.group === group).sort((a, b) => t(CUP_LABELS[a.id]).localeCompare(t(CUP_LABELS[b.id]), dateLocale('en')));

function ListEntry({ entry }: { entry: CupListEntry }) {
  const t = useT();
  const prepared = Object.entries(entry.prepared ?? {}).filter(([, grams]) => grams !== null) as [Preparation, number][];
  return (
    <li className="flex items-baseline justify-between gap-3 py-1.5 text-sm break-inside-avoid border-b border-zinc-100 dark:border-zinc-800">
      <span className="min-w-0 text-zinc-700 dark:text-zinc-200">
        {t(CUP_LABELS[entry.id])}
        {prepared.length > 0 && (
          <span className="block text-xs text-zinc-500 dark:text-zinc-400">
            {prepared.map(([p, grams]) => `${t(PREPARATION_LABELS[p])} ${grams}\u00a0g`).join(' · ')}
          </span>
        )}
      </span>
      <span className="shrink-0 font-semibold tabular-nums text-zinc-900 dark:text-zinc-50">{entry.grams === 'ml' ? '240 ml' : `${entry.grams} g`}</span>
    </li>
  );
}

/** The list the app weighs cups by (shared/cupWeights.ts). Read-only: a number is changed in the code, with its source. */
function CupList() {
  const t = useT();
  const [name, setName] = useState('');
  const fieldId = useId();
  const match = name.trim() ? cupEntry(name) : null;
  let answer = '';
  if (match?.weight === 'ml') answer = t('1 cup ≈ 240 ml: measured, not weighed');
  else if (match?.weight) {
    const label = t(CUP_LABELS[match.id]);
    // "Walnuts, chopped" is the entry's own name; ground, they are "Walnuts, ground".
    const shown = match.prepared ? `${label.split(',')[0]}, ${t(PREPARATION_LABELS[match.prepared])}` : label;
    answer = t('1 cup ≈ {weight}: {name}', { weight: `${match.weight} g`, name: shown });
  } else if (name.trim()) answer = t('Not on the list: the AI estimates it.');

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <label htmlFor={fieldId} className="block text-sm font-medium text-zinc-700 dark:text-zinc-200">{t('Try an ingredient')}</label>
        <Input id={fieldId} value={name} onChange={(e) => setName(e.target.value)} placeholder={t('e.g. ground almonds')} autoComplete="off" className="max-w-sm" />
        <p data-testid="cup-answer" aria-live="polite" className="min-h-5 text-sm font-medium text-sk-primary dark:text-primary">{answer}</p>
      </div>
      <div className="gap-8 sm:columns-2 space-y-5">
        {GROUPS.map((group) => (
          <div key={group}>
            <h4 className="pb-1 text-xs font-bold text-zinc-500 dark:text-zinc-400 break-after-avoid">{t(CUP_GROUP_LABELS[group])}</h4>
            <ul>{entriesOf(group, t).map((entry) => <ListEntry key={entry.id} entry={entry} />)}</ul>
          </div>
        ))}
      </div>
      <p className="text-xs text-zinc-500 dark:text-zinc-400">
        {t('Grams per US cup (240 ml). Source: US Department of Agriculture (FoodData Central, SR Legacy), coconut flour from King Arthur Baking.')}
      </p>
    </div>
  );
}

/**
 * Admin → System: what a cup weighs. The app's own list, and the button that
 * asks the AI about what recipes read earlier still lack: a few recipes per
 * request, going on from where the last one stopped until the end, a failed
 * request, or Stop. Nothing is sent until it is pressed.
 */
export function CupWeightsCard() {
  const t = useT();
  const [running, setRunning] = useState(false);
  const [total, setTotal] = useState(0);
  const [checked, setChecked] = useState(0);
  const [failed, setFailed] = useState(0);
  const [finished, setFinished] = useState(false);
  const [estimates, setEstimates] = useState<Answer['estimates']>([]);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const stop = useRef(false);
  const listId = useId();

  async function run() {
    stop.current = false;
    setRunning(true);
    setFinished(false);
    setError(null);
    setTotal(0);
    setChecked(0);
    setFailed(0);
    setEstimates([]);
    let after: string | null = null;
    try {
      do {
        const res = await apiFetch('/api/account?action=cup-weights', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ after }),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(translateMessage(body.error ?? 'Request failed.'));
        const answer = body as Answer;
        // The recipes already loaded show it too, and an edit of one keeps it.
        answer.updated.forEach(({ id, ingredients }) => useRecipeStore.getState().mergeRecipe(id, { ingredients }));
        setTotal(answer.total);
        setChecked((n) => n + answer.checked);
        setFailed((n) => n + answer.failed);
        setEstimates((all) => [...all, ...answer.estimates]);
        after = answer.next;
        if (after === null) setFinished(true);
      } while (after !== null && !stop.current);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('Request failed.'));
    } finally {
      setRunning(false);
    }
  }

  const added = estimates.length;
  let progress = '';
  if (finished) progress = added || failed ? t('Done. {checked} recipes checked, {added} weights added.', { checked, added }) : t('Done. {checked} recipes checked, no weight was missing.', { checked });
  else if (checked > 0) progress = t('{checked} of {total} recipes checked, {added} weights added.', { checked, total, added });
  else if (running) progress = t('Working…');

  return (
    <section aria-labelledby="cup-weights-title" className="rounded-2xl border border-zinc-100 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-5 py-4 space-y-3">
      <h3 id="cup-weights-title" className="text-sm font-bold text-zinc-800 dark:text-zinc-100 flex items-center gap-2">
        <CupSoda className="w-4 h-4 text-sk-primary dark:text-primary" aria-hidden="true" />
        {t('What a cup weighs')}
      </h3>
      <p className="text-sm text-zinc-500 dark:text-zinc-400 max-w-2xl">
        {t('Amounts in cups are shown in grams. What weighs much the same in every kitchen comes from the list below. What depends on how it is cut, such as peppers or mushrooms, the AI estimates once when a recipe is read, and the recipe marks it as an estimate.')}
      </p>
      <p className="text-sm text-zinc-500 dark:text-zinc-400 max-w-2xl">
        {t('Recipes read before that lack the estimates and show millilitres instead. This adds them: one small AI call per recipe that needs it, outside the daily limit. Nothing else in the recipe changes.')}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        {running ? (
          <Button variant="outline" onClick={() => { stop.current = true; }} className="gap-1.5">
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            {t('Stop')}
          </Button>
        ) : (
          <Button variant="outline" onClick={run}>{t('Estimate missing weights')}</Button>
        )}
        <p role="status" className="text-sm text-zinc-600 dark:text-zinc-300">
          {progress}
          {failed > 0 && ` ${t('{failed} could not be read.', { failed })}`}
        </p>
      </div>
      {error && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{error}</p>}
      {added > 0 && (
        <ul aria-label={t('Estimated just now')} className="max-h-48 overflow-y-auto rounded-lg bg-zinc-50 dark:bg-zinc-800/50 px-3 py-2 text-sm text-zinc-700 dark:text-zinc-200 space-y-0.5">
          {estimates.map((e, i) => <li key={i}>{`${e.name}${e.details ? `, ${e.details}` : ''}: ${e.grams} g`}</li>)}
        </ul>
      )}
      <button
        type="button"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen(!open)}
        className="flex min-h-11 items-center gap-1.5 text-sm font-semibold text-sk-primary dark:text-primary"
      >
        <ChevronDown className={`w-4 h-4 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
        {open ? t('Hide the list') : t('Show the list ({count})', { count: CUP_LIST.length })}
      </button>
      <div id={listId} hidden={!open}>{open && <CupList />}</div>
    </section>
  );
}
