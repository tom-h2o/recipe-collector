import { useMemo, useState } from 'react';
import { Loader2, Search, Star } from 'lucide-react';
import { Sheet } from '@/components/Sheet';
import { usePickerRecipes } from '@/hooks/usePickerRecipes';
import { pickerSections, type PickerRecipe } from '@/lib/pickerRecipes';
import { dateLocale, useT } from '@/i18n';
import type { RecipeTranslation } from '@/types';
import { recipePicture } from '../../shared/recipePicture';
import { yieldText } from '@/lib/yieldUnits';

interface Props {
  /** The slot being filled, or null while closed. A slot without a date and meal: a dish without a day yet. */
  slot: { date: string | null; meal: string | null } | null;
  translationsCache?: Record<string, RecipeTranslation>;
  onPick: (recipeId: string) => void;
  onClose: () => void;
}

/**
 * The meal planner's recipe picker: the recipes tagged for the meal first
 * ("Suits breakfast"), then all the others, each with favourites first.
 *
 * A `Sheet`, so it sits on the keyboard when the search field is used, keeps
 * its title and ✕ while the list scrolls, and can be pulled away. Nothing is
 * focused on opening: the keyboard comes only when the search field is tapped.
 * It used to focus the field at once, and on an iPhone the keyboard then
 * covered the list the person wanted to choose from.
 */
export function PlanRecipePicker({ slot, translationsCache, onPick, onClose }: Props) {
  const t = useT();
  const [search, setSearch] = useState('');
  const { recipes, loading, failed } = usePickerRecipes(slot !== null, search);
  const sections = useMemo(() => pickerSections(recipes, slot?.meal ?? ''), [recipes, slot?.meal]);

  function close() {
    setSearch('');
    onClose();
  }

  function titleOf(r: PickerRecipe): string {
    if (r.preferred_language) {
      const translation = translationsCache?.[`${r.id}:${r.preferred_language}`];
      if (translation?.title) return String(translation.title);
    }
    return r.title;
  }

  const row = (r: PickerRecipe) => (
    <li key={r.id}>
      <button
        type="button"
        onClick={() => { setSearch(''); onPick(r.id); }}
        className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-sk-primary-fixed/30 dark:hover:bg-primary/10 transition-colors text-left"
      >
        {recipePicture(r) ? (
          <img src={recipePicture(r)!.url} alt="" className="w-10 h-10 rounded-lg object-cover shrink-0 bg-sk-surface-low" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
        ) : (
          <div aria-hidden="true" className="w-10 h-10 rounded-lg shrink-0 bg-sk-primary-fixed dark:bg-primary/15 flex items-center justify-center text-base font-serif font-bold text-sk-primary dark:text-primary">
            {titleOf(r)[0]?.toUpperCase()}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-sm text-sk-on-surface dark:text-foreground truncate">{titleOf(r)}</p>
          {r.servings ? <p className="text-xs text-sk-on-surface-variant dark:text-muted-foreground">{yieldText(r.servings, r.yield_unit)}</p> : null}
        </div>
        {r.is_favourite && <Star className="w-4 h-4 shrink-0 fill-amber-400 text-amber-400" aria-label={t('Favourite')} />}
      </button>
    </li>
  );

  const heading = (text: string) => (
    <p className="px-3 pt-3 pb-1 text-[11px] font-semibold uppercase tracking-wider font-sans text-sk-on-surface-variant dark:text-muted-foreground">{text}</p>
  );

  // The slot last opened, so the title does not change while the sheet closes.
  const [lastSlot, setLastSlot] = useState(slot);
  if (slot && slot !== lastSlot) setLastSlot(slot);
  const shown = slot ?? lastSlot;
  const meal = shown?.meal ? t(shown.meal) : '';
  const noDay = shown !== null && !shown.date;
  const nothing = !loading && !failed && recipes.length === 0;

  return (
    <Sheet
      open={slot !== null}
      onClose={close}
      title={noDay ? t('Plan without a day') : t('Add to {meal}', { meal })}
      description={shown?.date
        ? new Date(shown.date + 'T12:00:00').toLocaleDateString(dateLocale(), { weekday: 'long', month: 'short', day: 'numeric' })
        : noDay ? t('To cook soon. The day can be chosen later.') : undefined}
      className="sm:max-w-md"
    >
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-sk-outline dark:text-muted-foreground pointer-events-none" aria-hidden="true" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label={t('Search recipes…')}
          placeholder={t('Search recipes…')}
          enterKeyHint="search"
          autoComplete="off"
          className="w-full pl-9 pr-4 py-2.5 rounded-xl border-0 bg-sk-surface-highest dark:bg-input text-sk-on-surface dark:text-foreground text-sm font-sans focus:outline-none focus:ring-2 focus:ring-sk-primary/25 placeholder:text-sk-outline"
        />
      </div>

      <div aria-live="polite" className="mt-2">
        {loading && recipes.length === 0 && (
          <p className="flex items-center justify-center gap-2 py-8 text-sm font-sans text-sk-outline dark:text-muted-foreground">
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> {t('Loading recipes…')}
          </p>
        )}
        {failed && (
          <p role="alert" className="py-8 text-center text-sm font-sans text-destructive">{t('The recipes could not be loaded.')}</p>
        )}
        {nothing && (
          <p className="py-8 text-center text-sm font-sans text-sk-outline dark:text-muted-foreground">{t('No recipes match')}</p>
        )}
      </div>

      {!failed && sections.matching.length > 0 && (
        <section aria-label={t('Suits {meal}', { meal })}>
          {heading(t('Suits {meal}', { meal }))}
          <ul className="space-y-1">{sections.matching.map(row)}</ul>
        </section>
      )}
      {!failed && sections.rest.length > 0 && (
        <section aria-label={sections.matching.length > 0 ? t('All other recipes') : t('All recipes')}>
          {sections.matching.length > 0 && heading(t('All other recipes'))}
          <ul className="space-y-1">{sections.rest.map(row)}</ul>
        </section>
      )}
    </Sheet>
  );
}
