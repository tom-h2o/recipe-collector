import { Lightbulb, Paintbrush } from 'lucide-react';
import { useT } from '@/i18n';
import { styleLabel, variantLabel } from '@/lib/pictureStyles';
import { cn } from '@/lib/utils';
import type { ScenePicture } from '@/types';
import type { PictureStyleId } from '../../../shared/sketchPrompt';

/**
 * The row under the styles for Pop Art and Modern (the epoch's variants) and
 * Creative (the ideas painted so far). A painted one previews above on a
 * tap; a variant not painted yet is a dashed tile, "Paint as Frosting", and
 * Creative ends with **New idea**: both paint at once, one of the day's
 * pictures. Only where painting is possible (pictures on, a scene of today's
 * kind); otherwise only what is painted is listed, and nothing if that is
 * nothing. Any other style shows its pictures here only when it has several,
 * painted before a style was painted once per scene.
 */
export function VariantRow({ style, tiles, previewedId, shownId, canPaint, disabled, onPick, onPaint }: {
  style: PictureStyleId;
  tiles: { variant: string | null; picture: ScenePicture | null }[];
  /** The picture shown large. */
  previewedId: string | null;
  /** The picture of this style this person sees. */
  shownId: string | null;
  canPaint: boolean;
  disabled: boolean;
  onPick: (pictureId: string) => void;
  /** Paints the style again: as this variant, or a new idea. */
  onPaint: (variant?: string) => void;
}) {
  const t = useT();
  let numbered = 0;
  type Item = { key: string; picture: ScenePicture | null; label: string; variant: string | null };
  const items = tiles.flatMap(({ variant, picture }): Item[] => {
    if (picture) {
      const label = variant ? variantLabel(variant) : t('Picture {n}', { n: ++numbered });
      return [{ key: picture.id, picture, label, variant }];
    }
    return canPaint && variant ? [{ key: `paint:${variant}`, picture: null, label: t('Paint as {variant}', { variant: variantLabel(variant) }), variant }] : [];
  });
  const newIdea = canPaint && style === 'surprise';
  if (items.length === 0 && !newIdea) return null;

  const dashed = 'flex aspect-[4/3] items-center justify-center rounded-lg border border-dashed border-sk-outline-variant dark:border-border bg-sk-surface-low/60 dark:bg-muted/50 text-sk-primary dark:text-primary';
  const tileClass = 'w-[88px] shrink-0 rounded-xl p-1 text-left ring-2 ring-inset transition-colors disabled:opacity-60';
  const labelClass = 'mt-1 block text-[11px] font-sans font-semibold leading-tight text-sk-on-surface dark:text-foreground hyphens-auto [overflow-wrap:anywhere]';

  return (
    <div role="group" aria-label={styleLabel(style)} className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:thin]">
      {items.map(({ key, picture, label, variant }) => picture ? (
        <button
          key={key}
          type="button"
          onClick={() => onPick(picture.id)}
          disabled={disabled}
          aria-pressed={picture.id === previewedId}
          aria-current={picture.id === shownId ? 'true' : undefined}
          className={cn(tileClass, picture.id === previewedId ? 'ring-sk-primary dark:ring-primary bg-sk-primary-fixed/40 dark:bg-primary/15' : 'ring-transparent hover:bg-sk-surface-low dark:hover:bg-muted')}
        >
          <span className="block aspect-[4/3] overflow-hidden rounded-lg bg-sk-surface-low dark:bg-muted">
            <img src={picture.url} alt="" loading="lazy" decoding="async" className="w-full h-full object-cover" />
          </span>
          <span className={labelClass}>{label}</span>
        </button>
      ) : (
        <button
          key={key}
          type="button"
          onClick={() => onPaint(variant ?? undefined)}
          disabled={disabled}
          className={cn(tileClass, 'ring-transparent hover:bg-sk-surface-low dark:hover:bg-muted')}
        >
          <span className={dashed} aria-hidden="true"><Paintbrush className="w-4 h-4" /></span>
          <span className={labelClass}>{label}</span>
        </button>
      ))}
      {newIdea && (
        <button
          type="button"
          onClick={() => onPaint()}
          disabled={disabled}
          className={cn(tileClass, 'ring-transparent hover:bg-sk-surface-low dark:hover:bg-muted')}
        >
          <span className={dashed} aria-hidden="true"><Lightbulb className="w-4 h-4" /></span>
          <span className={labelClass}>{t('New idea')}</span>
        </button>
      )}
    </div>
  );
}
