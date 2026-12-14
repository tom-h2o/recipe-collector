import { useRef, useState, type ReactNode } from 'react';
import { Images, ImagePlus, Star } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { PhotoViewer } from '@/components/PhotoViewer';
import { SOURCE_LABEL } from '@/lib/photoSources';
import type { RecipeImage } from '@/types';
import { useT } from '@/i18n';

interface Props {
  images: RecipeImage[];
  /** The photo the recipe shows at the top, if it shows a photo: it carries the Cover badge. */
  coverUrl: string | null;
  /** `recipes.image_url`: deleting the photo it names warns, whatever the recipe shows. */
  recipeCover?: string | null;
  busy?: boolean;
  /** A picture of the dish is being painted: it will appear at the end. */
  drawing?: boolean;
  /**
   * The pictures of the dish, as one tile at the end (PictureCollageTile):
   * never a tile per style, and not among the photos the viewer turns through.
   */
  collage?: ReactNode;
  /** A connected account's recipe: the photos can be looked at, not changed. */
  readOnly?: boolean;
  onAdd: (files: File[]) => void;
  onDelete: (image: RecipeImage) => void;
  onSetCover: (image: RecipeImage) => void | Promise<void>;
}

/**
 * Every picture a recipe has ever had — the pages photographed during
 * extraction, whatever the source site provided, and anything added later.
 * Changing the cover only repoints the recipe at a different one; nothing is
 * removed unless the user deletes it explicitly.
 *
 * A thumbnail only opens the photo; making it the cover and deleting it are
 * buttons in the full-size view (PhotoViewer), large enough for a thumb.
 *
 * Painted pictures of the dish (migration 0093) are not photos: they end the
 * grid as one collage, which opens every style and scene.
 */
export function RecipeGallery({ images, coverUrl, recipeCover, busy, drawing, collage, readOnly, onAdd, onDelete, onSetCover }: Props) {
  const t = useT();
  const inputRef = useRef<HTMLInputElement>(null);
  const [viewing, setViewing] = useState<number | null>(null);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <h3 className="flex items-center gap-2 text-sm font-bold font-sans text-sk-on-surface dark:text-foreground">
          <Images className="w-4 h-4 text-sk-primary dark:text-primary" />
          {t('Photos')}
          {images.length > 0 && (
            <span className="text-xs font-semibold text-sk-on-surface-variant dark:text-muted-foreground">
              {images.length}
            </span>
          )}
        </h3>
        {!readOnly && (
          <>
            <input
              ref={inputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              className="hidden"
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []);
                e.target.value = '';
                if (files.length) onAdd(files);
              }}
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => inputRef.current?.click()}
              className="gap-1.5"
            >
              <ImagePlus className="w-3.5 h-3.5" /> {t('Add photo')}
            </Button>
          </>
        )}
      </div>

      {images.length === 0 && !drawing && !collage ? (
        <p className="text-xs font-sans text-sk-outline dark:text-muted-foreground">
          {t('No photos yet. Add one to remember how yours turned out.')}
        </p>
      ) : (
        <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 items-start">
          {images.map((img, i) => {
            const isCover = !!coverUrl && img.url === coverUrl;
            return (
              <div key={img.id} className="relative aspect-[4/3]">
                <button
                  type="button"
                  onClick={() => setViewing(i)}
                  aria-label={t('View photo {n} of {total}', { n: i + 1, total: images.length })}
                  className="w-full h-full"
                >
                  <img src={img.url} alt="" loading="lazy" decoding="async" className="w-full h-full object-cover rounded-lg" />
                </button>

                {isCover && (
                  <span className="pointer-events-none absolute top-1 left-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-sk-primary text-white dark:text-primary-foreground text-[10px] font-bold leading-none">
                    <Star className="w-2.5 h-2.5 fill-current" /> {t('Cover')}
                  </span>
                )}

                <span className="pointer-events-none absolute bottom-1 left-1 px-1.5 py-0.5 rounded-full bg-black/65 text-white text-[10px] font-semibold leading-none">
                  {t(SOURCE_LABEL[img.source])}
                </span>
              </div>
            );
          })}
          {collage}
          {drawing && <DrawingTile />}
        </div>
      )}

      <PhotoViewer
        images={images}
        index={viewing}
        coverUrl={coverUrl}
        recipeCover={recipeCover}
        busy={busy}
        readOnly={readOnly}
        onIndexChange={setViewing}
        onClose={() => setViewing(null)}
        onDelete={onDelete}
        onSetCover={onSetCover}
      />
    </div>
  );
}

/**
 * Where the picture will appear, while it is painted: a pen drawing a line, over
 * and over. Under "Reduce motion" the line stays drawn and only the tile's
 * tint breathes.
 */
function DrawingTile() {
  const t = useT();
  return (
    <div
      role="status"
      className="drawing-tile relative aspect-[4/3] rounded-lg border-2 border-dashed border-sk-primary/35 dark:border-primary/40 flex flex-col items-center justify-center gap-1 px-2 text-center"
    >
      <svg viewBox="0 0 64 28" className="w-14 h-6 text-sk-primary dark:text-primary" aria-hidden="true">
        <path
          className="drawing-tile-line"
          d="M4 20c6-10 10-12 14-4s8 6 12-2 9-10 13-2 8 8 17-4"
          pathLength={100}
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span className="text-[11px] font-semibold leading-tight text-sk-primary dark:text-primary">
        {t('Creating the picture…')}
      </span>
    </div>
  );
}
