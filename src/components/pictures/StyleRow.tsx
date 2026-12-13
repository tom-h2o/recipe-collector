import { useState } from 'react';
import { Check, Trash2 } from 'lucide-react';
import { tn, useT } from '@/i18n';
import { styleLabel, variantLabel } from '@/lib/pictureStyles';
import { cn } from '@/lib/utils';
import type { ScenePicture } from '@/types';

/**
 * Every picture of one style in the scene seen, when it has more than one
 * (painted again, or as another variant). The one the person sees is ticked;
 * tapping another shows it large above, and **Show this one** makes it the
 * one they see, which is their own choice and no AI call.
 *
 * Deleting takes a picture from everyone who sees the recipe, so it is the
 * owner's alone, and never offered for the picture they see themselves; the
 * server refuses it too while anyone else shows it, said in the sheet.
 */
export function StyleRow({ style, pictures, shownId, pickedId, busy, canDelete, onPick, onShow, onDelete }: {
  style: string;
  /** Oldest first. */
  pictures: ScenePicture[];
  /** The one the person sees. */
  shownId: string | null;
  /** The one shown large above, picked in this row. */
  pickedId: string | null;
  busy: boolean;
  canDelete: boolean;
  onPick: (id: string) => void;
  onShow: () => void;
  onDelete: (id: string) => Promise<boolean>;
}) {
  const t = useT();
  const [confirming, setConfirming] = useState(false);
  const label = tn(pictures.length, '{style} · {n} picture in this scene', '{style} · {n} pictures in this scene', { style: styleLabel(style) });
  const picked = pickedId ?? shownId;
  const canShow = !!picked && picked !== shownId;

  return (
    <div role="group" aria-label={label} className="space-y-2">
      <p className="text-xs font-sans font-semibold text-sk-on-surface-variant dark:text-muted-foreground" aria-hidden="true">{label}</p>
      <div className="grid grid-cols-4 gap-2">
        {pictures.map((p, i) => {
          const isShown = p.id === shownId;
          const isPicked = p.id === picked;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => { setConfirming(false); onPick(p.id); }}
              aria-pressed={isPicked}
              aria-current={isShown ? 'true' : undefined}
              className="min-w-0 space-y-1 text-left"
            >
              <span className={cn('relative block aspect-[4/3] overflow-hidden rounded-lg ring-2', isPicked ? 'ring-sk-primary dark:ring-primary' : 'ring-transparent')}>
                <img src={p.url} alt="" loading="lazy" decoding="async" className="w-full h-full object-cover" />
                {isShown && (
                  <span className="absolute top-1 right-1 inline-flex h-5 w-5 items-center justify-center rounded-full bg-sk-primary text-white dark:bg-primary dark:text-primary-foreground">
                    <Check className="w-3 h-3" aria-hidden="true" />
                  </span>
                )}
              </span>
              <span className="block truncate text-[11px] font-sans font-semibold text-sk-on-surface dark:text-foreground">
                {p.variant ? variantLabel(p.variant) : t('Picture {n}', { n: i + 1 })}
              </span>
            </button>
          );
        })}
      </div>

      {confirming && canDelete && canShow ? (
        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-sk-surface-low dark:bg-muted px-3 py-2">
          <span className="flex-1 min-w-[10rem] text-sm font-sans text-sk-on-surface dark:text-foreground">{t('Delete this picture for everyone?')}</span>
          <button
            type="button"
            onClick={async () => { await onDelete(picked!); setConfirming(false); }}
            disabled={busy}
            className="rounded-full bg-destructive px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
          >
            {t('Delete')}
          </button>
          <button
            type="button"
            onClick={() => setConfirming(false)}
            className="rounded-full px-3 py-1.5 text-xs font-semibold text-sk-on-surface-variant dark:text-muted-foreground"
          >
            {t('Cancel')}
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onShow}
            disabled={!canShow || busy}
            className="rounded-full bg-sk-primary px-3.5 py-1.5 text-xs font-semibold text-white disabled:opacity-40 dark:bg-primary dark:text-primary-foreground"
          >
            {t('Show this one')}
          </button>
          {canDelete && canShow && (
            <button
              type="button"
              onClick={() => setConfirming(true)}
              disabled={busy}
              className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold text-destructive disabled:opacity-40"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" /> {t('Delete this picture')}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
