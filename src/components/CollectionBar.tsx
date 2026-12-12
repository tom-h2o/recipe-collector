import { useRef, useState } from 'react';
import { ChevronDown, ChevronLeft, MoreHorizontal, Pencil, Plus, Send, Trash2 } from 'lucide-react';
import { CollectionCover } from '@/components/CollectionCover';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Sheet } from '@/components/Sheet';
import { tn, useT } from '@/i18n';
import { cn } from '@/lib/utils';
import type { CollectionSummary } from '@/lib/collectionCovers';
import type { Collection } from '@/types';

interface Props {
  collections: Collection[];
  activeCollectionId: string | null;
  onChange: (id: string | null) => void;
  onCreate: (name: string) => Promise<void>;
  onRename: (id: string, name: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  /** A collection's count and the pictures for its cover. */
  summaryOf: (id: string) => CollectionSummary;
  /** Send the open collection to someone; no button without it. */
  onSend?: (collection: Collection) => void;
}

const MAX_COLLECTION_NAME = 40;
const FIELD = 'bg-sk-surface-highest dark:bg-input border-0 focus-visible:ring-sk-primary/30 rounded-xl';
const PRIMARY = 'rounded-full bg-sk-primary hover:bg-sk-primary-container text-white dark:text-primary-foreground border-0';

/** Per device, like the other conveniences: folded stays folded until opened. */
const FOLDED_KEY = 'sk-collections-folded';

function readFolded(): boolean {
  try {
    return localStorage.getItem(FOLDED_KEY) === '1';
  } catch {
    return false;
  }
}

function writeFolded(folded: boolean) {
  try {
    if (folded) localStorage.setItem(FOLDED_KEY, '1');
    else localStorage.removeItem(FOLDED_KEY);
  } catch {
    // Unavailable storage: the shelf opens again next time, nothing else.
  }
}

/**
 * The vault's collections, as a shelf above the filters: one card per
 * collection with up to four of its recipes' pictures, like albums, scrolling
 * sideways on a phone, and a last card to make a new one. Its heading folds
 * the shelf away (on a phone it moves the first recipe down by about 190 px),
 * and it stays folded on this device until opened again. An open collection
 * replaces the shelf with its own head: back to all recipes, its cover, name
 * and size, a paper plane to send it to someone (as copies, migration 0089),
 * and ⋯ for renaming and deleting. With no collections nothing is
 * shown; the first one is made from a recipe ("Add to a collection").
 *
 * They used to be a row of chips with a pencil and a bin that appeared only on
 * mouse hover. Editing is its own sheet, and deleting asks first.
 */
export function CollectionBar({ collections, activeCollectionId, onChange, onCreate, onRename, onDelete, summaryOf, onSend }: Props) {
  const t = useT();
  const [creating, setCreating] = useState(false);
  const [managing, setManaging] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Inside the Edit sheet: the collection being renamed, or about to be deleted.
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [deleting, setDeleting] = useState<Collection | null>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const [folded, setFolded] = useState(readFolded);

  const countOf = (id: string) => summaryOf(id).count;

  function toggleFolded() {
    setFolded((was) => {
      writeFolded(!was);
      return !was;
    });
  }
  const active = collections.find((c) => c.id === activeCollectionId) ?? null;

  function closeManage() {
    setManaging(false);
    setRenaming(null);
    setDeleting(null);
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const value = name.trim();
    if (!value || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onCreate(value);
      setName('');
      setCreating(false);
    } catch {
      setError(t('The collection could not be created. Please try again.'));
    } finally {
      setBusy(false);
    }
  }

  async function handleRename(e: React.FormEvent) {
    e.preventDefault();
    if (!renaming || !renaming.name.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onRename(renaming.id, renaming.name.trim());
      setRenaming(null);
    } catch {
      setError(t('The name could not be saved. Please try again.'));
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    if (!deleting || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onDelete(deleting.id);
      setDeleting(null);
    } catch {
      setError(t('The collection could not be deleted. Please try again.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {active ? (
        // An open collection: its own head, with the way back to all recipes.
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => onChange(null)}
            aria-label={t('All recipes')}
            className="h-10 w-10 shrink-0 rounded-full bg-sk-surface-low dark:bg-muted text-sk-on-surface dark:text-foreground flex items-center justify-center"
          >
            <ChevronLeft className="w-5 h-5" aria-hidden="true" />
          </button>
          <CollectionCover pictures={summaryOf(active.id).pictures} className="w-12 h-12 shrink-0 rounded-xl" />
          <div className="flex-1 min-w-0">
            {/* Two lines before it is cut: the send and ⋯ buttons leave a phone little room. */}
            <h2 className="font-serif text-xl leading-tight text-sk-on-surface dark:text-foreground line-clamp-2 hyphens-auto break-words">{active.name}</h2>
            <p className="text-xs font-sans text-sk-on-surface-variant dark:text-muted-foreground">{tn(countOf(active.id), '{n} recipe', '{n} recipes')}</p>
          </div>
          {/* An empty collection has nothing to send. */}
          {onSend && countOf(active.id) > 0 && (
            <button
              type="button"
              onClick={() => onSend(active)}
              aria-label={t('Send collection')}
              title={t('Send collection')}
              className="h-10 w-10 shrink-0 rounded-full text-sk-primary dark:text-primary flex items-center justify-center hover:bg-sk-surface-low dark:hover:bg-muted"
            >
              <Send className="w-5 h-5" aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            onClick={() => { setError(null); setManaging(true); }}
            aria-label={t('Edit collections')}
            className={cn('h-10 w-10 shrink-0 rounded-full text-sk-on-surface-variant dark:text-muted-foreground flex items-center justify-center hover:bg-sk-surface-low dark:hover:bg-muted', onSend && countOf(active.id) > 0 && '-ml-2')}
          >
            <MoreHorizontal className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>
      ) : collections.length > 0 ? (
        // The shelf: one card per collection, scrolling sideways on a phone.
        <section aria-labelledby="collections-heading" className={folded ? '' : 'space-y-2'}>
          <div className="flex items-center justify-between">
            <h2 id="collections-heading" className="font-serif text-lg text-sk-on-surface dark:text-foreground">
              <button
                type="button"
                onClick={toggleFolded}
                aria-expanded={!folded}
                aria-controls="collections-shelf"
                className="-ml-1 flex items-center gap-1.5 rounded-lg px-1 py-1.5"
              >
                {t('Collections')}
                {folded && (
                  <span className="font-sans text-sm tabular-nums text-sk-on-surface-variant dark:text-muted-foreground">{collections.length}</span>
                )}
                <ChevronDown
                  aria-hidden="true"
                  className={cn('w-4 h-4 text-sk-on-surface-variant dark:text-muted-foreground transition-transform motion-reduce:transition-none', folded && '-rotate-90')}
                />
              </button>
            </h2>
            {!folded && (
              <button type="button" onClick={() => { setError(null); setManaging(true); }} aria-label={t('Edit collections')} className="text-sm font-semibold font-sans text-sk-primary dark:text-primary px-1 py-1">
                {t('Edit')}
              </button>
            )}
          </div>
          <div id="collections-shelf" className={cn(folded ? 'hidden' : 'flex', 'items-start gap-3 overflow-x-auto scrollbar-none -mx-4 px-4 pb-2 sm:mx-0 sm:px-0')}>
            {collections.map((c) => (
              <button
                key={c.id}
                type="button"
                data-pressable="surface"
                onClick={() => onChange(c.id)}
                className="shrink-0 w-[124px] sm:w-[148px] text-left"
              >
                <CollectionCover pictures={summaryOf(c.id).pictures} className="w-[124px] h-[124px] sm:w-[148px] sm:h-[148px] rounded-2xl collection-card" />
                <span className="mt-2 block text-sm font-semibold font-sans text-sk-on-surface dark:text-foreground truncate">{c.name}</span>
                <span className="block text-xs font-sans text-sk-on-surface-variant dark:text-muted-foreground">{tn(countOf(c.id), '{n} recipe', '{n} recipes')}</span>
              </button>
            ))}
            <button
              type="button"
              onClick={() => { setName(''); setError(null); setCreating(true); }}
              className="shrink-0 w-[124px] sm:w-[148px] text-left"
            >
              <span className="w-[124px] h-[124px] sm:w-[148px] sm:h-[148px] rounded-2xl border-2 border-dashed border-sk-outline-variant dark:border-border flex items-center justify-center text-sk-primary dark:text-primary">
                <Plus className="w-7 h-7" aria-hidden="true" />
              </span>
              <span className="mt-2 block text-sm font-semibold font-sans text-sk-on-surface-variant dark:text-muted-foreground">{t('New collection')}</span>
            </button>
          </div>
        </section>
      ) : null}

      <Sheet
        open={creating}
        onClose={() => setCreating(false)}
        title={t('New collection')}
        description={t('A named group of recipes, such as “Weeknight” or “For guests”. Add recipes to it from the recipe itself.')}
        initialFocus={nameInput}
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <Input
            ref={nameInput}
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={MAX_COLLECTION_NAME}
            aria-label={t('Collection name')}
            placeholder={t('Collection name')}
            className={FIELD}
          />
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={() => setCreating(false)} className="flex-1 rounded-full">{t('Cancel')}</Button>
            <Button type="submit" disabled={!name.trim() || busy} className={`flex-1 ${PRIMARY}`}>
              {busy ? t('Creating…') : t('Create')}
            </Button>
          </div>
        </form>
      </Sheet>

      <Sheet
        open={managing}
        onClose={closeManage}
        title={deleting ? t('Delete “{name}”?', { name: deleting.name }) : t('Collections')}
        description={deleting
          ? (countOf(deleting.id) > 0
            ? tn(countOf(deleting.id), 'Only the collection goes. Its recipe stays with your recipes.', 'Only the collection goes. Its {n} recipes stay with your recipes.')
            : t('It has no recipes in it.'))
          : t('Rename or delete a collection. Recipes are never deleted with it.')}
      >
        {error && <p role="alert" className="mb-3 text-sm text-destructive">{error}</p>}
        {deleting ? (
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={() => setDeleting(null)} className="flex-1 rounded-full">{t('Keep it')}</Button>
            <Button type="button" onClick={handleDelete} disabled={busy} className="flex-1 rounded-full bg-destructive hover:bg-destructive/90 text-white border-0">
              {busy ? t('Deleting…') : t('Delete')}
            </Button>
          </div>
        ) : (
          <ul className="-mx-2 space-y-0.5">
            {collections.map((c) => (
              <li key={c.id}>
                {renaming?.id === c.id ? (
                  <form onSubmit={handleRename} className="flex items-center gap-2 px-2 py-1">
                    <Input
                      autoFocus
                      value={renaming.name}
                      onChange={(e) => setRenaming({ id: c.id, name: e.target.value })}
                      onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setRenaming(null); } }}
                      maxLength={MAX_COLLECTION_NAME}
                      aria-label={t('New name for {name}', { name: c.name })}
                      className={`${FIELD} flex-1 min-w-0`}
                    />
                    <Button type="button" variant="outline" size="sm" onClick={() => setRenaming(null)} className="rounded-full">{t('Cancel')}</Button>
                    <Button type="submit" size="sm" disabled={!renaming.name.trim() || busy} className={PRIMARY}>{t('Save')}</Button>
                  </form>
                ) : (
                  <div className="flex items-center gap-1 pl-3 pr-1 min-h-12 rounded-xl">
                    <span className="flex-1 min-w-0 truncate text-sm font-sans text-sk-on-surface dark:text-foreground">{c.name}</span>
                    <span className="text-xs tabular-nums text-sk-on-surface-variant dark:text-muted-foreground mr-1">
                      {tn(countOf(c.id), '{n} recipe', '{n} recipes')}
                    </span>
                    <button
                      type="button"
                      onClick={() => setRenaming({ id: c.id, name: c.name })}
                      aria-label={t('Rename {name}', { name: c.name })}
                      className="inline-flex h-10 w-10 items-center justify-center rounded-full text-sk-outline dark:text-muted-foreground hover:bg-sk-surface-low dark:hover:bg-muted hover:text-sk-primary dark:hover:text-primary transition-colors"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleting(c)}
                      aria-label={t('Delete {name}', { name: c.name })}
                      className="inline-flex h-10 w-10 items-center justify-center rounded-full text-sk-outline dark:text-muted-foreground hover:bg-destructive/8 hover:text-destructive transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Sheet>
    </>
  );
}
