import { useId, useState } from 'react';
import { Check, Star, Trash2 } from 'lucide-react';
import { useT } from '@/i18n';

/**
 * What can be done with the picture shown large. **Use as cover** makes it
 * what the recipe shows, for this person; when its style is not their own it
 * also becomes this recipe's style, which the line under the button says
 * before the tap. When it is already what the recipe shows: "This is the
 * cover" with a tick. Back to my style is not repeated here: it stands in the
 * line above that says where the style comes from.
 *
 * Deleting takes a picture from everyone who sees the recipe, so it is the
 * owner's alone, and never offered for the picture of its style they see; the
 * server refuses it too while anyone else shows it, said in the sheet.
 */
export function ThisPictureBlock({ isCover, canUse, insteadOf, canDelete, busy, onUse, onDelete }: {
  /** The picture shown large is what the recipe shows. */
  isCover: boolean;
  canUse: boolean;
  /** The style this recipe would then show instead of the person's own; null when it would not change. */
  insteadOf: string | null;
  canDelete: boolean;
  busy: boolean;
  onUse: () => void;
  onDelete: () => Promise<boolean>;
}) {
  const t = useT();
  const headingId = useId();
  const [confirming, setConfirming] = useState(false);
  if (!isCover && !canUse && !canDelete) return null;

  const button = 'inline-flex min-h-11 w-full sm:w-auto items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold font-sans disabled:opacity-50';

  return (
    <section aria-labelledby={headingId} className="space-y-2">
      <h3 id={headingId} className="text-[11px] font-sans font-semibold uppercase tracking-wider text-sk-outline dark:text-muted-foreground">
        {t('This picture')}
      </h3>
      {isCover ? (
        <p className="inline-flex min-h-11 w-full sm:w-auto items-center justify-center gap-2 rounded-full bg-sk-primary-fixed/45 dark:bg-primary/15 px-5 text-sm font-semibold font-sans text-sk-on-primary-fixed dark:text-primary">
          <Check className="w-4 h-4 shrink-0" aria-hidden="true" /> {t('This is the cover')}
        </p>
      ) : canUse && (
        <div className="space-y-1.5">
          <button
            type="button"
            onClick={onUse}
            disabled={busy}
            className={`${button} bg-sk-primary text-white dark:bg-primary dark:text-primary-foreground`}
          >
            <Star className="w-4 h-4 shrink-0" aria-hidden="true" /> {t('Use as cover')}
          </button>
          {insteadOf && (
            <p className="text-xs font-sans text-sk-on-surface-variant dark:text-muted-foreground">
              {t('This recipe then shows {style} instead of your style.', { style: insteadOf })}
            </p>
          )}
        </div>
      )}

      {canDelete && (confirming ? (
        <div className="space-y-2 rounded-xl bg-sk-surface-low dark:bg-muted px-3 py-3">
          <p className="text-sm font-sans text-sk-on-surface dark:text-foreground">{t('Delete this picture for everyone?')}</p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={async () => { await onDelete(); setConfirming(false); }}
              disabled={busy}
              className={`${button} bg-destructive text-white`}
            >
              {t('Delete')}
            </button>
            <button
              type="button"
              onClick={() => setConfirming(false)}
              className={`${button} text-sk-on-surface-variant dark:text-muted-foreground ring-1 ring-inset ring-sk-outline-variant/70 dark:ring-white/10`}
            >
              {t('Cancel')}
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          disabled={busy}
          className={`${button} text-destructive ring-1 ring-inset ring-destructive/30 hover:bg-destructive/10`}
        >
          <Trash2 className="w-4 h-4 shrink-0" aria-hidden="true" /> {t('Delete this picture')}
        </button>
      ))}
    </section>
  );
}
