import { useRef, useState } from 'react';
import { Check, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { Sheet } from '@/components/Sheet';
import { CollectionCover } from '@/components/CollectionCover';
import { tn, useT } from '@/i18n';
import { cn } from '@/lib/utils';
import type { CollectionSummary } from '@/lib/collectionCovers';
import type { Collection } from '@/types';

const MAX_COLLECTION_NAME = 40;

interface Props {
  open: boolean;
  onClose: () => void;
  collections: Collection[];
  /** The collections this recipe is in. */
  selected: string[];
  summaryOf: (id: string) => CollectionSummary;
  onAdd: (id: string) => Promise<void>;
  onRemove: (id: string) => Promise<void>;
  /** Makes a collection with this name and puts the recipe into it. */
  onCreate?: (name: string) => Promise<void>;
}

/**
 * "Add to a collection" from a recipe: every collection as a row with its
 * cover and a tick, like adding a song to a playlist. A tap puts the recipe in
 * or takes it out at once, with no Save; a new collection is made at the
 * bottom and the recipe goes into it. Rendered inside the recipe's dialog, so
 * Escape closes this sheet and not the recipe.
 */
export function CollectionsSheet({ open, onClose, collections, selected, summaryOf, onAdd, onRemove, onCreate }: Props) {
  const t = useT();
  // The name of the collection being made; null while the row is a button.
  const [name, setName] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  // Collections whose tick is being saved: a second tap would insert the same
  // row twice, which the table refuses.
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());
  const field = useRef<HTMLInputElement>(null);

  async function toggle(id: string, inIt: boolean) {
    if (pending.has(id)) return;
    setPending((prev) => new Set(prev).add(id));
    try {
      await (inIt ? onRemove(id) : onAdd(id));
    } catch {
      toast.error(t('The collection could not be changed. Check the connection and try again.'));
    } finally {
      setPending((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  }

  async function create(e: React.FormEvent) {
    e.preventDefault();
    const value = name?.trim();
    if (!value || !onCreate || creating) return;
    setCreating(true);
    try {
      await onCreate(value);
      setName(null);
    } catch {
      toast.error(t('The collection could not be created.'));
    } finally {
      setCreating(false);
    }
  }

  return (
    <Sheet
      open={open}
      onClose={() => { setName(null); onClose(); }}
      title={t('Collections')}
      description={collections.length > 0 ? t('Tap where this recipe belongs.') : t('Give your first collection a name, and this recipe goes into it.')}
    >
      <ul className="-mx-2 space-y-0.5">
        {collections.map((c) => {
          const inIt = selected.includes(c.id);
          const { pictures, count } = summaryOf(c.id);
          return (
            <li key={c.id}>
              <button
                type="button"
                aria-pressed={inIt}
                onClick={() => toggle(c.id, inIt)}
                className="w-full flex items-center gap-3 px-2 py-2 rounded-xl text-left hover:bg-sk-surface-low dark:hover:bg-muted"
              >
                <CollectionCover pictures={pictures} className="w-12 h-12 shrink-0 rounded-xl" />
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-semibold font-sans text-sk-on-surface dark:text-foreground truncate">{c.name}</span>
                  <span className="block text-xs font-sans text-sk-on-surface-variant dark:text-muted-foreground">{tn(count, '{n} recipe', '{n} recipes')}</span>
                </span>
                <span
                  aria-hidden="true"
                  className={cn(
                    'w-7 h-7 shrink-0 rounded-full flex items-center justify-center border-2 transition-colors',
                    inIt
                      ? 'bg-sk-primary border-sk-primary text-white dark:bg-primary dark:border-primary dark:text-primary-foreground'
                      : 'border-sk-outline-variant dark:border-border',
                    pending.has(c.id) && 'opacity-50',
                  )}
                >
                  {inIt && <Check className="w-4 h-4" strokeWidth={3} />}
                </span>
              </button>
            </li>
          );
        })}
        {onCreate && (
          <li>
            {name === null ? (
              <button
                type="button"
                onClick={() => { setName(''); requestAnimationFrame(() => field.current?.focus()); }}
                className="w-full flex items-center gap-3 px-2 py-2 rounded-xl text-left hover:bg-sk-surface-low dark:hover:bg-muted"
              >
                <span className="w-12 h-12 shrink-0 rounded-xl border-2 border-dashed border-sk-outline-variant dark:border-border flex items-center justify-center text-sk-primary dark:text-primary">
                  <Plus className="w-5 h-5" aria-hidden="true" />
                </span>
                <span className="text-sm font-semibold font-sans text-sk-primary dark:text-primary">{t('New collection')}</span>
              </button>
            ) : (
              <form className="flex items-center gap-2 px-2 py-2" onSubmit={create}>
                <input
                  ref={field}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  // Escape closes this field, not the sheet and the recipe behind it.
                  onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setName(null); } }}
                  maxLength={MAX_COLLECTION_NAME}
                  aria-label={t('New collection name')}
                  placeholder={t('Collection name')}
                  className="flex-1 min-w-0 h-11 px-4 rounded-xl border-0 bg-sk-surface-highest dark:bg-input text-sm font-sans text-sk-on-surface dark:text-foreground focus:outline-none focus:ring-2 focus:ring-sk-primary/30"
                />
                <button
                  type="submit"
                  disabled={!name.trim() || creating}
                  className="h-11 px-4 rounded-full bg-sk-primary dark:bg-primary text-white dark:text-primary-foreground text-sm font-semibold font-sans disabled:opacity-40"
                >
                  {t('Add')}
                </button>
              </form>
            )}
          </li>
        )}
      </ul>
    </Sheet>
  );
}
