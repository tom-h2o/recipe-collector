import { useId, useLayoutEffect, useRef, type Dispatch, type SetStateAction } from 'react';
import { Plus } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { SortableCard } from '@/components/editor/SortableCard';
import { useSortableDrag } from '@/hooks/useSortableDrag';
import { moveItem } from '@/lib/editorSteps';
import { useT } from '@/i18n';
import type { Ingredient } from '@/types';

interface Props {
  ingredients: Ingredient[];
  onChange: Dispatch<SetStateAction<Ingredient[]>>;
  /**
   * The rows are the original's (a translation): no moving, removing or
   * adding, since row n of a translation is row n of the recipe and an
   * amount changed there is written into that row of the original.
   */
  fixedRows?: boolean;
}

/**
 * The ingredients of an editor, a card each: amount and name beside the grip,
 * prep notes and the part of the dish under them. Shared by the recipe editor
 * and the translation editor, so a row looks and behaves the same in both.
 */
export function IngredientRowsEditor({ ingredients, onChange, fixedRows = false }: Props) {
  const t = useT();
  const partsListId = useId();
  const list = useRef<HTMLUListElement>(null);
  const goToLast = useRef(false);
  const drag = useSortableDrag((from, to) => onChange((prev) => moveItem(prev, from, to)));

  // A new row is there to be filled in: the cursor goes to its amount.
  useLayoutEffect(() => {
    if (!goToLast.current) return;
    goToLast.current = false;
    list.current?.querySelector<HTMLInputElement>(':scope > li:last-child input')?.focus();
  }, [ingredients.length]);

  const edit = (index: number, change: Partial<Ingredient>) =>
    onChange((prev) => prev.map((x, j) => (j === index ? { ...x, ...change } : x)));

  function add() {
    goToLast.current = true;
    // A new row continues the part the last one is in.
    onChange((prev) => [...prev, { amount: '', name: '', details: '', ...(prev.at(-1)?.group ? { group: prev.at(-1)?.group } : {}) }]);
  }

  return (
    <div className="space-y-2">
      <ul ref={list} className="space-y-2">
        {ingredients.map((ing, i) => (
          <SortableCard
            key={i}
            index={i}
            count={ingredients.length}
            menuLabel={t('Options for ingredient {n}', { n: i + 1 })}
            fixed={fixedRows}
            drag={drag}
            onMove={(to) => onChange((prev) => moveItem(prev, i, to))}
            onDelete={() => onChange((prev) => prev.filter((_, j) => j !== i))}
            head={
              <div className="flex gap-1.5 py-1.5">
                <Input
                  value={ing.amount}
                  onChange={(e) => edit(i, { amount: e.target.value })}
                  placeholder={t('qty')}
                  aria-label={t('Amount for ingredient {n}', { n: i + 1 })}
                  className="h-10 w-20 shrink-0"
                />
                <Input
                  value={ing.name}
                  onChange={(e) => edit(i, { name: e.target.value })}
                  placeholder={t('ingredient')}
                  aria-label={t('Ingredient {n}', { n: i + 1 })}
                  className="h-10 min-w-0 flex-1 font-medium"
                />
              </div>
            }
          >
            <div className={`flex gap-1.5 pb-2 ${fixedRows ? 'px-3' : 'px-2 sm:pl-11 sm:pr-11'}`}>
              <Input
                value={ing.details || ''}
                onChange={(e) => edit(i, { details: e.target.value })}
                placeholder={t('prep notes (optional)')}
                aria-label={t('Prep notes for ingredient {n}', { n: i + 1 })}
                className="h-9 min-w-0 flex-1 text-zinc-600 dark:text-zinc-400"
              />
              {/* The part of the dish ("Teig", "Füllung"); the parts
                  already used are offered as suggestions. */}
              <Input
                value={ing.group || ''}
                onChange={(e) => edit(i, { group: e.target.value })}
                placeholder={t('part')}
                list={partsListId}
                aria-label={t('Part of the dish for ingredient {n}', { n: i + 1 })}
                className="h-9 w-24 shrink-0 text-zinc-600 sm:w-32 dark:text-zinc-400"
              />
            </div>
          </SortableCard>
        ))}
      </ul>
      <datalist id={partsListId}>
        {[...new Set(ingredients.map((x) => x.group?.trim() ?? '').filter(Boolean))].map((part) => <option key={part} value={part} />)}
      </datalist>
      {!fixedRows && (
        <button
          type="button"
          onClick={add}
          className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-sk-outline-variant text-sm font-medium text-sk-primary transition-colors hover:border-sk-primary dark:border-border dark:text-primary"
        >
          <Plus className="size-4" aria-hidden="true" /> {ingredients.length > 0 ? t('Add ingredient') : t('Add first ingredient')}
        </button>
      )}
      {ingredients.length > 0 && (
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          {t('A recipe in parts (dough, filling): give each ingredient its part, and the list is shown under a heading per part.')}
        </p>
      )}
    </div>
  );
}
