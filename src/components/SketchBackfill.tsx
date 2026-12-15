import { Loader2, Palette } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { dateLocale, tn, translateMessage, useT } from '@/i18n';
import { chipClass } from '@/lib/tags';
import { styleLabel } from '@/lib/pictureStyles';
import { usePictureBackfill, type PictureCounts } from '@/hooks/usePictureBackfill';
import { formatBytes } from '@/lib/imageUtils';
import { formatDuration } from '@/lib/parseDurations';
import { SKETCH_MODELS } from '../../shared/sketchModels';
import { PICTURE_STYLE_IDS } from '../../shared/sketchPrompt';

/** Creative is no one's default: it is written anew for every scene. */
const DEFAULT_STYLES = PICTURE_STYLE_IDS.filter((id) => id !== 'surprise');

/**
 * Admin → System: pictures of dishes (migrations 0085, 0093).
 *
 * Off until an image model is chosen here: image output has no free
 * allowance, so the Gemini key needs billing first. The default style is the
 * style of everyone who has not chosen their own in Settings; every style is
 * painted with each scene, so changing it paints nothing.
 *
 * **Paint scenes in every style (batch)** gives each recipe that shows a
 * painting and has no scene of its own a scene, and queues all seven styles
 * of it for Gemini's Batch mode (half the price, finished within a day); then
 * the styles that scenes of their own lack. Nothing is painted at once and
 * nothing is taken from anyone's allowance. A scene whose pictures failed
 * or were never queued counts as lacking a style and is sent again. A step
 * in which Batch mode refused every batch stops the run and says why.
 * **Collect finished pictures** brings in what the batches have finished;
 * opening the card does it once.
 */
/**
 * Four numbers about Batch mode: what is on its way now, what arrived and how
 * long Gemini took over the last 7 days, and what failed. The average is to
 * the minute and counts only pictures with a finish time (kept since 0094).
 */
function BatchFigures({ counts }: { counts: PictureCounts }) {
  const t = useT();
  const number = (n: number) => n.toLocaleString(dateLocale());
  const average = counts.averageSeconds === null
    ? '—'
    : formatDuration(counts.averageSeconds < 60 ? counts.averageSeconds : Math.round(counts.averageSeconds / 60) * 60);
  const figures: [string, string][] = [
    [t('Ordered'), number(counts.waiting)],
    [t('Arrived, last 7 days'), number(counts.arrived)],
    [t('Failed'), number(counts.failed)],
    [t('Gemini\'s average time, last 7 days'), average],
  ];
  return (
    <div role="group" aria-labelledby="sketches-batch-title" className="space-y-2">
      <p id="sketches-batch-title" className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">{t('Batch mode')}</p>
      <dl className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {figures.map(([label, value]) => (
          <div key={label} className="flex flex-col-reverse justify-end gap-0.5 rounded-xl bg-sk-surface-low dark:bg-muted px-3 py-2">
            <dt className="text-xs text-zinc-500 dark:text-zinc-400">{label}</dt>
            <dd className="text-lg font-semibold tabular-nums text-zinc-900 dark:text-zinc-50">{value}</dd>
          </div>
        ))}
      </dl>
      {counts.arrived > counts.timed && counts.timed > 0 && (
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          {t('The average counts {timed} of {arrived} pictures: older ones have no finish time.', { timed: counts.timed, arrived: counts.arrived })}
        </p>
      )}
    </div>
  );
}

export function SketchBackfill() {
  const t = useT();
  const b = usePictureBackfill();
  const busy = b.running || b.collecting || b.shrinking;
  const cents = (value: number) => value.toLocaleString(dateLocale(), { maximumFractionDigits: 1 });
  const work = b.counts ? b.counts.candidates + b.counts.missing : 0;

  return (
    <section aria-labelledby="sketches-title" className="rounded-2xl border border-zinc-100 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-5 py-4 space-y-3">
      <h3 id="sketches-title" className="text-sm font-bold text-zinc-800 dark:text-zinc-100 flex items-center gap-2">
        <Palette className="w-4 h-4 text-sk-primary dark:text-primary" aria-hidden="true" />
        {t('Pictures of dishes')}
      </h3>
      <p className="text-sm text-zinc-500 dark:text-zinc-400 max-w-2xl">
        {t('A recipe without a photo of the dish, or whose owner chose its painting over the photo, shows a painting of the dish. Each scene is painted in every style through Gemini\'s Batch mode: half the price, finished within a day. Image models have no free allowance: the Gemini key needs billing. Off until a model is chosen.')}
      </p>

      <label className="flex flex-wrap items-center gap-3 text-sm text-zinc-700 dark:text-zinc-200">
        <span>{t('Image model')}</span>
        <select
          value={b.model ?? ''}
          disabled={b.savingModel || busy}
          onChange={(e) => b.chooseModel(e.target.value || null)}
          className="rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-1.5"
        >
          <option value="">{t('Off')}</option>
          {SKETCH_MODELS.map((m) => (
            <option key={m.id} value={m.id}>
              {t('{model}, about {cents} ct a picture', { model: m.label, cents: cents(m.centsPerPicture) })}
            </option>
          ))}
        </select>
        {b.savingModel && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
      </label>

      <div className="space-y-1.5">
        <p id="sketches-default-style" className="text-sm text-zinc-700 dark:text-zinc-200">{t('Default style for everyone who has not chosen')}</p>
        <div role="group" aria-labelledby="sketches-default-style" className="flex flex-wrap items-center gap-2">
          {DEFAULT_STYLES.map((id) => (
            <button
              key={id}
              type="button"
              aria-pressed={b.style === id}
              disabled={b.style === null || b.savingStyle || busy}
              onClick={() => { if (b.style !== id) void b.chooseStyle(id); }}
              className={`${chipClass(b.style === id)} disabled:opacity-60`}
            >
              {styleLabel(id)}
            </button>
          ))}
          {b.savingStyle && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
        </div>
        <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-2xl">
          {t('Everyone can choose their own style in Settings. Every style is painted with each scene, so changing this paints nothing.')}
        </p>
      </div>

      <p role="status" className="text-sm text-zinc-600 dark:text-zinc-300">
        {b.counts && [
          tn(b.counts.candidates, '{n} recipe without a scene', '{n} recipes without a scene'),
          ...(b.counts.missing > 0 ? [tn(b.counts.missing, '{n} scene lacking a style', '{n} scenes lacking a style')] : []),
        ].join(' · ')}
      </p>

      {b.counts && <BatchFigures counts={b.counts} />}

      <div className="flex flex-wrap items-center gap-3">
        {b.running ? (
          <Button variant="outline" onClick={b.stop} className="gap-1.5">
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            {t('Stop')}
          </Button>
        ) : (
          <Button variant="outline" onClick={b.run} disabled={!b.model || b.collecting || work === 0}>
            {t('Paint scenes in every style (batch)')}
          </Button>
        )}
        <Button variant="outline" onClick={b.collect} disabled={busy} className="gap-1.5">
          {b.collecting && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
          {t('Collect finished pictures')}
        </Button>
        <Button variant="outline" onClick={b.shrink} disabled={busy} className="gap-1.5">
          {b.shrinking && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
          {b.shrinking ? t('Shrinking… {n} checked', { n: b.shrinkChecked }) : t('Shrink stored pictures')}
        </Button>
      </div>
      {b.shrinkResult && (
        <div role="status" className="text-sm text-zinc-600 dark:text-zinc-300 space-y-0.5">
          <p>
            {tn(b.shrinkResult.shrunk, '{n} picture shrunk, {size} saved.', '{n} pictures shrunk, {size} saved.', { size: formatBytes(b.shrinkResult.savedBytes) })}
          </p>
          {b.shrinkResult.failed > 0 && (
            <p className="text-red-700 dark:text-red-400">
              {tn(b.shrinkResult.failed, '{n} file could not be shrunk and was left as it was.', '{n} files could not be shrunk and were left as they were.')}
            </p>
          )}
        </div>
      )}
      {(b.queuedNow > 0 || b.collected) && (
        <div className="text-sm text-zinc-600 dark:text-zinc-300 space-y-0.5">
          {b.queuedNow > 0 && <p>{t('{n} queued in this run.', { n: b.queuedNow })}</p>}
          {b.collected && (
            <p>{t('{done} collected, {failed} failed, {waiting} still waiting.', { ...b.collected })}</p>
          )}
        </div>
      )}

      {b.failures.length > 0 && (
        <div role="alert" className="text-sm text-red-700 dark:text-red-400 space-y-1">
          {b.refused && (
            <p>{t('Batch mode refused every batch, so the run stopped: {error}', { error: translateMessage(b.refused) })}</p>
          )}
          <p>
            {tn(
              b.failures.length,
              '{n} could not be queued; the recipe keeps the picture it shows.',
              '{n} could not be queued; the recipes keep the pictures they show.',
            )}
          </p>
          <p className="text-xs break-words">{b.failures[0].title}: {translateMessage(b.failures[0].error ?? 'Request failed.')}</p>
        </div>
      )}
      {b.error && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{b.error}</p>}
    </section>
  );
}
