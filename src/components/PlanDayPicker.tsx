import { useState } from 'react';
import { CalendarOff } from 'lucide-react';
import { Sheet } from '@/components/Sheet';
import { DEFAULT_MEAL_TYPE, MEAL_TYPES } from '@/lib/constants';
import { chipClass } from '@/lib/tags';
import { localDay } from '@/lib/shoppingMeals';
import { dateLocale, useT } from '@/i18n';
import type { MealPlan } from '@/types';

/** How many days, from today, a dish can be moved to from this sheet. */
export const DAY_CHOICES = 14;

interface Props {
  /** The planned dish being given a day, or null while closed. */
  meal: MealPlan | null;
  title: string;
  /** A day and a meal, or both null: back to "No day yet". */
  onPick: (date: string | null, mealType: string | null) => void;
  onClose: () => void;
}

/**
 * "Choose a day" for a dish in the plan: the meal first (the dish's own, else
 * dinner), then a day from today on. A dish that has a day can be put back
 * under "No day yet" from here too.
 */
export function PlanDayPicker({ meal, title, onPick, onClose }: Props) {
  return (
    <Sheet open={meal !== null} onClose={onClose} title={useT()('Choose a day')} description={title} className="sm:max-w-md">
      {/* Keyed by the dish, so its meal is chosen afresh for each one. */}
      {meal && <DayChoices key={meal.id} meal={meal} onPick={onPick} />}
    </Sheet>
  );
}

function DayChoices({ meal, onPick }: { meal: MealPlan; onPick: Props['onPick'] }) {
  const t = useT();
  const [mealType, setMealType] = useState<string>(meal.meal_type ?? DEFAULT_MEAL_TYPE);
  const days = Array.from({ length: DAY_CHOICES }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() + i);
    const value = localDay(d);
    const date = d.toLocaleDateString(dateLocale(), { weekday: 'long', month: 'short', day: 'numeric' });
    return { value, label: i === 0 ? `${t('Today')} · ${date}` : i === 1 ? `${t('Tomorrow')} · ${date}` : date };
  });

  return (
    <>
      <div role="radiogroup" aria-label={t('Mealtime')} className="flex flex-wrap gap-1.5">
        {MEAL_TYPES.map((m) => (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={mealType === m}
            onClick={() => setMealType(m)}
            className={chipClass(mealType === m)}
          >
            {t(m)}
          </button>
        ))}
      </div>
      <ul className="mt-3 space-y-1">
        {days.map((d) => {
          const current = meal.date === d.value && meal.meal_type === mealType;
          return (
            <li key={d.value}>
              <button
                type="button"
                disabled={current}
                onClick={() => onPick(d.value, mealType)}
                className="w-full px-3 py-2.5 rounded-xl text-left text-sm font-medium font-sans text-sk-on-surface dark:text-foreground hover:bg-sk-primary-fixed/30 dark:hover:bg-primary/10 disabled:opacity-40 transition-colors"
              >
                {d.label}
              </button>
            </li>
          );
        })}
      </ul>
      {meal.date && (
        <button
          type="button"
          onClick={() => onPick(null, null)}
          className="mt-2 w-full flex items-center gap-2 px-3 py-2.5 rounded-xl text-left text-sm font-medium font-sans text-sk-on-surface-variant dark:text-muted-foreground border border-dashed border-sk-outline-variant dark:border-border hover:text-sk-primary dark:hover:text-primary transition-colors"
        >
          <CalendarOff className="w-4 h-4 shrink-0" aria-hidden="true" /> {t('No day yet')}
        </button>
      )}
    </>
  );
}
