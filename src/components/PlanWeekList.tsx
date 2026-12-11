import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { CalendarDays, MoreHorizontal, Plus, Trash2, Users } from 'lucide-react';
import { AnchoredMenu } from '@/components/AnchoredMenu';
import { MEAL_TYPES } from '@/lib/constants';
import { dateLocale, tn, useT } from '@/i18n';
import type { MealPlan, Recipe } from '@/types';
import { recipePicture } from '../../shared/recipePicture';
import { YieldIcon } from '@/components/recipe/YieldIcon';

/** How far a row is pulled to the left before letting go removes it. */
export const SWIPE_REMOVE_DISTANCE = 96;

interface Day {
  date: string;
  label: string;
  isToday: boolean;
}

interface Props {
  days: Day[];
  /** The plan, without entries whose removal is waiting for its Undo to run out. */
  mealPlans: MealPlan[];
  getTitle: (r: Pick<Recipe, 'id' | 'title' | 'preferred_language'>) => string;
  caloriesOf: (date: string) => number;
  portionsOf: (m: MealPlan) => number;
  /** Whether the viewer may change this entry: a linked account's are read-only. */
  canEdit: (m: MealPlan) => boolean;
  onAdd: (date: string, meal: string) => void;
  onOpenRecipe: (r: Recipe) => void;
  onPortions: (id: string) => void;
  onRemove: (m: MealPlan) => void;
  /** Opens "Choose a day" for this dish. */
  onSchedule: (m: MealPlan) => void;
}

/**
 * The week on a phone: one card per day, a full-width row per planned dish,
 * and a small button for each meal still empty.
 *
 * It replaced the desktop's grid squeezed into two columns, where every title
 * was cut to its first word or two ("Avocado T…"), 28 dashed boxes made the
 * week two and a half screens long, a tiny + in a corner was the only way to
 * add, and a red ✕ beside the portions removed a dish at once.
 */
export function PlanWeekList({ days, mealPlans, getTitle, caloriesOf, portionsOf, canEdit, onAdd, onOpenRecipe, onPortions, onRemove, onSchedule }: Props) {
  const t = useT();
  return (
    <div className="space-y-3">
      {days.map(({ date, label, isToday }) => {
        const planned = MEAL_TYPES.flatMap((meal) =>
          mealPlans.filter((m) => m.date === date && m.meal_type === meal),
        );
        const empty = MEAL_TYPES.filter((meal) => !planned.some((m) => m.meal_type === meal));
        const kcal = caloriesOf(date);
        const longDate = new Date(date + 'T12:00:00').toLocaleDateString(dateLocale(), { weekday: 'long', month: 'short', day: 'numeric' });
        return (
          <section
            key={date}
            aria-label={label}
            data-plan-day={date}
            className="rounded-2xl bg-white dark:bg-card px-3 pt-3 pb-2 shadow-sm ring-1 ring-sk-outline-variant/30 dark:ring-border"
          >
            <div className="flex items-baseline justify-between gap-2 px-1">
              <h3 className={`font-serif font-bold text-base ${isToday ? 'text-sk-primary dark:text-primary' : 'text-sk-on-surface dark:text-foreground'}`}>
                {label}{isToday && <span className="ml-1.5 text-xs font-sans font-semibold">{t('(Today)')}</span>}
              </h3>
              {kcal > 0 && (
                <span className="shrink-0 text-xs font-sans tabular-nums text-sk-outline dark:text-muted-foreground">
                  ~{Math.round(kcal).toLocaleString(dateLocale())} kcal
                </span>
              )}
            </div>

            {planned.length > 0 && (
              <ul className="mt-2 space-y-1.5">
                {planned.map((m) => (
                  <PlanMealRow
                    key={m.id}
                    meal={m}
                    title={m.recipe ? getTitle(m.recipe) : ''}
                    portions={portionsOf(m)}
                    editable={canEdit(m)}
                    onOpen={() => m.recipe && onOpenRecipe(m.recipe)}
                    onPortions={() => onPortions(m.id)}
                    onRemove={() => onRemove(m)}
                    onSchedule={() => onSchedule(m)}
                    onAddAnother={() => onAdd(date, m.meal_type ?? '')}
                  />
                ))}
              </ul>
            )}

            {empty.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5 px-0.5 pb-1">
                {empty.map((meal) => (
                  <button
                    key={meal}
                    type="button"
                    onClick={() => onAdd(date, meal)}
                    aria-label={t('Add a recipe to {meal} on {date}', { meal: t(meal), date: longDate })}
                    className="inline-flex items-center gap-1 h-9 pl-2.5 pr-3 rounded-full text-[13px] font-medium font-sans text-sk-on-surface-variant dark:text-muted-foreground border border-dashed border-sk-outline-variant dark:border-border hover:text-sk-primary dark:hover:text-primary hover:border-sk-primary/50 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" /> {t(meal)}
                  </button>
                ))}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}

interface RowProps {
  meal: MealPlan;
  title: string;
  portions: number;
  editable: boolean;
  onOpen: () => void;
  onPortions: () => void;
  onRemove: () => void;
  onSchedule: () => void;
  /** A dish with a day: another dish for the same meal. */
  onAddAnother?: () => void;
  /** With a mouse (the desktop's planner), the row can be dragged into a slot of the week. */
  draggable?: boolean;
}

/**
 * One planned dish. Tapping it opens the recipe; the portions open their
 * sheet; ⋯ has the rest. Pulled to the left by a finger, it uncovers "Remove"
 * and, past {@link SWIPE_REMOVE_DISTANCE}, is taken off the plan (the caller
 * offers Undo). `touch-action: pan-y` leaves vertical scrolling to the
 * browser and hands the sideways gesture to the row.
 */
export function PlanMealRow({ meal, title, portions, editable, onOpen, onPortions, onRemove, onSchedule, onAddAnother, draggable = false }: RowProps) {
  const t = useT();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; x: number; y: number; dx: number; sideways: boolean | null } | null>(null);
  const swallowClick = useRef(false);

  function settle(to: number) {
    const el = card.current;
    if (!el) return;
    el.style.transition = 'translate 0.18s ease-out';
    el.style.translate = to ? `${to}px 0` : '';
    window.setTimeout(() => { if (el) el.style.transition = ''; }, 200);
  }

  function down(e: ReactPointerEvent<HTMLDivElement>) {
    if (!editable || e.pointerType === 'mouse' || !e.isPrimary) return;
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, sideways: null };
  }
  function move(e: ReactPointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d || e.pointerId !== d.id) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (d.sideways === null) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      d.sideways = Math.abs(dx) > Math.abs(dy);
      if (!d.sideways) { drag.current = null; return; }
      e.currentTarget.setPointerCapture?.(e.pointerId);
      if (card.current) card.current.style.transition = 'none';
    }
    d.dx = Math.min(0, dx);
    if (card.current) card.current.style.translate = `${d.dx}px 0`;
  }
  function up(e: ReactPointerEvent<HTMLDivElement>, cancelled = false) {
    const d = drag.current;
    if (!d || e.pointerId !== d.id) return;
    drag.current = null;
    if (!d.sideways) return;
    swallowClick.current = true;
    window.setTimeout(() => { swallowClick.current = false; }, 300);
    if (!cancelled && d.dx <= -SWIPE_REMOVE_DISTANCE) {
      settle(-(card.current?.offsetWidth ?? 400));
      onRemove();
    } else {
      settle(0);
    }
  }

  // A dish without a day sits under its own heading and needs no label.
  const mealLabel = meal.meal_type ? t(meal.meal_type) : '';
  const image = recipePicture(meal.recipe)?.url;

  return (
    <li className="relative overflow-hidden rounded-xl" data-plan-entry={meal.id}>
      {editable && (
        <div aria-hidden="true" className="absolute inset-0 flex items-center justify-end gap-1.5 pr-4 bg-destructive text-white text-sm font-semibold font-sans rounded-xl">
          <Trash2 className="w-4 h-4" /> {t('Remove')}
        </div>
      )}
      <div
        ref={card}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={(e) => up(e)}
        onPointerCancel={(e) => up(e, true)}
        onClickCapture={(e) => { if (swallowClick.current) { e.preventDefault(); e.stopPropagation(); } }}
        draggable={draggable && editable}
        onDragStart={draggable ? (e) => { e.dataTransfer.setData('plan_id', meal.id); e.dataTransfer.effectAllowed = 'move'; } : undefined}
        // Opaque: the red "Remove" lies underneath and must show only once
        // the row is pulled aside. The green tint is a layer inside it.
        className="relative rounded-xl bg-white dark:bg-card touch-pan-y"
      >
        <div className="flex items-center gap-2.5 rounded-xl bg-sk-primary-fixed/25 dark:bg-primary/10 p-1.5 pr-1">
        <button
          type="button"
          onClick={onOpen}
          className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
          data-pressable="surface"
        >
          {image ? (
            <img src={image} alt="" className="w-11 h-11 shrink-0 rounded-lg object-cover bg-sk-surface-low" onError={(e) => { (e.target as HTMLImageElement).style.visibility = 'hidden'; }} />
          ) : (
            <span aria-hidden="true" className="w-11 h-11 shrink-0 rounded-lg bg-sk-primary-fixed dark:bg-primary/20 flex items-center justify-center font-serif text-lg font-bold text-sk-primary dark:text-primary">
              {title[0]?.toUpperCase()}
            </span>
          )}
          <span className="min-w-0">
            {mealLabel && <span className="block text-[11px] font-semibold uppercase tracking-wider font-sans text-sk-on-surface-variant dark:text-muted-foreground">{mealLabel}</span>}
            <span className="block text-sm font-semibold font-sans leading-snug text-sk-on-surface dark:text-foreground line-clamp-2 break-words">{title}</span>
          </span>
        </button>
        {editable ? (
          <button
            type="button"
            onClick={onPortions}
            aria-label={tn(portions, '{n} portion of {title}: change', '{n} portions of {title}: change', { title })}
            className="inline-flex h-9 shrink-0 items-center gap-1 px-2 rounded-lg text-xs font-semibold tabular-nums text-sk-primary dark:text-primary hover:bg-white/60 dark:hover:bg-white/10"
          >
            <YieldIcon unit={meal.recipe?.yield_unit} className="w-3.5 h-3.5 opacity-70" />{portions}
          </button>
        ) : (
          <span className="inline-flex shrink-0 items-center gap-1 px-2 text-xs font-semibold tabular-nums text-sk-on-surface-variant dark:text-muted-foreground">
            <YieldIcon unit={meal.recipe?.yield_unit} className="w-3.5 h-3.5 opacity-70" />{portions}
          </span>
        )}
        {editable && (
          <>
            <button
              ref={menuButton}
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-label={t('Options for {title}', { title })}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-sk-outline dark:text-muted-foreground hover:bg-white/60 dark:hover:bg-white/10"
            >
              <MoreHorizontal className="w-4 h-4" />
            </button>
            <AnchoredMenu
              open={menuOpen}
              onClose={() => setMenuOpen(false)}
              anchorRef={menuButton}
              className="w-60 glass glass-menu rounded-2xl p-2 flex flex-col gap-0.5"
            >
              <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); onPortions(); }} className={MENU_ITEM}>
                <Users className="w-3.5 h-3.5 shrink-0" /> {t('Change portions')}
              </button>
              <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); onSchedule(); }} className={MENU_ITEM}>
                <CalendarDays className="w-3.5 h-3.5 shrink-0" /> {meal.date ? t('Move to another day') : t('Choose a day')}
              </button>
              {onAddAnother && (
                <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); onAddAnother(); }} className={MENU_ITEM}>
                  <Plus className="w-3.5 h-3.5 shrink-0" /> {t('Add another dish to {meal}', { meal: mealLabel })}
                </button>
              )}
              <div className="my-1 h-px bg-sk-outline-variant/40 dark:bg-border" role="separator" />
              <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); onRemove(); }} className={MENU_ITEM_DANGER}>
                <Trash2 className="w-3.5 h-3.5 shrink-0" /> {t('Remove from the plan')}
              </button>
            </AnchoredMenu>
          </>
        )}
        </div>
      </div>
    </li>
  );
}

const MENU_ITEM =
  'flex items-center gap-2.5 w-full px-3 py-2.5 rounded-xl text-sm font-medium font-sans text-left transition-colors ' +
  'text-sk-on-surface-variant dark:text-muted-foreground hover:bg-sk-surface-low dark:hover:bg-muted hover:text-sk-primary dark:hover:text-primary';

const MENU_ITEM_DANGER =
  'flex items-center gap-2.5 w-full px-3 py-2.5 rounded-xl text-sm font-medium font-sans text-left transition-colors ' +
  'text-sk-on-surface-variant dark:text-muted-foreground hover:bg-destructive/10 hover:text-destructive';
