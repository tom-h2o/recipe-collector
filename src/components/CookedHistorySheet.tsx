import { useEffect, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { Sheet } from '@/components/Sheet';
import { dateLocale, useT } from '@/i18n';
import { localDay } from '@/lib/cookedAgo';
import type { CookedHistory } from '@/hooks/useCookedHistory';

interface Props {
  open: boolean;
  onClose: () => void;
  history: CookedHistory;
}

function longDate(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(dateLocale(), { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' });
}

/**
 * The days the reader cooked a recipe (migration 0097), newest first: remove a
 * wrong one, add one that was forgotten. Nested in the recipe's dialog, so
 * Escape closes this sheet only.
 */
export function CookedHistorySheet({ open, onClose, history }: Props) {
  const t = useT();
  const [adding, setAdding] = useState(false);
  const [day, setDay] = useState('');
  const { days, loadDays, unmark, addDay, busy, error } = history;

  useEffect(() => {
    if (open) void loadDays();
  }, [open, loadDays]);

  function close() {
    setAdding(false);
    setDay('');
    onClose();
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!day || day > localDay()) return;
    try {
      await addDay(day);
      setAdding(false);
      setDay('');
    } catch { /* said in the sheet */ }
  }

  return (
    <Sheet open={open} onClose={close} title={t('Cooked')} description={t('The days you cooked this recipe.')} nested>
      {error && <p role="alert" className="mb-3 text-sm font-sans text-destructive">{error}</p>}
      {days === null ? (
        <p className="text-sm font-sans text-sk-on-surface-variant dark:text-muted-foreground">{t('Loading…')}</p>
      ) : days.length === 0 ? (
        <p className="text-sm font-sans text-sk-on-surface-variant dark:text-muted-foreground">{t('Not cooked yet.')}</p>
      ) : (
        <ul className="-mx-2 space-y-0.5" aria-label={t('Days cooked')}>
          {days.map((d) => (
            <li key={d} className="flex items-center gap-2 px-2 py-1 rounded-xl hover:bg-sk-surface-low dark:hover:bg-muted">
              <span className="flex-1 min-w-0 text-sm font-sans text-sk-on-surface dark:text-foreground">{longDate(d)}</span>
              <button
                type="button"
                disabled={busy}
                onClick={() => { void unmark(d).catch(() => {}); }}
                aria-label={t('Remove {date}', { date: longDate(d) })}
                className="w-11 h-11 shrink-0 rounded-full flex items-center justify-center text-sk-outline hover:text-destructive hover:bg-destructive/10 disabled:opacity-50"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-4">
        {adding ? (
          <form onSubmit={add} className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              value={day}
              max={localDay()}
              onChange={(e) => setDay(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setAdding(false); } }}
              aria-label={t('Day cooked')}
              className="flex-1 min-w-0 h-11 px-4 rounded-xl border-0 bg-sk-surface-highest dark:bg-input text-sm font-sans text-sk-on-surface dark:text-foreground focus:outline-none focus:ring-2 focus:ring-sk-primary/30"
            />
            <button
              type="submit"
              disabled={!day || busy}
              className="h-11 px-5 rounded-full bg-sk-primary dark:bg-primary text-white dark:text-primary-foreground text-sm font-semibold font-sans disabled:opacity-50"
            >{t('Add')}</button>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="min-h-11 inline-flex items-center gap-2 px-2 rounded-xl text-sm font-semibold font-sans text-sk-primary dark:text-primary hover:bg-sk-primary-fixed/30 dark:hover:bg-primary/15"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            {t('Add another day')}
          </button>
        )}
      </div>
    </Sheet>
  );
}
