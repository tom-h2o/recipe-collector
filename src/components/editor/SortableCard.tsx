import { useCallback, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, ChevronUp, GripVertical, MoreHorizontal, Trash2 } from 'lucide-react';
import { AnchoredMenu } from '@/components/AnchoredMenu';
import type { SortableDrag } from '@/hooks/useSortableDrag';
import { useT } from '@/i18n';

interface Props {
  index: number;
  count: number;
  /** What the ⋯ button is for: "Options for step 3". */
  menuLabel: string;
  /** A translation's row: its words can change, its place cannot. */
  fixed?: boolean;
  drag: SortableDrag;
  onMove: (to: number) => void;
  onDelete: () => void;
  /** Beside the grip: the step's number, or an ingredient's amount and name. */
  head: ReactNode;
  children: ReactNode;
  /** Between this card and the next; hidden while a card is dragged. */
  after?: ReactNode;
}

const MENU_ITEM =
  'flex items-center gap-2.5 w-full px-3 py-3 rounded-xl text-sm font-medium font-sans text-left transition-colors ' +
  'text-sk-on-surface-variant dark:text-muted-foreground disabled:opacity-40';

/**
 * One row of a list in the recipe editor, a step or an ingredient: a grip to
 * drag it by, its fields, and a ⋯ menu that moves it a place or deletes it for
 * whoever does not drag. Grip and ⋯ are 44 px, the arrows they replaced were 20.
 */
export function SortableCard({ index, count, menuLabel, fixed = false, drag, onMove, onDelete, head, children, after }: Props) {
  const t = useT();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const closeMenu = useCallback(() => setMenuOpen(false), []);
  const grip = drag.gripProps(index);

  /** A place up or down; the focus goes along, so doing it again goes on with the same card. */
  function moveTo(to: number) {
    closeMenu();
    onMove(to);
    const cards = menuButton.current?.closest('[data-sortable]')?.parentElement?.children;
    requestAnimationFrame(() => cards?.[to]?.querySelector<HTMLElement>('[aria-haspopup="menu"]')?.focus());
  }

  return (
    <li data-sortable style={drag.style(index)}>
      <div
        className={`rounded-xl border bg-white transition-shadow ${
          drag.dragging === index
            ? 'border-sk-primary/50 shadow-lg dark:bg-zinc-800'
            : 'border-sk-outline-variant/50 dark:border-zinc-700 dark:bg-zinc-800/60'
        }`}
      >
        <div className="flex items-center">
          {!fixed && (
            <button
              type="button"
              // Dragging needs a pointer; the keyboard has the ⋯ menu.
              tabIndex={-1}
              aria-label={t('Drag to move')}
              title={t('Drag to move')}
              onPointerDown={grip.onPointerDown}
              style={grip.style}
              className="flex size-11 shrink-0 cursor-grab select-none items-center justify-center text-sk-outline active:cursor-grabbing dark:text-zinc-400"
            >
              <GripVertical className="size-5" aria-hidden="true" />
            </button>
          )}
          <div className={`min-w-0 flex-1 ${fixed ? 'px-3 pt-2' : ''}`}>{head}</div>
          {!fixed && (
            <>
              <button
                ref={menuButton}
                type="button"
                aria-label={menuLabel}
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen((open) => !open)}
                className="flex size-11 shrink-0 items-center justify-center rounded-full text-sk-outline transition-colors hover:text-sk-primary dark:text-zinc-400 dark:hover:text-primary"
              >
                <MoreHorizontal className="size-5" aria-hidden="true" />
              </button>
              <AnchoredMenu open={menuOpen} onClose={closeMenu} anchorRef={menuButton} className="w-52 glass glass-menu rounded-2xl p-2 flex flex-col gap-0.5">
                <button type="button" role="menuitem" disabled={index === 0} onClick={() => moveTo(index - 1)} className={`${MENU_ITEM} enabled:hover:bg-sk-surface-low enabled:hover:text-sk-primary dark:enabled:hover:bg-muted dark:enabled:hover:text-primary`}>
                  <ChevronUp className="size-4 shrink-0" aria-hidden="true" /> {t('Move up')}
                </button>
                <button type="button" role="menuitem" disabled={index === count - 1} onClick={() => moveTo(index + 1)} className={`${MENU_ITEM} enabled:hover:bg-sk-surface-low enabled:hover:text-sk-primary dark:enabled:hover:bg-muted dark:enabled:hover:text-primary`}>
                  <ChevronDown className="size-4 shrink-0" aria-hidden="true" /> {t('Move down')}
                </button>
                <div className="my-1 h-px bg-sk-outline-variant/40 dark:bg-border" role="separator" />
                <button type="button" role="menuitem" onClick={() => { closeMenu(); onDelete(); }} className={`${MENU_ITEM} hover:bg-destructive/10 hover:text-destructive`}>
                  <Trash2 className="size-4 shrink-0" aria-hidden="true" /> {t('Delete')}
                </button>
              </AnchoredMenu>
            </>
          )}
        </div>
        {children}
      </div>
      {after && <div className={drag.dragging === null ? '' : 'invisible'}>{after}</div>}
    </li>
  );
}
