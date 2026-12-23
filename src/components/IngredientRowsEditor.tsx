import { useId, type Dispatch, type SetStateAction } from 'react';
import { Plus, X, ChevronUp, ChevronDown } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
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
 * The ingredient rows of an editor: amount, name, prep notes and the part of
 * the dish, with moving, removing and adding. Shared by the recipe editor and
 * the translation editor, so a row looks and behaves the same in both.
 */
export function IngredientRowsEditor({ ingredients, onChange, fixedRows = false }: Props) {
  const t = useT();
  const partsListId = useId();
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <Label className="font-semibold text-zinc-700 dark:text-zinc-300">{t('Ingredients')}</Label>
        {!fixedRows && <button
          type="button"
          // A new row continues the part the last one is in.
          onClick={() => onChange((prev) => [...prev, { amount: '', name: '', details: '', ...(prev.at(-1)?.group ? { group: prev.at(-1)?.group } : {}) }])}
          className="flex items-center gap-1 text-xs font-semibold text-sk-primary hover:text-sk-primary-container transition-colors"
        >
          <Plus className="w-3.5 h-3.5" /> {t('Add')}
        </button>}
      </div>
      <div className="space-y-1.5">
        {ingredients.map((ing, i) => (
          <div key={i} className="flex flex-col gap-1">
            <div className="flex gap-1.5 items-center">
              {!fixedRows && <div className="flex flex-col shrink-0">
                <button
                  type="button"
                  disabled={i === 0}
                  onClick={() => onChange((prev) => { const a = [...prev]; [a[i - 1], a[i]] = [a[i], a[i - 1]]; return a; })}
                  className="p-1.5 text-zinc-300 dark:text-zinc-600 hover:text-zinc-500 dark:hover:text-zinc-400 disabled:opacity-0 transition-colors touch-manipulation"
                ><ChevronUp className="w-3.5 h-3.5" /></button>
                <button
                  type="button"
                  disabled={i === ingredients.length - 1}
                  onClick={() => onChange((prev) => { const a = [...prev]; [a[i], a[i + 1]] = [a[i + 1], a[i]]; return a; })}
                  className="p-1.5 text-zinc-300 dark:text-zinc-600 hover:text-zinc-500 dark:hover:text-zinc-400 disabled:opacity-0 transition-colors touch-manipulation"
                ><ChevronDown className="w-3.5 h-3.5" /></button>
              </div>}
              <Input
                value={ing.amount}
                onChange={(e) => onChange((prev) => prev.map((x, j) => j === i ? { ...x, amount: e.target.value } : x))}
                placeholder={t('qty')}
                aria-label={t('Amount for ingredient {n}', { n: i + 1 })}
                className="w-14 shrink-0 text-sm"
              />
              <Input
                value={ing.name}
                onChange={(e) => onChange((prev) => prev.map((x, j) => j === i ? { ...x, name: e.target.value } : x))}
                placeholder={t('ingredient')}
                className="flex-1 min-w-0 text-sm"
              />
              {!fixedRows && <button
                type="button"
                onClick={() => onChange((prev) => prev.filter((_, j) => j !== i))}
                className="shrink-0 p-1.5 text-zinc-400 hover:text-red-500 transition-colors touch-manipulation"
              >
                <X className="w-3.5 h-3.5" />
              </button>}
            </div>
            {/* Indented under the name, inside the row: a margin on a
                full-width input pushed it past the dialog's edge. */}
            <div className={`${fixedRows ? '' : 'pl-9 pr-8 '}flex gap-1.5`}>
              <Input
                value={ing.details || ''}
                onChange={(e) => onChange((prev) => prev.map((x, j) => j === i ? { ...x, details: e.target.value } : x))}
                placeholder={t('prep notes (optional)')}
                aria-label={t('Prep notes for ingredient {n}', { n: i + 1 })}
                className="flex-1 min-w-0 text-sm text-zinc-500 dark:text-zinc-400"
              />
              {/* The part of the dish ("Teig", "Füllung"); the parts
                  already used are offered as suggestions. */}
              <Input
                value={ing.group || ''}
                onChange={(e) => onChange((prev) => prev.map((x, j) => j === i ? { ...x, group: e.target.value } : x))}
                placeholder={t('part')}
                list={partsListId}
                aria-label={t('Part of the dish for ingredient {n}', { n: i + 1 })}
                className="w-24 sm:w-32 shrink-0 text-sm text-zinc-500 dark:text-zinc-400"
              />
            </div>
          </div>
        ))}
        <datalist id={partsListId}>
          {[...new Set(ingredients.map((x) => x.group?.trim() ?? '').filter(Boolean))].map((part) => <option key={part} value={part} />)}
        </datalist>
        {ingredients.length > 0 && (
          <p className={`${fixedRows ? '' : 'pl-9 pr-8 '}text-xs text-zinc-500 dark:text-zinc-400`}>
            {t('A recipe in parts (dough, filling): give each ingredient its part, and the list is shown under a heading per part.')}
          </p>
        )}
        {ingredients.length === 0 && !fixedRows && (
          <button
            type="button"
            onClick={() => onChange([{ amount: '', name: '', details: '' }])}
            className="w-full py-5 border-2 border-dashed border-sk-outline-variant dark:border-border rounded-xl text-sk-outline text-sm hover:border-sk-primary hover:text-sk-primary transition-colors flex items-center justify-center gap-2"
          >
            <Plus className="w-4 h-4" /> {t('Add first ingredient')}
          </button>
        )}
      </div>
    </div>
  );
}
