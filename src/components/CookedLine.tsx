import { Check, ChefHat } from 'lucide-react';
import { useT } from '@/i18n';
import { cn } from '@/lib/utils';
import { cookedAgo, cookedCount } from '@/lib/cookedAgo';

interface Props {
  last: string | null;
  count: number;
  cookedToday: boolean;
  busy: boolean;
  /** Opens the sheet with every day. */
  onOpenHistory: () => void;
  /** "Cooked today": marks it, or says it already is. */
  onMark: () => void;
}

/**
 * Under the recipe's title (migration 0097): when the reader last cooked it
 * and how often, which opens the days, and **Cooked today**. Quiet on purpose:
 * one tap to use, nothing to dismiss.
 */
export function CookedLine({ last, count, cookedToday, busy, onOpenHistory, onMark }: Props) {
  const t = useT();
  const text = last ? `${cookedAgo(last)} · ${cookedCount(count)}` : t('Never cooked');
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 print:hidden" data-cooked-line>
      <button
        type="button"
        onClick={onOpenHistory}
        className="min-h-11 -ml-1 px-1 inline-flex items-center gap-1.5 rounded-lg text-sm font-sans text-sk-on-surface-variant dark:text-muted-foreground hover:text-sk-primary dark:hover:text-primary underline-offset-4 hover:underline"
        aria-label={t('{text}. Show the days cooked', { text })}
      >
        <ChefHat className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span>{text}</span>
      </button>
      <CookedTodayButton cookedToday={cookedToday} busy={busy} onMark={onMark} />
    </div>
  );
}

/** The one button, also offered after the last step. */
export function CookedTodayButton({ cookedToday, busy, onMark, className }: { cookedToday: boolean; busy: boolean; onMark: () => void; className?: string }) {
  const t = useT();
  return (
    <button
      type="button"
      onClick={onMark}
      disabled={busy}
      aria-pressed={cookedToday}
      className={cn(
        'min-h-11 inline-flex items-center gap-1.5 px-4 rounded-full text-sm font-semibold font-sans transition-colors disabled:opacity-60',
        cookedToday
          ? 'bg-sk-primary-fixed/40 text-sk-primary dark:bg-primary/20 dark:text-primary'
          : 'ring-1 ring-inset ring-sk-outline-variant/60 dark:ring-border text-sk-primary dark:text-primary hover:bg-sk-primary-fixed/30 dark:hover:bg-primary/15',
        className,
      )}
    >
      {cookedToday && <Check className="w-4 h-4" strokeWidth={3} aria-hidden="true" />}
      {t('Cooked today')}
    </button>
  );
}
