import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, Sparkles } from 'lucide-react';
import { useT } from '@/i18n';
import { Sheet } from '@/components/Sheet';
import { ScenesBlock, UndoRow } from '@/components/pictures/ScenesBlock';
import { StyleStrip, type StripTile } from '@/components/pictures/StyleStrip';
import { ThisPictureBlock } from '@/components/pictures/ThisPictureBlock';
import { VariantRow } from '@/components/pictures/VariantRow';
import { OFFERED_STYLES, previewOfScene, styleAndVariant, styleLabel, styleTiles, stylesOfScene, variantTiles } from '@/lib/pictureStyles';
import { coverChoice, type CoverContext } from '@/lib/coverChoice';
import type { PictureViewState } from '@/hooks/usePictureView';
import { usePendingDelete } from '@/hooks/usePendingDelete';
import type { SceneWithPictures } from '@/types';
import { isPictureStyle } from '../../../shared/sketchPrompt';
import { PICTURE_DAILY_LIMIT } from '../../../shared/usage';

/**
 * A recipe's paintings ("Paintings", migration 0093): the scene the person
 * sees, large, in the style picked; the line saying where its style comes
 * from; the styles as one row that scrolls sideways; the variants of Pop Art
 * and Modern and Creative's ideas; and what can be done with the picture
 * shown; then the scenes. Tapping a style or a variant only previews it:
 * nothing is written until **Use as cover**, which is the person's own row
 * and never an AI call. Painting (Paint now, Paint as, New idea, New scene)
 * is, once per tap; while a new scene is painted, the large picture says so.
 * Tapping another scene shows it at once, a guess (`previewOfScene`) the
 * server's view replaces once the choice is saved. Nested in the recipe's
 * dialog, like the other sheets over a recipe.
 *
 * Deleting (a scene, a picture) waits five seconds for its Undo
 * (`usePendingDelete`); any other action, and closing the sheet, sends it
 * first. Every failure, a used-up allowance, a style the scene already has or
 * a delete refused included, is the server's message, said in the sheet,
 * never as a notification behind it; a refused delete brings the item back.
 */
type Removal = { id: string; kind: 'scene' | 'picture'; sceneId: string };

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
  const { view, waiting, busy, error, refresh, deletePicture } = pictures;
  // What is previewed, for the scene it was picked in: another scene shown
  // starts again from what the recipe shows. pictureId null: the picture of
  // that style this person sees.
  const [preview, setPreview] = useState<{ sceneId: string; style: string; pictureId: string | null } | null>(null);
  // Where the last action was tapped, so its failure is said beside it.
  const [failedAt, setFailedAt] = useState<'picture' | 'scenes'>('picture');

  // Deletes sent and not refused: hidden until the server's answer is read.
  const [gone, setGone] = useState<ReadonlySet<string>>(() => new Set());
  const deleteFailed = useRef(false);
  const commitRemoval = useCallback(async (item: Removal) => {
    setGone((g) => new Set(g).add(item.id));
    setFailedAt(item.kind === 'scene' ? 'scenes' : 'picture');
    const ok = await deletePicture(item.sceneId, item.kind === 'picture' ? item.id : undefined);
    if (ok) return;
    // Refused: it comes back, and the sheet says why (the hook's error).
    deleteFailed.current = true;
    setGone((g) => { const next = new Set(g); next.delete(item.id); return next; });
  }, [deletePicture]);
  const removal = usePendingDelete<Removal>(commitRemoval);
  const pendingId = removal.pending?.id ?? null;

  // The scenes as shown: without what was deleted or is being sent (from the
  // moment it is taken, even while it waits behind another delete), and
  // without a picture whose delete waits for its Undo.
  const hidden = useMemo(() => new Set([...gone, ...removal.queued.map((item) => item.id)]), [gone, removal.queued]);
  const scenes = useMemo(() => pictures.scenes
    .filter((s) => !hidden.has(s.id))
    .map((s) => ({ ...s, pictures: s.pictures.filter((p) => !hidden.has(p.id) && p.id !== pendingId) })),
  [pictures.scenes, hidden, pendingId]);
  const saved = scenes.find((s) => s.id === view?.scene_id) ?? null;
  // A scene tapped is shown at once, while its choice is saved.
  const [switching, setSwitching] = useState<string | null>(null);
  const scene = (switching ? scenes.find((s) => s.id === switching) : null) ?? saved;

  /**
   * Runs one action from the sheet: never two at once, and a delete waiting
   * for its Undo is sent first. If that delete is refused, the action is not
   * run, so the reason stays on screen.
   */
  const acting = useRef(false);
  const [actingNow, setActingNow] = useState(false);
  async function run(where: 'picture' | 'scenes', work: () => Promise<boolean>): Promise<boolean> {
    if (acting.current) return false;
    acting.current = true;
    setActingNow(true);
    try {
      deleteFailed.current = false;
      await removal.flush();
      if (deleteFailed.current) return false;
      setFailedAt(where);
      return await work();
    } finally {
      acting.current = false;
      setActingNow(false);
    }
  }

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

  // Closing sends a delete waiting for its Undo at once, as in the meal planner.
  function close() {
    setPreview(null);
    void removal.flush();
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
  const newScene = busy === 'new-scene';
  const working = busy !== null || switching !== null || actingNow;

  async function paint(paintStyle: string, variant?: string) {
    if (!scene || !isPictureStyle(paintStyle)) return;
    const sceneId = scene.id;
    if (await run('picture', () => pictures.repaint(sceneId, paintStyle, variant))) {
      // The new picture is the one this person now sees of that style.
      setPreview({ sceneId, style: paintStyle, pictureId: null });
    }
  }

  // The scene tapped is shown at once; the server's view replaces the guess,
  // or, if the choice fails, the scene before comes back.
  async function switchTo(target: SceneWithPictures) {
    if (acting.current) return;
    const guess = previewOfScene(target, view?.wanted_style ?? '');
    setSwitching(target.id);
    setPreview(guess ? { sceneId: target.id, style: guess.style, pictureId: guess.id } : null);
    await run('scenes', () => pictures.useScene(target.id));
    setSwitching(null);
    setPreview(null);
  }

  // Use as cover. Already what the view shows (the recipe shows a photo):
  // only painting over photo changes, never the recipe's style. Otherwise the
  // scene, the style when it is not the person's own, and the picture.
  // Under Random always the scene, the style and the picture, also for the
  // style drawn and the picture shown: a style not written down moves with
  // the next Shuffle again. An earlier picture's style is never written.
  // While a scene tapped is being saved, its guess stands for the picture the view will show.
  const isShown = !!large && large.id === (switching ? mine?.pictureId : view?.picture_id);
  const isCover = isShown && showsPainting;
  const canUse = !!large && !isCover && (isShown || isPictureStyle(large.style));
  const pinsStyle = !!large && !!view?.random_style && isPictureStyle(large.style);
  const setsStyle = !!large && (pinsStyle ? view?.recipe_style !== large.style : !isShown && large.style !== view?.own_style);
  async function setAsCover() {
    if (!scene || !large) return;
    const patch = coverChoice({ kind: 'painting' }, cover);
    const sceneId = scene.id;
    const { style: largeStyle, id: largeId } = large;
    await run('picture', () => isShown && !pinsStyle
      ? pictures.chooseCover(patch)
      : pictures.useAsCover({ sceneId, style: largeStyle, pictureId: largeId, patch }));
  }

  const alert = error && (
    <p role="alert" className="rounded-xl bg-destructive/10 px-3 py-2 text-sm font-sans text-destructive">{error}</p>
  );
  const variantRow = scene && isPictureStyle(style) ? variantTiles(scene, style) : [];
  const pendingPicture = removal.pending?.kind === 'picture';

  return (
    <Sheet open={open} onClose={close} nested title={t('Paintings')} description={title} className="sm:max-w-lg">
      <div className="space-y-5">
        {!scene && !newScene ? (
          // A scene someone else painted is listed under Scenes, to choose.
          scenes.length === 0 && (
            <p className="text-sm font-sans text-sk-on-surface-variant dark:text-muted-foreground">{t('Not painted yet')}</p>
          )
        ) : (
          <>
            <div className="space-y-2">
              {/* The picture of the style previewed, large; or what can be done about it. */}
              <figure data-large-picture className="space-y-1.5">
                <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-sk-surface-low dark:bg-muted">
                  {newScene ? (
                    // A new scene on its way takes the picture's place, in its shape.
                    <div
                      role="status"
                      className="flex h-full w-full flex-col items-center justify-center gap-2.5 rounded-2xl border-2 border-dashed border-sk-outline-variant dark:border-border px-5 text-center text-sm font-sans text-sk-on-surface-variant dark:text-muted-foreground"
                    >
                      <Loader2 className="w-6 h-6 animate-spin text-sk-primary dark:text-primary" aria-hidden="true" />
                      {t('Painting a new scene…')}
                    </div>
                  ) : large ? (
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
                <figcaption className="h-4 text-xs font-sans font-semibold text-sk-on-surface-variant dark:text-muted-foreground truncate">
                  {newScene ? '' : large ? styleAndVariant(large.style, large.variant) : styleLabel(style)}
                </figcaption>
              </figure>

              {/* Where the style comes from. Back to my style lives here, once. */}
              {view && scene && (
                <div data-style-source className="flex flex-wrap items-center gap-x-2 text-sm font-sans text-sk-on-surface dark:text-foreground">
                  {view.recipe_style ? (
                    <>
                      <span>{t('For this recipe only: {style}', { style: styleLabel(view.recipe_style) })}</span>
                      <span aria-hidden="true" className="text-sk-outline">·</span>
                      <button
                        type="button"
                        onClick={async () => {
                          if (await run('picture', () => pictures.backToMyStyle())) setPreview(null);
                        }}
                        disabled={working}
                        className="min-h-11 font-semibold text-sk-primary dark:text-primary disabled:opacity-50"
                      >
                        {t('Back to my style')}
                      </button>
                    </>
                  ) : (
                    <span className="py-1">
                      {view.random_style
                        ? t('Random from Settings: {style}', { style: styleLabel(view.own_style) })
                        : t('Your style from Settings: {style}', { style: styleLabel(view.own_style) })}
                    </span>
                  )}
                </div>
              )}
              {failedAt === 'picture' && scene && alert}
            </div>

            {scene && (
              <StyleStrip
                tiles={tiles}
                previewed={style}
                wanted={view?.wanted_style ?? null}
                disabled={painting || newScene || switching !== null}
                onPick={(s) => setPreview({ sceneId: scene.id, style: s, pictureId: null })}
              />
            )}

            {scene && isPictureStyle(style) && (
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

            {/* A picture whose delete waits for its Undo, in the place of what can be done with it. */}
            {pendingPicture && <UndoRow text={t('Picture deleted')} onUndo={removal.undo} />}

            {scene && large && (
              <ThisPictureBlock
                key={large.id}
                isCover={isCover}
                canUse={canUse}
                insteadOf={setsStyle ? styleLabel(large.style) : null}
                canDelete={canDelete && large.id !== shownOf(style)?.id}
                busy={working}
                onUse={() => void setAsCover()}
                onDelete={() => removal.schedule({ id: large.id, kind: 'picture', sceneId: scene.id })}
              />
            )}
          </>
        )}

        <ScenesBlock
          scenes={scenes}
          currentId={saved?.id ?? null}
          firstStyle={view?.wanted_style ?? null}
          viewerId={viewerId}
          names={names}
          drawingOn={drawingOn}
          canDelete={canDelete}
          painting={newScene}
          disabled={working}
          switchingId={switching}
          pendingId={removal.pending?.kind === 'scene' ? removal.pending.id : null}
          alert={(failedAt === 'scenes' || !scene) && alert}
          onNewScene={() => void run('scenes', () => pictures.newScene())}
          onUse={(target) => void switchTo(target)}
          onDelete={(sceneId) => removal.schedule({ id: sceneId, kind: 'scene', sceneId })}
          onUndo={removal.undo}
        />
      </div>
    </Sheet>
  );
}
