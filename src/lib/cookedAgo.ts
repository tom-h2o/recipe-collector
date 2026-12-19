import { t } from '@/i18n';

/**
 * Cooked history (migration 0097): days and how they are said.
 *
 * A day is the date on the person's own clock, `YYYY-MM-DD`: cooking at 23:30
 * is that day, which `toISOString()` (UTC) would make the next one.
 */
export function localDay(offsetDays = 0, now: Date = new Date()): string {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offsetDays);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

/** Whole days from `from` to `to`, both `YYYY-MM-DD`; calendar days, never hours. */
function daysBetween(from: string, to: string): number {
  const ms = (day: string) => {
    const [y, m, d] = day.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((ms(to) - ms(from)) / 86_400_000);
}

type Span = { unit: 'today' | 'yesterday' | 'days' | 'weeks' | 'months' | 'years'; n: number };

/**
 * Today, yesterday, 2–13 days, 2–8 weeks (14–59 days), 2–11 months (60–364
 * days, so the Filters' "not for a while" at 60 days reads as 2 months), over
 * a year. A day after today (another time zone) is today.
 */
function span(last: string, today: string): Span {
  const days = Math.max(0, daysBetween(last, today));
  if (days === 0) return { unit: 'today', n: 0 };
  if (days === 1) return { unit: 'yesterday', n: 1 };
  if (days < 14) return { unit: 'days', n: days };
  if (days < 60) return { unit: 'weeks', n: Math.floor(days / 7) };
  if (days < 365) return { unit: 'months', n: Math.min(11, Math.max(2, Math.floor(days / 30))) };
  return { unit: 'years', n: 1 };
}

/** "Last cooked 3 weeks ago", for the line in the recipe. */
export function cookedAgo(last: string, today: string = localDay()): string {
  const { unit, n } = span(last, today);
  switch (unit) {
    case 'today': return t('Cooked today');
    case 'yesterday': return t('Last cooked yesterday');
    case 'days': return t('Last cooked {n} days ago', { n });
    case 'weeks': return t('Last cooked {n} weeks ago', { n });
    case 'months': return t('Last cooked {n} months ago', { n });
    default: return t('Last cooked over a year ago');
  }
}

/** "cooked 3 wk. ago", for the card's meta line. */
export function cookedAgoShort(last: string, today: string = localDay()): string {
  const { unit, n } = span(last, today);
  switch (unit) {
    case 'today': return t('cooked today');
    case 'yesterday': return t('cooked yesterday');
    case 'days': return t('cooked {n} d ago', { n });
    case 'weeks': return t('cooked {n} wk. ago', { n });
    case 'months': return t('cooked {n} mo. ago', { n });
    default: return t('cooked 1 yr.+ ago');
  }
}

/** "5×": how many days it was cooked. */
export function cookedCount(count: number): string {
  return `${count}×`;
}
