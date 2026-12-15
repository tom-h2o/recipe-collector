import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Check, Shuffle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { OFFERED_STYLES, styleEntry, styleLabel } from '@/lib/pictureStyles';
import { tn, useT } from '@/i18n';
import type { PictureStyleState } from '@/hooks/usePictureStyle';
import { RANDOM_STYLE, type StyleSetting } from '../../shared/sketchPrompt';

/**
 * Settings → General → "Style of your pictures": one row per style, a small art
 * lexicon (its name, epoch, what its pictures look like, best-known painters),
 * then Random, and what is true of the recipes shown in another style. The
 * choice is part of Settings' own state, saved with its Save button like the
 * temperature unit; Shuffle again, the line and its two buttons act at once,
 * on rows of the person's own. Data and actions are in usePictureStyle.
 */
interface Props {
  /** The style as chosen on this screen, saved or not; null until one is chosen. */
  value: StyleSetting | null;
  onChange: (style: StyleSetting) => void;
  state: PictureStyleState;
  /** Filters the recipe list to the recipes in another style (Settings closes). */
  onShowOther: () => void;
  /** After the other-style choices were cleared: the list's pictures follow. */
  onCleared: () => void;
  /** After Shuffle again dealt Random anew: the list's pictures follow. */
  onShuffled: () => void;
}

/** Every row of the lexicon, in order: the seven styles, then Random. */
const ROWS: readonly StyleSetting[] = [...OFFERED_STYLES, RANDOM_STYLE];

/**
 * One row of the lexicon: a full-width button named by the style alone
 * (`aria-label`), with the era beside the name. Folded, that is all; the
 * chosen row unfolds below it what the pictures look like and who is best
 * known for it (`aria-expanded`). Era, text and painters are one element,
 * `aria-describedby`'s target (`display: contents`, so its parts lay out as
 * the row's own lines); text and painters are in it only while unfolded.
 * Chosen: the soft green of a chosen chip and a tick.
 */
export function StyleChoiceRow({ id, chosen, onChoose }: { id: StyleSetting; chosen: boolean; onChoose: () => void }) {
  const entry = styleEntry(id);
  const descId = `picture-style-desc-${id}`;
  return (
    <button
      type="button"
      aria-pressed={chosen}
      aria-expanded={chosen}
      aria-label={styleLabel(id)}
      aria-describedby={descId}
      onClick={onChoose}
      className={cn(
        'flex w-full min-h-11 items-start gap-3 rounded-xl px-3 py-2.5 text-left font-sans ring-1 ring-inset transition-colors',
        chosen
          ? 'bg-sk-primary-fixed/70 text-sk-on-primary-fixed ring-sk-primary/25 dark:bg-primary/20 dark:text-primary dark:ring-primary/30'
          : 'bg-white/60 text-sk-on-surface-variant ring-sk-outline-variant/70 hover:bg-sk-surface-low dark:bg-white/[0.03] dark:text-muted-foreground dark:ring-white/10 dark:hover:bg-white/[0.06]',
      )}
    >
      <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-1.5 gap-y-1">
        <span className="text-sm font-semibold text-sk-on-surface dark:text-foreground">{styleLabel(id)}</span>
        <span id={descId} className="contents">
          <span className="text-xs font-normal"><span aria-hidden="true">· </span>{entry.era}</span>
          {chosen && (
            <>
              <span className="basis-full text-xs font-normal leading-snug">{entry.text}</span>
              {entry.known && <span className="basis-full text-xs font-normal leading-snug opacity-80">{entry.known}</span>}
            </>
          )}
        </span>
      </span>
      <Check className={cn('mt-0.5 h-4 w-4 shrink-0', chosen ? 'opacity-100' : 'opacity-0')} aria-hidden="true" />
    </button>
  );
}

export function SettingsPicturesStyle({ value, onChange, state, onShowOther, onCleared, onShuffled }: Props) {
  const t = useT();
  const n = state.otherStyleRecipeIds.length;

  return (
    <div className="space-y-2">
      <Label id="settings-picture-style-label" className="font-semibold text-zinc-700 dark:text-zinc-300">{t('Style of your pictures')}</Label>
      <div role="group" aria-labelledby="settings-picture-style-label" className="space-y-2">
        {ROWS.map((style) => (
          <StyleChoiceRow key={style} id={style} chosen={value === style} onChoose={() => onChange(style)} />
        ))}
      </div>
      {/* Random as saved, and still chosen here: deal the styles anew, at once. */}
      {state.random && value === RANDOM_STYLE && (
        <div className="space-y-1">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={state.shuffling}
            onClick={async () => { if (await state.shuffle()) onShuffled(); }}
            className="rounded-full"
          >
            <Shuffle className="h-4 w-4" aria-hidden="true" />
            {t('Shuffle again')}
          </Button>
          {state.shuffleError && <p role="alert" className="text-xs text-red-600 dark:text-red-400">{state.shuffleError}</p>}
        </div>
      )}
      <p className="text-xs text-zinc-500 dark:text-zinc-400">{t('Applies to all recipes except those you chose a style for yourself.')}</p>
      {value === null && (
        <p className="text-xs text-zinc-500 dark:text-zinc-400">{t('Until you choose: {style}', { style: styleLabel(state.adminDefault) })}</p>
      )}
      {n > 0 && (
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-3 space-y-2">
          <p className="text-sm text-zinc-700 dark:text-zinc-300">{tn(n, '{n} recipe shows another style', '{n} recipes show another style')}</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" onClick={onShowOther} className="rounded-full">{t('Show')}</Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={state.busy}
              onClick={async () => { if (await state.useMineEverywhere()) onCleared(); }}
              className="rounded-full"
            >
              {t('Use my style everywhere')}
            </Button>
          </div>
          {state.error && <p role="alert" className="text-xs text-red-600 dark:text-red-400">{state.error}</p>}
        </div>
      )}
    </div>
  );
}
