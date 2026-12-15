import { useLayoutEffect, useRef } from 'react';
import { Check, Plus } from 'lucide-react';
import { useT } from '@/i18n';
import { styleLabel, type StyleTileState } from '@/lib/pictureStyles';
import { cn } from '@/lib/utils';
import type { ScenePicture } from '@/types';

export interface StripTile {
  style: string;
  picture: ScenePicture | null;
  state: StyleTileState;
}

/**
 * The styles of the scene seen, as one row of small pictures that scrolls
 * sideways, so the large picture above stays on screen whichever style is
 * tapped (a grid of three columns pushed it off a phone). A tap previews the
 * style above and writes nothing. A style ordered in Batch mode says it
 * arrives by tomorrow, with no spinner: nothing is happening on screen. The
 * style this person wants here (this recipe's, else their own) carries a tick.
 */
export function StyleStrip({ tiles, previewed, wanted, disabled, onPick }: {
  tiles: StripTile[];
  /** The style shown large. */
  previewed: string;
  wanted: string | null;
  disabled: boolean;
  onPick: (style: string) => void;
}) {
  const t = useT();
  const row = useRef<HTMLDivElement>(null);
  const buttons = useRef(new Map<string, HTMLButtonElement>());

  // The style shown large is in view when the sheet opens, sideways only:
  // the sheet itself is still sliding in, so nothing may scroll it.
  useLayoutEffect(() => {
    const container = row.current;
    const button = buttons.current.get(previewed);
    if (!container || !button) return;
    const left = button.offsetLeft;
    const right = left + button.offsetWidth;
    if (left < container.scrollLeft) container.scrollLeft = left;
    else if (right > container.scrollLeft + container.clientWidth) container.scrollLeft = right - container.clientWidth;
  }, [previewed]);

  return (
    <div
      ref={row}
      role="group"
      aria-label={t('Styles')}
      className="relative -mx-5 flex gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:thin]"
    >
      {tiles.map(({ style, picture, state }) => {
        const label = styleLabel(style);
        const isWanted = style === wanted;
        return (
          <button
            key={style}
            ref={(el) => { if (el) buttons.current.set(style, el); else buttons.current.delete(style); }}
            type="button"
            onClick={(e) => {
              e.currentTarget.scrollIntoView?.({ inline: 'nearest', block: 'nearest' });
              onPick(style);
            }}
            disabled={disabled}
            aria-pressed={style === previewed}
            aria-current={isWanted ? 'true' : undefined}
            aria-label={state === 'waiting' ? t('{style}, arrives by tomorrow', { style: label }) : label}
            className={cn(
              'w-[88px] shrink-0 rounded-xl p-1 text-left ring-2 ring-inset transition-colors disabled:opacity-60',
              style === previewed ? 'ring-sk-primary dark:ring-primary bg-sk-primary-fixed/40 dark:bg-primary/15' : 'ring-transparent hover:bg-sk-surface-low dark:hover:bg-muted',
            )}
          >
            <span
              className={cn(
                'relative block aspect-[4/3] overflow-hidden rounded-lg',
                picture ? 'bg-sk-surface-low dark:bg-muted' : 'border border-dashed border-sk-outline-variant dark:border-border bg-sk-surface-low/60 dark:bg-muted/50',
              )}
            >
              {picture ? (
                <img src={picture.url} alt="" loading="lazy" decoding="async" className="w-full h-full object-cover" />
              ) : state === 'waiting' ? (
                // At the bottom, clear of the tick in the corner.
                <span className="flex h-full w-full items-end justify-center px-1 pb-1.5 text-center text-[10px] font-sans font-semibold leading-tight text-sk-on-surface-variant dark:text-muted-foreground">
                  {t('Arrives by tomorrow')}
                </span>
              ) : (
                <span className="flex h-full w-full items-center justify-center text-sk-outline" aria-hidden="true">
                  <Plus className="w-4 h-4" />
                </span>
              )}
              {isWanted && (
                <span className="absolute top-1 left-1 inline-flex h-5 w-5 items-center justify-center rounded-full bg-sk-primary text-white dark:bg-primary dark:text-primary-foreground">
                  <Check className="w-3 h-3" aria-hidden="true" />
                </span>
              )}
            </span>
            <span className="mt-1 block text-[11px] font-sans font-semibold leading-tight text-sk-on-surface dark:text-foreground hyphens-auto [overflow-wrap:anywhere]">
              {label}
            </span>
          </button>
        );
      })}
    </div>
  );
}
