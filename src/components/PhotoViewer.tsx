import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Star, Trash2, X, ChevronLeft, ChevronRight, ExternalLink } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { SOURCE_LABEL } from '@/lib/photoSources';
import { drawingInPlaceOf } from '@/lib/pictureAfterDelete';
import type { RecipeImage } from '@/types';
import { useT } from '@/i18n';

/** How far a finger must travel sideways before letting go turns the photo. */
const PHOTO_SWIPE_DISTANCE = 60;

interface Props {
  images: RecipeImage[];
  /** The photo shown, or null when the viewer is closed. */
  index: number | null;
  coverUrl: string | null;
  /** The picture the app made that the recipe shows (recipes.sketch_url). */
  sketchUrl?: string | null;
  busy?: boolean;
  /** A connected account's recipe: look, never change. */
  readOnly?: boolean;
  onIndexChange: (index: number) => void;
  onClose: () => void;
  onDelete: (image: RecipeImage) => void;
  onSetCover: (image: RecipeImage) => void;
}

/**
 * A recipe's photo, full screen, and the one place its photo is acted on.
 *
 * The cover and delete actions used to be two 20 px icons on each thumbnail,
 * shown on mouse hover: on a phone they appeared only after a first tap and
 * were hard to hit. Here they are a bar of labelled buttons a thumb reaches,
 * under the photo they act on, and deleting asks in the same bar.
 *
 * A dialog of its own, nested inside the recipe (it is rendered from the
 * gallery, which is inside the recipe's dialog): Escape closes the photo, not
 * the recipe, and as a portal it is not positioned by the recipe sheet's own
 * `translate`, which a fixed element inside the sheet would be.
 */
export function PhotoViewer({ images, index, coverUrl, sketchUrl = null, busy, readOnly, onIndexChange, onClose, onDelete, onSetCover }: Props) {
  const t = useT();
  const open = index !== null && images.length > 0;
  const current = open ? Math.min(index, images.length - 1) : 0;
  const photo = open ? images[current] : null;

  // What was on screen stays there while the viewer fades out.
  const [kept, setKept] = useState<RecipeImage | null>(photo);
  if (photo && photo !== kept) setKept(photo);
  const shown = photo ?? kept;

  // The photo whose deletion is being asked about. Turning to another photo,
  // or closing, drops the question: it was about that one.
  const [confirmFor, setConfirmFor] = useState<string | null>(null);
  const confirming = confirmFor !== null && confirmFor === photo?.id;

  const step = (delta: number) => {
    if (!open || images.length < 2) return;
    onIndexChange((current + delta + images.length) % images.length);
  };

  // Arrow keys turn the photo. On the document, because focus may sit on
  // the dialog itself, whose own key handler keeps focus inside it.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') step(1);
      if (e.key === 'ArrowLeft') step(-1);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  // ── Swiping ──────────────────────────────────────────────────────────────
  // Touch and pen only; the photo follows the finger and, past
  // PHOTO_SWIPE_DISTANCE, letting go shows the next or previous one. A
  // gesture that starts more up-and-down than sideways is left alone.
  const drag = useRef<{ id: number; x: number; y: number; moving: boolean } | null>(null);
  const swallowClick = useRef(false);
  const [dragX, setDragX] = useState(0);

  function onPointerDown(e: ReactPointerEvent) {
    if (e.pointerType === 'mouse' || images.length < 2) return;
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, moving: false };
  }
  function onPointerMove(e: ReactPointerEvent) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.moving) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      if (Math.abs(dy) > Math.abs(dx)) { drag.current = null; return; }
      d.moving = true;
    }
    setDragX(dx);
  }
  function onPointerUp(e: ReactPointerEvent) {
    const d = drag.current;
    drag.current = null;
    if (!d || d.id !== e.pointerId || !d.moving) return;
    const dx = e.clientX - d.x;
    swallowClick.current = true;
    setDragX(0);
    if (Math.abs(dx) >= PHOTO_SWIPE_DISTANCE) step(dx < 0 ? 1 : -1);
  }
  function onPointerCancel() {
    drag.current = null;
    setDragX(0);
  }

  const isCover = !!shown && !!coverUrl && shown.url === coverUrl;
  // Deleting the cover that is the recipe's newest made picture puts the
  // one before it back (afterDeletingPicture), so there is nothing to pick.
  const coverComesBack = isCover && !!shown && shown.url === sketchUrl && drawingInPlaceOf(images, shown) !== null;

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent
        showCloseButton={false}
        data-photo-viewer
        className="inset-0 translate-x-0 translate-y-0 max-w-none sm:max-w-none w-screen h-dvh max-h-dvh rounded-none border-0 ring-0 p-0 gap-0 bg-black text-white overflow-hidden"
      >
        <DialogTitle className="sr-only">
          {t('Photo {n} of {total}', { n: current + 1, total: images.length })}
        </DialogTitle>
        {shown && (
          <div className="flex flex-col h-full pt-[var(--safe-top)] pb-[var(--safe-bottom)] pl-[var(--safe-left)] pr-[var(--safe-right)]">
            <div className="shrink-0 flex items-center justify-between gap-3 px-3 h-14">
              <span className="pl-2 text-sm font-semibold tabular-nums text-white/80" aria-hidden="true">
                {images.length > 1 ? `${current + 1} / ${images.length}` : ''}
              </span>
              <button
                type="button"
                onClick={onClose}
                aria-label={t('Close photo')}
                className="inline-flex items-center justify-center w-11 h-11 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            {/* The photo. A click beside it closes, as a click beside any dialog does. */}
            <div
              className="relative flex-1 min-h-0 touch-pan-y touch-pinch-zoom select-none"
              data-photo-stage
              onClick={() => {
                if (swallowClick.current) { swallowClick.current = false; return; }
                onClose();
              }}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerCancel}
              role="presentation"
            >
              <img
                key={shown.id}
                src={shown.url}
                alt=""
                draggable={false}
                onClick={(e) => { e.stopPropagation(); swallowClick.current = false; }}
                style={{ translate: `${dragX}px 0` }}
                className={`absolute inset-0 m-auto max-w-full max-h-full object-contain sm:rounded-xl sm:shadow-2xl ${dragX === 0 ? 'transition-[translate] duration-200' : ''}`}
              />

              {images.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); step(-1); }}
                    aria-label={t('Previous photo')}
                    className="absolute left-2 sm:left-4 top-1/2 -translate-y-1/2 inline-flex items-center justify-center w-11 h-11 rounded-full bg-black/45 hover:bg-black/65 sm:bg-white/10 sm:hover:bg-white/20 text-white transition-colors"
                  >
                    <ChevronLeft className="w-6 h-6" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); step(1); }}
                    aria-label={t('Next photo')}
                    className="absolute right-2 sm:right-4 top-1/2 -translate-y-1/2 inline-flex items-center justify-center w-11 h-11 rounded-full bg-black/45 hover:bg-black/65 sm:bg-white/10 sm:hover:bg-white/20 text-white transition-colors"
                  >
                    <ChevronRight className="w-6 h-6" />
                  </button>
                </>
              )}
            </div>

            <div className="shrink-0 w-full max-w-md mx-auto px-4 pt-3 pb-4 space-y-3">
              <div className="flex items-center justify-center gap-2 text-xs">
                <span className="px-2.5 py-1 rounded-full bg-white/15">{t(SOURCE_LABEL[shown.source])}</span>
                <a
                  href={shown.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/15 hover:bg-white/25 transition-colors"
                >
                  <ExternalLink className="w-3 h-3" /> {t('Open original')}
                </a>
              </div>

              {!readOnly && (confirming ? (
                <div className="space-y-3" data-photo-confirm>
                  <div className="space-y-1 text-center">
                    <p className="text-base font-semibold">{t('Delete this photo?')}</p>
                    <p className="text-sm text-white/70">
                      {shown.storage_path
                        ? t('The file is removed permanently and cannot be recovered.')
                        : t('This removes the link from the gallery. The original stays on the website it came from.')}
                      {coverComesBack
                        ? ` ${t('It is currently the recipe image; the previous picture takes its place.')}`
                        : isCover && ` ${t('It is currently the recipe image, so pick another one afterwards.')}`}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      autoFocus
                      onClick={() => setConfirmFor(null)}
                      className="flex-1 h-12 rounded-full bg-white/15 hover:bg-white/25 text-sm font-semibold transition-colors"
                    >
                      {t('Cancel')}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => { setConfirmFor(null); onDelete(shown); }}
                      className="flex-1 h-12 rounded-full bg-red-600 hover:bg-red-700 text-white text-sm font-semibold transition-colors disabled:opacity-50"
                    >
                      {t('Delete')}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex gap-2">
                  {isCover ? (
                    <span className="flex-1 min-w-0 h-12 px-4 inline-flex items-center justify-center gap-2 rounded-full bg-white/10 text-sm font-semibold leading-tight text-center text-white/80">
                      <Star className="w-4 h-4 shrink-0 fill-current" /> {t('This is the cover')}
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onSetCover(shown)}
                      className="flex-1 min-w-0 h-12 px-4 inline-flex items-center justify-center gap-2 rounded-full bg-white text-black hover:bg-white/90 text-sm font-semibold leading-tight text-center transition-colors disabled:opacity-50"
                    >
                      <Star className="w-4 h-4 shrink-0" /> {t('Use as cover')}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirmFor(shown.id)}
                    aria-label={t('Delete photo')}
                    className="shrink-0 h-12 px-5 inline-flex items-center justify-center gap-2 rounded-full bg-white/10 hover:bg-red-600/80 text-red-300 hover:text-white text-sm font-semibold transition-colors disabled:opacity-50"
                  >
                    <Trash2 className="w-4 h-4 shrink-0" /> {t('Delete')}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
