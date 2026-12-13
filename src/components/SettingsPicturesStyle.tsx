import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { chipClass } from '@/lib/tags';
import { OFFERED_STYLES, styleLabel } from '@/lib/pictureStyles';
import { tn, useT } from '@/i18n';
import type { PictureStyleState } from '@/hooks/usePictureStyle';
import type { PictureStyleId } from '../../shared/sketchPrompt';

/**
 * Settings → General → "Style of your pictures": one chip per style (named by
 * its epoch), and what is true of the recipes shown in another style. The
 * choice is part of Settings' own state, saved with its Save button like the
 * temperature unit; the line and its two buttons act at once, on rows of the
 * person's own. Data and actions are in usePictureStyle.
 */
interface Props {
  /** The style as chosen on this screen, saved or not; null until one is chosen. */
  value: PictureStyleId | null;
  onChange: (style: PictureStyleId) => void;
  state: PictureStyleState;
  /** Filters the recipe list to the recipes in another style (Settings closes). */
  onShowOther: () => void;
  /** After the other-style choices were cleared: the list's pictures follow. */
  onCleared: () => void;
}

export function SettingsPicturesStyle({ value, onChange, state, onShowOther, onCleared }: Props) {
  const t = useT();
  const n = state.otherStyleRecipeIds.length;

  return (
    <div className="space-y-2">
      <Label id="settings-picture-style-label" className="font-semibold text-zinc-700 dark:text-zinc-300">{t('Style of your pictures')}</Label>
      <div role="group" aria-labelledby="settings-picture-style-label" className="flex flex-wrap gap-2">
        {OFFERED_STYLES.map((style) => (
          <button key={style} type="button" aria-pressed={value === style} onClick={() => onChange(style)} className={chipClass(value === style)}>
            {styleLabel(style)}
          </button>
        ))}
      </div>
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
