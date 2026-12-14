import { useEffect, useRef, useState } from 'react';
import { Loader2, Sparkles } from 'lucide-react';
import { useT } from '@/i18n';
import { Sheet } from '@/components/Sheet';
import { OtherScenes } from '@/components/pictures/OtherScenes';
import { StyleStrip, type StripTile } from '@/components/pictures/StyleStrip';
import { ThisPictureBlock } from '@/components/pictures/ThisPictureBlock';
import { VariantRow } from '@/components/pictures/VariantRow';
import { OFFERED_STYLES, sceneTitle, styleAndVariant, styleLabel, styleTiles, stylesOfScene, variantTiles } from '@/lib/pictureStyles';
import { coverChoice, type CoverContext } from '@/lib/coverChoice';
import type { PictureViewState } from '@/hooks/usePictureView';
import { isPictureStyle } from '../../../shared/sketchPrompt';
import { PICTURE_DAILY_LIMIT } from '../../../shared/usage';

/**
 * A recipe's paintings ("Paintings", migration 0093): the scene the person
 * sees, large, in the style picked; the line saying where its style comes
 * from; the styles as one row that scrolls sideways; the variants of Pop Art
 * and Modern and Creative's ideas; and what can be done with the picture
 * shown. Tapping a style or a variant only previews it: nothing is written
 * until **Use as cover**, which is the person's own row and never an AI call.
 * Painting (Paint now, Paint as, New idea, New scene) is, once per tap.
 * Nested in the recipe's dialog, like the other sheets over a recipe.
 *
 * Every failure, a used-up allowance or a style the scene already has
 * included, is the server's message, said in the sheet, never as a
 * notification behind it.
 */
export function PictureOverview({ open, onClose, title, pictures, drawingOn, canDelete, showsPainting, cover, viewerId, names }: {
  open: boolean;
  onClose: () => void;
  /** The recipe's title as shown. */
  title: string;
  pictures: PictureViewState;
  /** Whether the admin has painting on: without it nothing new can be painted. */
  drawingOn: boolean;
  /** The recipe's owner: deleting takes a picture from everyone. */
  canDelete: boolean;
  /** The recipe's picture is the painting now. */
  showsPainting: boolean;
  /** Who chooses and what the owner shows, for what Use as cover writes. */
  cover: CoverContext;
  viewerId: string | null;
  names: Record<string, string>;
}) {
  const t = useT();
  const { view, scenes, waiting, busy, error, refresh } = pictures;
  const scene = scenes.find((s) => s.id === view?.scene_id) ?? null;
  // What is previewed, for the scene it was picked in: another scene shown
  // starts again from what the recipe shows. pictureId null: the picture of
  // that style this person sees.
  const [preview, setPreview] = useState<{ sceneId: string; style: string; pictureId: string | null } | null>(null);
  // Where the last action was tapped, so its failure is said beside it.
  const [failedAt, setFailedAt] = useState<'picture' | 'scenes'>('picture');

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
    setPreview(null);
    onClose();
  }

  const mine = preview && scene && preview.sceneId === scene.id ? preview : null;
  const style = mine?.style ?? view?.style ?? OFFERED_STYLES[0];
  const ofStyle = (s: string) => scene?.pictures.filter((p) => p.style === s) ?? [];
  const shownOf = (s: string) => ofStyle(s).find((p) => p.id === view?.shown?.[s]) ?? ofStyle(s)[0] ?? null;
  const pictureId = mine ? mine.pictureId : view?.picture_id ?? null;
  const large = ofStyle(style).find((p) => p.id === pictureId) ?? shownOf(style);

  const waitingHere = scene ? waiting.filter((j) => j.scene_id === scene.id).map((j) => j.style) : [];
  const tiles: StripTile[] = scene ? [
    ...styleTiles(scene, view?.shown, waitingHere),
    // An earlier marker drawing can be looked at, after the seven.
    ...stylesOfScene(scene).filter((s) => !isPictureStyle(s)).map((s) => ({ style: s, picture: shownOf(s), state: 'painted' as const })),
  ] : [];
  const legacy = scene?.kind === 'legacy';
  const canPaint = drawingOn && !!scene && !legacy;
  const painting = busy === 'repaint';
  const working = busy !== null;

  async function paint(paintStyle: string, variant?: string) {
    if (!scene || !isPictureStyle(paintStyle)) return;
    setFailedAt('picture');
    const sceneId = scene.id;
    if (await pictures.repaint(sceneId, paintStyle, variant)) {
      // The new picture is the one this person now sees of that style.
      setPreview({ sceneId, style: paintStyle, pictureId: null });
    }
  }

  // Use as cover. Already what the view shows (the recipe shows a photo):
  // only painting over photo changes, never the recipe's style. Otherwise the
  // scene, the style when it is not the person's own, and the picture.
  const isShown = !!large && large.id === view?.picture_id;
  const isCover = isShown && showsPainting;
  const canUse = !!large && !isCover && (isShown || isPictureStyle(large.style));
  const setsStyle = !!large && !isShown && large.style !== view?.own_style;
  async function setAsCover() {
    if (!scene || !large) return;
    setFailedAt('picture');
    const patch = coverChoice({ kind: 'painting' }, cover);
    if (isShown) await pictures.chooseCover(patch);
    else await pictures.useAsCover({ sceneId: scene.id, style: large.style, pictureId: large.id, patch });
  }

  const alert = error && (
    <p role="alert" className="rounded-xl bg-destructive/10 px-3 py-2 text-sm font-sans text-destructive">{error}</p>
  );
  const variantRow = scene && isPictureStyle(style) ? variantTiles(scene, style) : [];

  return (
    <Sheet open={open} onClose={close} nested title={t('Paintings')} description={title} className="sm:max-w-lg">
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
            <div className="space-y-2">
              {/* The picture of the style previewed, large; or what can be done about it. */}
              <figure data-large-picture className="space-y-1.5">
                <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-sk-surface-low dark:bg-muted">
                  {large ? (
                    <img src={large.url} alt={styleAndVariant(large.style, large.variant)} className="w-full h-full object-cover" />
                  ) : (
                    <div className="flex h-full w-full flex-col items-center justify-center gap-2.5 px-5 text-center font-sans">
                      {legacy ? (
                        <p className="text-sm text-sk-on-surface-variant dark:text-muted-foreground">
                          {t('An earlier picture exists in one style only. New scene paints every style.')}
                        </p>
                      ) : (
                        <>
                          {(waitingHere.includes(style) || !canPaint || !isPictureStyle(style)) && (
                            <p className="text-sm text-sk-on-surface-variant dark:text-muted-foreground">
                              {waitingHere.includes(style)
                                ? t('This picture is painted together with others and arrives by tomorrow.')
                                : t('Not painted yet')}
                            </p>
                          )}
                          {canPaint && isPictureStyle(style) && (
                            <>
                              <button
                                type="button"
                                onClick={() => void paint(style)}
                                disabled={working}
                                className="inline-flex min-h-11 w-full max-w-xs items-center justify-center gap-2 rounded-full bg-sk-primary px-5 text-sm font-semibold text-white disabled:opacity-50 dark:bg-primary dark:text-primary-foreground"
                              >
                                <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" /> {t('Paint now')}
                              </button>
                              <p className="text-xs text-sk-on-surface-variant dark:text-muted-foreground">
                                {t('Counts as one of your {n} pictures a day.', { n: PICTURE_DAILY_LIMIT })}
                              </p>
                            </>
                          )}
                        </>
                      )}
                    </div>
                  )}
                  {painting && (
                    <div role="status" className="absolute inset-0 flex items-center justify-center bg-black/40 text-white">
                      <Loader2 className="w-8 h-8 animate-spin" aria-hidden="true" />
                      <span className="sr-only">{t('Creating the picture…')}</span>
                    </div>
                  )}
                </div>
                <figcaption className="text-xs font-sans font-semibold text-sk-on-surface-variant dark:text-muted-foreground truncate">
                  {large ? styleAndVariant(large.style, large.variant) : styleLabel(style)}
                </figcaption>
              </figure>

              {/* Where the style comes from. Back to my style lives here, once. */}
              {view && (
                <div data-style-source className="flex flex-wrap items-center gap-x-2 text-sm font-sans text-sk-on-surface dark:text-foreground">
                  {view.recipe_style ? (
                    <>
                      <span>{t('For this recipe only: {style}', { style: styleLabel(view.recipe_style) })}</span>
                      <span aria-hidden="true" className="text-sk-outline">·</span>
                      <button
                        type="button"
                        onClick={async () => {
                          setFailedAt('picture');
                          if (await pictures.backToMyStyle()) setPreview(null);
                        }}
                        disabled={working}
                        className="min-h-11 font-semibold text-sk-primary dark:text-primary disabled:opacity-50"
                      >
                        {t('Back to my style')}
                      </button>
                    </>
                  ) : (
                    <span className="py-1">{t('Your style from Settings: {style}', { style: styleLabel(view.own_style) })}</span>
                  )}
                </div>
              )}
              {failedAt === 'picture' && alert}
            </div>

            <StyleStrip
              tiles={tiles}
              previewed={style}
              wanted={view?.wanted_style ?? null}
              disabled={painting || busy === 'new-scene'}
              onPick={(s) => setPreview({ sceneId: scene.id, style: s, pictureId: null })}
            />

            {isPictureStyle(style) && (
              <VariantRow
                key={`${scene.id}:${style}`}
                style={style}
                tiles={variantRow}
                previewedId={large?.id ?? null}
                shownId={shownOf(style)?.id ?? null}
                canPaint={canPaint}
                disabled={working}
                onPick={(id) => setPreview({ sceneId: scene.id, style, pictureId: id })}
                onPaint={(variant) => void paint(style, variant)}
              />
            )}

            {large && (
              <ThisPictureBlock
                key={large.id}
                isCover={isCover}
                canUse={canUse}
                insteadOf={setsStyle ? styleLabel(large.style) : null}
                canDelete={canDelete && large.id !== shownOf(style)?.id}
                busy={working}
                onUse={() => void setAsCover()}
                onDelete={async () => {
                  setFailedAt('picture');
                  const ok = await pictures.deletePicture(scene.id, large.id);
                  if (ok) setPreview({ sceneId: scene.id, style, pictureId: null });
                  return ok;
                }}
              />
            )}
          </>
        )}

        {/* The scene seen, a new one, and the others. */}
        <div className="space-y-3">
          {scene && (
            <p data-current-scene className="font-serif text-base leading-snug text-sk-on-surface dark:text-foreground">
              {sceneTitle(scene)}
            </p>
          )}
          {drawingOn && (
            <button
              type="button"
              onClick={() => { setFailedAt('scenes'); void pictures.newScene(); }}
              disabled={working}
              className="inline-flex min-h-11 w-full sm:w-auto items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold font-sans text-sk-primary dark:text-primary ring-1 ring-inset ring-sk-outline-variant/70 dark:ring-white/10 hover:bg-sk-surface-low dark:hover:bg-muted disabled:opacity-60"
            >
              {busy === 'new-scene' ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Sparkles className="w-4 h-4" aria-hidden="true" />}
              {busy === 'new-scene' ? t('Creating the picture…') : t('New scene')}
            </button>
          )}
          {(failedAt === 'scenes' || !scene) && alert}
        </div>

        <OtherScenes
          scenes={scenes}
          currentId={scene?.id ?? null}
          firstStyle={view?.wanted_style ?? null}
          viewerId={viewerId}
          names={names}
          busy={working}
          canDelete={canDelete}
          onUse={(id) => { setFailedAt('scenes'); void pictures.useScene(id); }}
          onDelete={(id) => { setFailedAt('scenes'); return pictures.deletePicture(id); }}
        />
      </div>
    </Sheet>
  );
}
