import { localDay } from '@/lib/shoppingMeals';

export interface PlanDay {
  /** The day as the plan stores it, `YYYY-MM-DD`. */
  value: string;
  /** The same day, for its label. */
  date: Date;
}

/**
 * Days to plan for, from today plus `from`, on the person's own clock. The
 * stored value and the label come from one date: the value used to be cut from
 * toISOString(), which is UTC, so after midnight it was the day before.
 */
export function planDays(count: number, from = 0, now: Date = new Date()): PlanDay[] {
  return Array.from({ length: count }, (_, i) => {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + from + i);
    return { value: localDay(date), date };
  });
}
