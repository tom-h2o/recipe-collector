import { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { ChefHat, X, Plus, Minus, ChevronLeft, ChevronRight } from 'lucide-react';
import { toast } from 'sonner';
import type { Recipe, MealPlan, MealPlanChanges, RecipeTranslation } from '@/types';
import { MEAL_TYPES } from '@/lib/constants';
import { useT, tn, dateLocale } from '@/i18n';
import { Sheet } from '@/components/Sheet';
import { PlanRecipePicker } from '@/components/PlanRecipePicker';
import { PlanWeekList } from '@/components/PlanWeekList';
import { PlanNoDay } from '@/components/PlanNoDay';
import { PlanDayPicker } from '@/components/PlanDayPicker';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { usePickerRecipes } from '@/hooks/usePickerRecipes';
import { Button } from '@/components/ui/button';
import { MAX_PORTIONS, portionsOf, recipePortions } from '@/lib/shoppingMeals';
import { recipePicture } from '../../shared/recipePicture';
import { yieldUnitOf } from '../../shared/yieldUnits';
import { YieldIcon } from '@/components/recipe/YieldIcon';
import { yieldCount, yieldWord } from '@/lib/yieldUnits';

interface Props {
  mealPlans: MealPlan[];
  translationsCache?: Record<string, RecipeTranslation>;
  /** Date and meal both null: planned without a day yet (migration 0087). */
  onAddMealPlan: (date: string | null, mealType: string | null, recipeId: string) => Promise<void>;
  onRemoveMealPlan: (id: string) => Promise<void>;
  /** Sets how many portions a planned meal is cooked for (migration 0079), or its day and meal (0087). */
  onUpdateMealPlan?: (id: string, changes: MealPlanChanges) => Promise<boolean>;
  /** Whose plan this is: a connected account's entries are shown, not changed. */
  userId?: string | null;
  onRefreshMealPlans: () => void;
  onOpenRecipe: (r: Recipe) => void;
}

/** How long a removed dish can be brought back. */
const UNDO_MS = 5000;

export function MealPlanner({ mealPlans, translationsCache, onAddMealPlan, onRemoveMealPlan, onUpdateMealPlan, userId, onRefreshMealPlans, onOpenRecipe }: Props) {
  // The planned meal whose portions are being set, by id (the sheet below).
  const [portionsFor, setPortionsFor] = useState<string | null>(null);
  const getTitle = useCallback((r: Pick<Recipe, 'id' | 'title' | 'preferred_language'>): string => {
    if (r.preferred_language) {
      const translation = translationsCache?.[`${r.id}:${r.preferred_language}`];
      if (translation?.title) return translation.title;
    }
    return r.title;
  }, [translationsCache]);
  const t = useT();
  // The desktop's list to drag from: every recipe, from the table. It was the
  // vault's loaded pages (24 at a time) under the vault's filters, so a recipe
  // past the first page could not be planned by dragging.
  // From lg the week is a grid with recipes to drag into it; below, a list
  // (PlanWeekList). One or the other is rendered, never both.
  const wide = useMediaQuery('(min-width: 1024px)');
  // Loaded only where the list is shown.
  const { recipes, loading: recipesLoading } = usePickerRecipes(wide, '');
  const [weekOffset, setWeekOffset] = useState(0);
  // Track exactly which cell is being dragged over — CSS :hover is suppressed during drag
  const [dragOverKey, setDragOverKey] = useState<string | null>(null);
  // The recipe picker (PlanRecipePicker): which slot it is filling, if open.
  // A slot without a date and meal: a dish without a day yet.
  const [mobilePicker, setMobilePicker] = useState<{ date: string | null; meal: string | null } | null>(null);
  // The dish being given a day ("Choose a day"), if that sheet is open.
  const [scheduling, setScheduling] = useState<MealPlan | null>(null);

  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() + weekOffset * 7 + i);
    const dateStr = d.toISOString().split('T')[0];
    const today = new Date().toISOString().split('T')[0];
    return { date: dateStr, label: d.toLocaleDateString(dateLocale(), { weekday: 'long', month: 'short', day: 'numeric' }), isToday: dateStr === today };
  });


  // Removing waits for its Undo: the entry is hidden at once and deleted when
  // the notice runs out (or the planner closes). It used to go on the first
  // tap of a red ✕ that sat beside the portions.
  const [removing, setRemoving] = useState<ReadonlySet<string>>(new Set());
  const pendingRemovals = useRef(new Map<string, number>());
  const visiblePlans = useMemo(() => mealPlans.filter((m) => !removing.has(m.id)), [mealPlans, removing]);
  const withoutDay = useMemo(() => visiblePlans.filter((m) => !m.date), [visiblePlans]);

  const commitRemoval = useCallback(async (id: string) => {
    pendingRemovals.current.delete(id);
    try {
      await onRemoveMealPlan(id);
    } catch {
      toast.error(t('Failed to remove meal.'));
    } finally {
      setRemoving((prev) => { const next = new Set(prev); next.delete(id); return next; });
    }
  }, [onRemoveMealPlan, t]);

  function removeWithUndo(m: MealPlan) {
    if (pendingRemovals.current.has(m.id)) return;
    setRemoving((prev) => new Set(prev).add(m.id));
    const timer = window.setTimeout(() => { void commitRemoval(m.id); }, UNDO_MS);
    pendingRemovals.current.set(m.id, timer);
    toast(t('Removed from the plan'), {
      description: m.recipe ? getTitle(m.recipe) : undefined,
      duration: UNDO_MS,
      action: {
        label: t('Undo'),
        onClick: () => {
          const pending = pendingRemovals.current.get(m.id);
          if (pending === undefined) return;
          window.clearTimeout(pending);
          pendingRemovals.current.delete(m.id);
          setRemoving((prev) => { const next = new Set(prev); next.delete(m.id); return next; });
        },
      },
    });
  }

  // Leaving the planner does not cancel a removal: it is carried out now. The
  // callback is read through a ref so a new function from the parent does not
  // run this cleanup (and every pending removal) on an ordinary re-render.
  const removeRef = useRef(onRemoveMealPlan);
  useEffect(() => { removeRef.current = onRemoveMealPlan; });
  useEffect(() => {
    const pending = pendingRemovals.current;
    return () => {
      for (const [id, timer] of pending) {
        window.clearTimeout(timer);
        void removeRef.current(id).catch(() => {});
      }
      pending.clear();
    };
  }, []);

  const canEdit = (m: MealPlan) => !!onUpdateMealPlan && (!m.user_id || !userId || m.user_id === userId);

  function getDayCalories(date: string): number {
    return visiblePlans
      .filter((m) => m.date === date && m.recipe?.nutrition)
      .reduce((sum, m) => sum + (m.recipe?.nutrition?.calories ?? 0), 0);
  }

  async function handleMobilePick(recipeId: string) {
    if (!mobilePicker) return;
    try {
      await onAddMealPlan(mobilePicker.date, mobilePicker.meal, recipeId);
      onRefreshMealPlans();
      setMobilePicker(null);
    } catch {
      toast.error(t('Failed to add meal plan.'));
    }
  }

  /** Gives a dish its day and meal, or takes them away (both null). */
  async function schedule(m: MealPlan, date: string | null, mealType: string | null) {
    setScheduling(null);
    if (!onUpdateMealPlan || (m.date === date && m.meal_type === mealType)) return;
    const done = await onUpdateMealPlan(m.id, { date, meal_type: mealType });
    if (!done) return;
    const title = m.recipe ? getTitle(m.recipe) : undefined;
    if (!date || !mealType) {
      toast.success(t('Moved to "No day yet"'), { description: title });
    } else {
      const day = new Date(date + 'T12:00:00').toLocaleDateString(dateLocale(), { weekday: 'long', month: 'short', day: 'numeric' });
      toast.success(t('Planned for {meal} on {day}', { meal: t(mealType), day }), { description: title });
    }
  }

  // A dish dragged from "No day yet" or another slot (desktop): moved there.
  function dropEntry(planId: string, date: string | null, mealType: string | null) {
    const m = visiblePlans.find((p) => p.id === planId);
    if (m && canEdit(m)) void schedule(m, date, mealType);
  }

  const weeklyCalories = useMemo(
    () => days.reduce((sum, { date }) => sum + getDayCalories(date), 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [days, visiblePlans],
  );

  return (
    <>
    <div className="flex flex-col lg:flex-row gap-6 lg:gap-8 animate-in fade-in duration-500">
      {/* Recipes to drag into the week: on a computer only. */}
      {wide && (
      <div className="w-full lg:w-1/3 xl:w-1/4 space-y-4">
        <h2 className="text-xl font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
          <ChefHat className="w-5 h-5 text-sk-primary" /> {t('Draggable Recipes')}
        </h2>
        {recipes.length === 0 && recipesLoading ? null : recipes.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center border-2 border-dashed border-zinc-200 dark:border-zinc-800 rounded-2xl">
            <ChefHat className="w-12 h-12 text-zinc-300 dark:text-zinc-700 mb-3" />
            <p className="text-sm font-semibold text-zinc-500 dark:text-zinc-400">{t('No recipes yet')}</p>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-1">{t('Add a recipe to start planning')}</p>
          </div>
        ) : (
          <div className="space-y-3 max-h-[70vh] overflow-y-auto pr-2 pb-4">
            {recipes.map((r) => (
              <div
                key={r.id}
                draggable
                onDragStart={(e) => { e.dataTransfer.setData('recipe_id', r.id); e.dataTransfer.effectAllowed = 'copy'; }}
                className="p-3 bg-white dark:bg-card rounded-xl shadow-ambient border-ghost cursor-grab active:cursor-grabbing hover:border-sk-primary/40 transition-colors flex gap-3"
              >
                {recipePicture(r) ? (
                  <img src={recipePicture(r)!.url} className="w-12 h-12 rounded-lg object-cover shrink-0 bg-zinc-100 dark:bg-zinc-800" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
                ) : (
                  <div className="w-12 h-12 rounded-lg shrink-0 bg-sk-primary-fixed dark:bg-primary/15 flex items-center justify-center text-lg font-serif font-bold text-sk-primary dark:text-primary">
                    {getTitle(r)[0]?.toUpperCase()}
                  </div>
                )}
                <div className="flex flex-col justify-center overflow-hidden">
                  <span className="font-semibold text-sm text-zinc-800 dark:text-zinc-200 truncate">{getTitle(r)}</span>
                  <span className="text-xs text-zinc-500 flex items-center gap-1 mt-0.5">
                    <YieldIcon unit={r.yield_unit} className="w-3 h-3" /> {r.servings || '-'}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      )}

      <div className="flex-1 space-y-4">
        <PlanNoDay
          meals={withoutDay}
          getTitle={getTitle}
          portionsOf={portionsOf}
          canEdit={canEdit}
          onAdd={() => setMobilePicker({ date: null, meal: null })}
          onOpenRecipe={onOpenRecipe}
          onPortions={setPortionsFor}
          onRemove={removeWithUndo}
          onSchedule={setScheduling}
          onDrop={wide ? ({ planId, recipeId }) => {
            if (planId) { dropEntry(planId, null, null); return; }
            if (recipeId) {
              onAddMealPlan(null, null, recipeId).then(onRefreshMealPlans, () => toast.error(t('Failed to add meal plan.')));
            }
          } : undefined}
        />
        <div className="flex items-center justify-between">
          <button
            onClick={() => setWeekOffset((w) => w - 1)}
            className="p-2 rounded-xl bg-sk-surface-highest dark:bg-muted text-sk-on-surface-variant dark:text-muted-foreground hover:text-sk-primary dark:hover:text-primary transition-colors"
            title={t('Previous week')}
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <div className="flex flex-col items-center gap-1">
            <span className="font-serif text-sm text-sk-on-surface-variant dark:text-muted-foreground">
              {weekOffset === 0 ? t('This week') : weekOffset === 1 ? t('Next week') : weekOffset === -1 ? t('Last week') : weekOffset > 0 ? t('{n} weeks ahead', { n: weekOffset }) : t('{n} weeks ago', { n: Math.abs(weekOffset) })}
            </span>
            <div className="flex items-center gap-2">
              {weeklyCalories > 0 && (
                <span className="text-xs font-sans tabular-nums text-sk-outline dark:text-muted-foreground">
                  {t('~{kcal} kcal / week', { kcal: Math.round(weeklyCalories).toLocaleString(dateLocale()) })}
                </span>
              )}
              {weekOffset !== 0 && (
                <button
                  onClick={() => setWeekOffset(0)}
                  className="text-xs font-semibold font-sans px-2.5 py-1 rounded-full bg-sk-primary-fixed/40 dark:bg-primary/15 text-sk-primary dark:text-primary hover:bg-sk-primary-fixed dark:hover:bg-primary/30 transition-colors"
                >
                  {t('Today')}
                </button>
              )}
            </div>
          </div>
          <button
            onClick={() => setWeekOffset((w) => w + 1)}
            className="p-2 rounded-xl bg-sk-surface-highest dark:bg-muted text-sk-on-surface-variant dark:text-muted-foreground hover:text-sk-primary dark:hover:text-primary transition-colors"
            title={t('Next week')}
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
        {wide ? days.map(({ date, label, isToday }) => {
          const dayCalories = getDayCalories(date);
          return (
            <div key={date} className="bg-white dark:bg-zinc-900/50 p-3 sm:p-5 rounded-2xl shadow-sm border border-zinc-100 dark:border-zinc-800">
              <div className="flex items-center justify-between mb-3">
                <h3 className={`font-serif font-bold text-base sm:text-lg ${isToday ? 'text-sk-primary dark:text-primary' : 'text-sk-on-surface dark:text-foreground'}`}>
                  {label} {isToday && t('(Today)')}
                </h3>
                {dayCalories > 0 && (
                  <span className="text-xs font-bold px-2.5 py-1 bg-sk-primary-fixed/40 dark:bg-primary/15 text-sk-primary dark:text-primary rounded-full">
                    ~{Math.round(dayCalories)} kcal
                  </span>
                )}
              </div>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3">
                {MEAL_TYPES.map((meal) => {
                  const cellKey = `${date}-${meal}`;
                  const isOver = dragOverKey === cellKey;
                  return (
                    <div
                      key={meal}
                      onDragOver={(e) => e.preventDefault()}
                      onDragEnter={(e) => {
                        e.preventDefault();
                        setDragOverKey(cellKey);
                      }}
                      onDragLeave={(e) => {
                        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                          setDragOverKey(null);
                        }
                      }}
                      onDrop={async (e) => {
                        e.preventDefault();
                        setDragOverKey(null);
                        const planId = e.dataTransfer.getData('plan_id');
                        if (planId) { dropEntry(planId, date, meal); return; }
                        const recipeId = e.dataTransfer.getData('recipe_id');
                        if (recipeId) {
                          try {
                            await onAddMealPlan(date, meal, recipeId);
                            onRefreshMealPlans();
                          } catch {
                            toast.error(t('Failed to add meal plan.'));
                          }
                        }
                      }}
                      className={`min-h-[70px] sm:min-h-[80px] border-2 border-dashed rounded-xl p-2 sm:p-2.5 transition-colors flex flex-col ${
                        isOver
                          ? 'border-sk-primary dark:border-primary bg-sk-primary-fixed/20 dark:bg-primary/10'
                          : 'border-sk-outline-variant/40 dark:border-border'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1.5 sm:mb-2">
                        <div className="font-bold text-[10px] sm:text-xs uppercase tracking-wider text-zinc-600 dark:text-zinc-400">{t(meal)}</div>
                        {/* Tap-to-add, at every size. Dragging a recipe card still
                            works, but it was the only way to fill a slot on desktop
                            and there is no keyboard equivalent for a drag. */}
                        <button
                          onClick={() => setMobilePicker({ date, meal })}
                          className="p-0.5 rounded text-sk-outline-variant dark:text-muted-foreground/50 hover:text-sk-primary dark:hover:text-primary transition-colors"
                          aria-label={t('Add a recipe to {meal} on {date}', { meal: t(meal), date: new Date(date + 'T12:00:00').toLocaleDateString(dateLocale(), { weekday: 'long', month: 'short', day: 'numeric' }) })}
                          title={t('Add recipe')}
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      {visiblePlans.filter((m) => m.date === date && m.meal_type === meal).map((m) => (
                        <div
                          key={m.id}
                          // Dragged into another slot or to "No day yet", the dish moves.
                          draggable={canEdit(m)}
                          onDragStart={(e) => { e.dataTransfer.setData('plan_id', m.id); e.dataTransfer.effectAllowed = 'move'; }}
                          className="bg-sk-primary-fixed/40 dark:bg-primary/15 text-sk-on-surface dark:text-foreground p-1.5 sm:p-2 rounded-lg mt-1 sm:mt-1.5 flex justify-between items-center group shadow-ambient text-xs sm:text-sm">
                          <span
                            className="truncate font-semibold cursor-pointer py-0.5"
                            onClick={() => m.recipe && onOpenRecipe(m.recipe)}
                            title={m.recipe ? getTitle(m.recipe) : undefined}
                          >
                            {m.recipe ? getTitle(m.recipe) : undefined}
                          </span>
                          {/* How many portions this meal is cooked for. The
                              shopping list scales its amounts to it. */}
                          {onUpdateMealPlan && (!m.user_id || !userId || m.user_id === userId) ? (
                            <button
                              type="button"
                              onClick={() => setPortionsFor(m.id)}
                              aria-label={tn(portionsOf(m), '{n} portion of {title}: change', '{n} portions of {title}: change', { title: m.recipe ? getTitle(m.recipe) : '' })}
                              className="inline-flex shrink-0 items-center gap-0.5 ml-1 px-1.5 py-0.5 rounded-md text-[11px] font-semibold tabular-nums text-sk-primary dark:text-primary hover:bg-white/60 dark:hover:bg-white/10 transition-colors"
                            >
                              <YieldIcon unit={m.recipe?.yield_unit} className="w-3 h-3 opacity-70" />{portionsOf(m)}
                            </button>
                          ) : (
                            <span className="inline-flex shrink-0 items-center gap-0.5 ml-1 px-1.5 text-[11px] font-semibold tabular-nums text-sk-on-surface-variant dark:text-muted-foreground">
                              <YieldIcon unit={m.recipe?.yield_unit} className="w-3 h-3 opacity-70" />{portionsOf(m)}
                            </span>
                          )}
                          <button
                            onClick={() => removeWithUndo(m)}
                            className="opacity-100 lg:opacity-0 lg:group-hover:opacity-100 text-red-500 hover:bg-red-100 dark:hover:bg-red-900/50 p-1 rounded-md transition-all shrink-0 ml-1 sm:ml-2"
                            title={t('Remove')}
                          >
                            <X className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        }) : (
          <PlanWeekList
            days={days}
            mealPlans={visiblePlans}
            getTitle={getTitle}
            caloriesOf={getDayCalories}
            portionsOf={portionsOf}
            canEdit={canEdit}
            onAdd={(date, meal) => setMobilePicker({ date, meal })}
            onOpenRecipe={onOpenRecipe}
            onPortions={setPortionsFor}
            onRemove={removeWithUndo}
            onSchedule={setScheduling}
          />
        )}
      </div>
    </div>

    <PlanDayPicker
      meal={scheduling}
      title={scheduling?.recipe ? getTitle(scheduling.recipe) : ''}
      onPick={(date, mealType) => { if (scheduling) void schedule(scheduling, date, mealType); }}
      onClose={() => setScheduling(null)}
    />
    <PlanRecipePicker
      slot={mobilePicker}
      translationsCache={translationsCache}
      onPick={handleMobilePick}
      onClose={() => setMobilePicker(null)}
    />
    {(() => {
      const meal = mealPlans.find((m) => m.id === portionsFor);
      if (!meal || !onUpdateMealPlan) return null;
      const portions = portionsOf(meal);
      const own = recipePortions(meal.recipe);
      const set = (n: number) => void onUpdateMealPlan(meal.id, { servings: n });
      return (
        <Sheet
          open
          onClose={() => setPortionsFor(null)}
          title={yieldUnitOf(meal.recipe?.yield_unit) === 'servings' ? t('Portions') : t('Amount')}
          description={meal.recipe ? getTitle(meal.recipe) : undefined}
        >
          <div className="flex items-center justify-center gap-5 py-2">
            <button
              type="button"
              disabled={portions <= 1}
              onClick={() => set(portions - 1)}
              aria-label={t('One portion fewer')}
              className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-sk-surface-highest dark:bg-muted text-sk-on-surface dark:text-foreground disabled:opacity-30"
            >
              <Minus className="w-5 h-5" />
            </button>
            <span className="min-w-16 text-center text-sk-on-surface dark:text-foreground" aria-live="polite">
              <span className="block font-serif text-4xl tabular-nums">{portions}</span>
              <span className="block text-xs font-sans font-semibold text-sk-on-surface-variant dark:text-muted-foreground">{yieldWord(portions, meal.recipe?.yield_unit)}</span>
            </span>
            <button
              type="button"
              disabled={portions >= MAX_PORTIONS}
              onClick={() => set(portions + 1)}
              aria-label={t('One portion more')}
              className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-sk-surface-highest dark:bg-muted text-sk-on-surface dark:text-foreground disabled:opacity-30"
            >
              <Plus className="w-5 h-5" />
            </button>
          </div>
          <p className="mt-2 text-center text-sm font-sans text-sk-on-surface-variant dark:text-muted-foreground">
            {t('The recipe is written for {amount}. The shopping list scales its amounts to what you set here.', { amount: yieldCount(own, meal.recipe?.yield_unit) })}
          </p>
          <Button type="button" onClick={() => setPortionsFor(null)} className="mt-5 w-full rounded-full bg-sk-primary hover:bg-sk-primary-container text-white dark:text-primary-foreground border-0">
            {t('Done')}
          </Button>
        </Sheet>
      );
    })()}
    </>
  );
}
