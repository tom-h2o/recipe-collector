import { useState, type DragEvent as ReactDragEvent } from 'react';
import { CalendarOff, Plus } from 'lucide-react';
import { PlanMealRow } from '@/components/PlanWeekList';
import { useT } from '@/i18n';
import type { MealPlan, Recipe } from '@/types';

interface Props {
  /** The dishes planned without a day, without those whose removal waits for its Undo. */
  meals: MealPlan[];
  getTitle: (r: Pick<Recipe, 'id' | 'title' | 'preferred_language'>) => string;
  portionsOf: (m: MealPlan) => number;
  canEdit: (m: MealPlan) => boolean;
  onAdd: () => void;
  onOpenRecipe: (r: Recipe) => void;
  onPortions: (id: string) => void;
  onRemove: (m: MealPlan) => void;
  onSchedule: (m: MealPlan) => void;
  /**
   * On a computer: a recipe from the list, or a dish from the week, dropped
   * here (a dish is then taken off its day). Without it, nothing is dropped.
   */
  onDrop?: (drop: { recipeId?: string; planId?: string }) => void;
}

/**
 * "No day yet": dishes to cook soon whose day is still open (migration 0087).
 * They go on the shopping list like the week's meals and stay here until they
 * are given a day (⋯ → Choose a day, or dragged into the week) or removed.
 */
export function PlanNoDay({ meals, getTitle, portionsOf, canEdit, onAdd, onOpenRecipe, onPortions, onRemove, onSchedule, onDrop }: Props) {
  const t = useT();
  const [over, setOver] = useState(false);
  const dropProps = onDrop ? {
    onDragOver: (e: ReactDragEvent) => e.preventDefault(),
    onDragEnter: (e: ReactDragEvent) => { e.preventDefault(); setOver(true); },
    onDragLeave: (e: ReactDragEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false); },
    onDrop: (e: ReactDragEvent) => {
      e.preventDefault();
      setOver(false);
      const planId = e.dataTransfer.getData('plan_id');
      const recipeId = e.dataTransfer.getData('recipe_id');
      if (planId) onDrop({ planId });
      else if (recipeId) onDrop({ recipeId });
    },
  } : {};

  return (
    <section
      aria-label={t('No day yet')}
      data-plan-no-day
      {...dropProps}
      className={`rounded-2xl px-3 pt-3 pb-2 shadow-sm ring-1 transition-colors ${
        over
          ? 'bg-sk-primary-fixed/20 dark:bg-primary/10 ring-sk-primary dark:ring-primary'
          : 'bg-white dark:bg-card ring-sk-outline-variant/30 dark:ring-border'
      }`}
    >
      <div className="px-1">
        <h3 className="flex items-center gap-1.5 font-serif font-bold text-base text-sk-on-surface dark:text-foreground">
          <CalendarOff className="w-4 h-4 text-sk-primary dark:text-primary" aria-hidden="true" /> {t('No day yet')}
        </h3>
        <p className="mt-0.5 text-xs font-sans text-sk-on-surface-variant dark:text-muted-foreground">
          {t('To cook soon, day still open. On the shopping list too.')}
        </p>
      </div>

      {meals.length > 0 && (
        <ul className="mt-2 space-y-1.5">
          {meals.map((m) => (
            <PlanMealRow
              key={m.id}
              meal={m}
              title={m.recipe ? getTitle(m.recipe) : ''}
              portions={portionsOf(m)}
              editable={canEdit(m)}
              draggable={!!onDrop}
              onOpen={() => m.recipe && onOpenRecipe(m.recipe)}
              onPortions={() => onPortions(m.id)}
              onRemove={() => onRemove(m)}
              onSchedule={() => onSchedule(m)}
            />
          ))}
        </ul>
      )}

      <div className="mt-2 px-0.5 pb-1">
        <button
          type="button"
          onClick={onAdd}
          className="inline-flex items-center gap-1 h-9 pl-2.5 pr-3 rounded-full text-[13px] font-medium font-sans text-sk-on-surface-variant dark:text-muted-foreground border border-dashed border-sk-outline-variant dark:border-border hover:text-sk-primary dark:hover:text-primary hover:border-sk-primary/50 transition-colors"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" /> {t('Plan without a day')}
        </button>
      </div>
    </section>
  );
}
