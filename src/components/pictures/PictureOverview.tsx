import { useEffect, useRef, useState } from 'react';
import { Check, Images, Loader2, RefreshCw, Sparkles } from 'lucide-react';
import { tn, useT } from '@/i18n';
import { Sheet } from '@/components/Sheet';
import { OtherScenes } from '@/components/pictures/OtherScenes';
import { StyleRow } from '@/components/pictures/StyleRow';
import { OFFERED_STYLES, sceneTitle, styleAndVariant, styleLabel, stylesOfScene, variantLabel, variantsOf } from '@/lib/pictureStyles';
import { chipClass } from '@/lib/tags';
import { cn } from '@/lib/utils';
import type { PictureViewState } from '@/hooks/usePictureView';
import { isPictureStyle, type PictureStyleId } from '../../../shared/sketchPrompt';

/**
 * A recipe "in every style" (migration 0093): the scene the person sees in
 * each of the seven styles, the one they see marked, and what they can do:
 * take another style for this recipe, go back to their own, show another
 * picture of a style, paint a new scene or one picture again, choose another
 * scene. Choosing is the person's own row and never an AI call; painting is.
 * Nested in the recipe's dialog, like the other sheets over a recipe.
 *
 * Nothing here says what painting costs: a used-up allowance is the server's
 * message, said in the sheet like every other failure, never as a
 * notification behind it.
 */
export function PictureOverview({ open, onClose, title, pictures, drawingOn, canDelete, hasPhoto, showsPainting, viewerId, names }: {
  open: boolean;
  onClose: () => void;
  /** The recipe's title as shown. */
  title: string;
  pictures: PictureViewState;
  /** Whether the admin has painting on: without it nothing new can be painted. */
  drawingOn: boolean;
  /** The recipe's owner: deleting takes a picture from everyone. */
  canDelete: boolean;
  /** The recipe has a photo, so painting and photo can be swapped. */
  hasPhoto: boolean;
  /** The recipe's picture is the painting now. */
  showsPainting: boolean;
  viewerId: string | null;
  names: Record<string, string>;
}) {
  const t = useT();
  const { view, scenes, waiting, busy, error, refresh } = pictures;
  const scene = scenes.find((s) => s.id === view?.scene_id) ?? null;
  // What is picked in the sheet, for the scene it was picked in: another
  // scene shown starts again from the style seen.
  const [picked, setPicked] = useState<{ sceneId: string; style: string; pictureId: string | null } | null>(null);

  // Finished batches are collected once per opening, never in a loop.
  const collected = useRef(false);
  useEffect(() => {
    if (!open) {
      collected.current = false;
      return;
    }
    if (collected.current) return;
    collected.current = true;
    void refresh();
  }, [open, refresh]);

  function close() {
    setPicked(null);
    onClose();
  }

  const mine = picked && scene && picked.sceneId === scene.id ? picked : null;
  const selected = mine?.style ?? view?.style ?? OFFERED_STYLES[0];
  const ofStyle = (style: string) => scene?.pictures.filter((p) => p.style === style) ?? [];
  const shownOf = (style: string) => view?.shown?.[style] ?? ofStyle(style)[0]?.id ?? null;
  const isWaiting = (style: string) => !!scene && waiting.some((j) => j.scene_id === scene.id && j.style === style);

  const selectedPictures = ofStyle(selected);
  const shownId = shownOf(selected);
  const largeId = mine?.pictureId ?? shownId;
  const large = selectedPictures.find((p) => p.id === largeId) ?? null;

  const extra = scene ? stylesOfScene(scene).filter((s) => !(OFFERED_STYLES as readonly string[]).includes(s)) : [];
  const gridStyles = [...OFFERED_STYLES, ...extra];
  const working = busy !== null;
  const differs = !!view?.recipe_style && view.recipe_style !== view.own_style;
  // Only a style that is offered: an earlier marker picture can be looked at,
  // but as a recipe's style the next scene would be painted in another one.
  const canUse = !!view && isPictureStyle(selected) && selectedPictures.length > 0 && selected !== view.style
    && selected !== view.wanted_style && !(view.recipe_style && selected === view.own_style);
  const paintable = (OFFERED_STYLES as readonly string[]).includes(selected);
  const variants = variantsOf(selected);
  const painted = selectedPictures.length > 0;

  function pick(style: string) {
    if (!scene) return;
    setPicked({ sceneId: scene.id, style, pictureId: null });
  }

  return (
    <Sheet open={open} onClose={close} nested title={t('{title} in every style', { title })} className="sm:max-w-lg">
      <div className="space-y-5">
        {!scene ? (
          // A scene someone else painted is listed under Other scenes, to choose.
          scenes.length === 0 && (
            <p className="text-sm font-sans text-sk-on-surface-variant dark:text-muted-foreground">
              {busy === 'new-scene' ? t('Creating the picture…') : t('Not painted yet')}
            </p>
          )
        ) : (
          <>
            {/* The picture of the style picked, large. */}
            <figure className="space-y-1.5">
              <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-sk-surface-low dark:bg-muted">
                {large ? (
                  <img src={large.url} alt={styleAndVariant(large.style, large.variant)} className="w-full h-full object-cover" />
                ) : (
                  <div className="w-full h-full flex items-center justify-center px-4 text-center text-sm font-sans text-sk-on-surface-variant dark:text-muted-foreground">
                    {isWaiting(selected) ? t('Being painted…') : t('Not painted yet')}
                  </div>
                )}
              </div>
              <figcaption className="flex items-center justify-between gap-2 text-xs font-sans font-semibold text-sk-on-surface-variant dark:text-muted-foreground">
                <span className="min-w-0 truncate">{large ? styleAndVariant(large.style, large.variant) : styleLabel(selected)}</span>
              </figcaption>
            </figure>

            <p className="font-serif text-base leading-snug text-sk-on-surface dark:text-foreground">
              {t('Scene: {title}', { title: sceneTitle(scene) })}
            </p>

            {selectedPictures.length > 1 && (
              <StyleRow
                key={`${scene.id}:${selected}`}
                style={selected}
                pictures={selectedPictures}
                shownId={shownId}
                pickedId={mine?.pictureId ?? null}
                busy={working}
                canDelete={canDelete}
                onPick={(id) => setPicked({ sceneId: scene.id, style: selected, pictureId: id })}
                onShow={() => { if (largeId) void pictures.showPicture(scene.id, selected, largeId); }}
                onDelete={async (id) => {
                  const ok = await pictures.deletePicture(scene.id, id);
                  if (ok) setPicked({ sceneId: scene.id, style: selected, pictureId: null });
                  return ok;
                }}
              />
            )}

            {/* The seven styles. Marked: the style this person wants here
                (this recipe's, else their own), even while it is still
                being painted and another picture fills the gap. */}
            <div role="group" aria-label={t('Styles')} className="grid grid-cols-3 gap-2">
              {gridStyles.map((style) => {
                const own = ofStyle(style);
                const thumb = own.find((p) => p.id === shownOf(style)) ?? own[0];
                const wanted = style === view?.wanted_style;
                return (
                  <button
                    key={style}
                    type="button"
                    onClick={() => pick(style)}
                    aria-pressed={style === selected}
                    aria-current={wanted ? 'true' : undefined}
                    className={cn(
                      'min-w-0 rounded-xl p-1 text-left ring-2 ring-inset transition-colors',
                      style === selected ? 'ring-sk-primary dark:ring-primary bg-sk-primary-fixed/40 dark:bg-primary/15' : 'ring-transparent hover:bg-sk-surface-low dark:hover:bg-muted',
                    )}
                  >
                    <span className="relative block aspect-[4/3] overflow-hidden rounded-lg bg-sk-surface-low dark:bg-muted">
                      {thumb ? (
                        <img src={thumb.url} alt="" loading="lazy" decoding="async" className="w-full h-full object-cover" />
                      ) : (
                        <span className="flex h-full w-full items-center justify-center text-sk-outline" aria-hidden="true">
                          {isWaiting(style) ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                        </span>
                      )}
                      {wanted && (
                        <span className="absolute top-1 left-1 inline-flex h-5 w-5 items-center justify-center rounded-full bg-sk-primary text-white dark:bg-primary dark:text-primary-foreground">
                          <Check className="w-3 h-3" aria-hidden="true" />
                        </span>
                      )}
                      {own.length > 1 && (
                        <span className="absolute bottom-1 right-1 inline-flex items-center gap-0.5 rounded-full bg-black/65 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-white">
                          <Images className="w-2.5 h-2.5" aria-hidden="true" />
                          <span aria-hidden="true">{own.length}</span>
                          <span className="sr-only">{tn(own.length, '{n} picture', '{n} pictures')}</span>
                        </span>
                      )}
                    </span>
                    <span className="mt-1 block text-[11px] font-sans font-semibold leading-tight text-sk-on-surface dark:text-foreground hyphens-auto [overflow-wrap:anywhere]">
                      {styleLabel(style)}
                    </span>
                    {!thumb && (
                      <span className="block text-[10px] font-sans leading-tight text-sk-on-surface-variant dark:text-muted-foreground">
                        {isWaiting(style) ? t('Being painted…') : t('Not painted yet')}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </>
        )}

        {error && (
          <p role="alert" className="rounded-xl bg-destructive/10 px-3 py-2 text-sm font-sans text-destructive">{error}</p>
        )}

        {/* What the person can do. */}
        <div className="space-y-3">
          {differs && view && (
            <p className="text-xs font-sans text-sk-on-surface-variant dark:text-muted-foreground">
              {t('Differs from your style ({style})', { style: styleLabel(view.own_style) })}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {canUse && (
              <button
                type="button"
                onClick={() => void pictures.useStyleHere(selected)}
                disabled={working}
                className="rounded-full bg-sk-primary px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 dark:bg-primary dark:text-primary-foreground"
              >
                {t('Use for this recipe')}
              </button>
            )}
            {view?.recipe_style && (
              <button
                type="button"
                onClick={() => void pictures.backToMyStyle()}
                disabled={working}
                className={chipClass(false)}
              >
                {t('Back to my style')}
              </button>
            )}
            {drawingOn && (
              <button
                type="button"
                onClick={() => void pictures.newScene()}
                disabled={working}
                className={cn(chipClass(false), 'disabled:opacity-60')}
              >
                {busy === 'new-scene' ? <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" /> : <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />}
                {busy === 'new-scene' ? t('Creating the picture…') : t('New scene')}
              </button>
            )}
          </div>

          {/* One picture again, in the style picked: a small action. Pop Art
              and Modern are painted again as a variant chosen on purpose. */}
          {drawingOn && scene && paintable && !isWaiting(selected) && (
            variants.length > 0 ? (
              <div role="group" aria-label={painted ? t('Repaint as:') : t('Paint as:')} className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-sans text-sk-on-surface-variant dark:text-muted-foreground" aria-hidden="true">
                  {painted ? t('Repaint as:') : t('Paint as:')}
                </span>
                {variants.map((variant) => (
                  <button
                    key={variant}
                    type="button"
                    onClick={() => void pictures.repaint(scene.id, selected as PictureStyleId, variant)}
                    disabled={working}
                    className={cn(chipClass(false), 'h-7 px-2.5 text-xs disabled:opacity-60')}
                  >
                    {variantLabel(variant)}
                  </button>
                ))}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => void pictures.repaint(scene.id, selected as PictureStyleId)}
                disabled={working}
                className="inline-flex items-center gap-1.5 text-xs font-sans font-semibold text-sk-primary dark:text-primary disabled:opacity-50"
              >
                {busy === 'repaint' ? <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" /> : <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />}
                {painted ? t('Repaint only this picture') : t('Paint in this style')}
              </button>
            )
          )}

          {hasPhoto && view?.url && (
            <button
              type="button"
              onClick={() => void pictures.setPaintingOverPhoto(!showsPainting)}
              disabled={working}
              className={chipClass(false)}
            >
              {showsPainting ? t('Show the photo') : t('Show the painting instead of the photo')}
            </button>
          )}
        </div>

        <OtherScenes
          scenes={scenes}
          currentId={scene?.id ?? null}
          firstStyle={view?.wanted_style ?? null}
          viewerId={viewerId}
          names={names}
          busy={working}
          canDelete={canDelete}
          onUse={(id) => void pictures.useScene(id)}
          onDelete={(id) => pictures.deletePicture(id)}
        />
      </div>
    </Sheet>
  );
}
