import { ChevronRight, Palette, Star } from 'lucide-react';
import { useT } from '@/i18n';
import { CollectionCover } from '@/components/CollectionCover';
import { collageOf } from '@/lib/pictureStyles';
import type { SceneWithPictures } from '@/types';

/**
 * The pictures of the dish at the end of the gallery, as one tile: up to four
 * styles of the scene the person sees, the style seen first, and the scene's
 * title. A tile per style would bury the photos under seven paintings of the
 * same table. Opens the overview of every style and scene.
 *
 * Also stands for a scene the person does not see yet (one a connected
 * account painted): without it nothing would lead to the overview, where it
 * can be chosen. A scene with no picture yet is a plain tile.
 */
export function PictureCollageTile({ scene, shown, first, isCover, onOpen }: {
  scene: SceneWithPictures;
  /** Of each style, the picture the person sees. */
  shown?: Record<string, string> | null;
  /** The style seen, which comes first. */
  first?: string | null;
  /** The recipe shows a painting: this tile carries the Cover badge a photo would. */
  isCover: boolean;
  onOpen: () => void;
}) {
  const t = useT();
  const collage = collageOf(scene, shown, first);
  return (
    <button
      type="button"
      onClick={onOpen}
      data-picture-collage
      className="col-span-2 flex items-center gap-2 rounded-lg text-left"
    >
      {/* As wide as one photo tile: half of two columns, less half the gap. */}
      {collage.length > 0 ? (
        <CollectionCover pictures={collage} className="w-[calc(50%-0.25rem)] shrink-0 aspect-[4/3] rounded-lg" />
      ) : (
        <span className="w-[calc(50%-0.25rem)] shrink-0 aspect-[4/3] rounded-lg flex items-center justify-center bg-sk-primary-fixed/45 dark:bg-primary/15 text-sk-primary dark:text-primary">
          <Palette className="w-1/3 h-1/3" aria-hidden="true" />
        </span>
      )}
      <span className="min-w-0 flex-1 space-y-0.5">
        <span className="block font-serif text-sm leading-snug text-sk-on-surface dark:text-foreground">
          {t('Paintings')}
        </span>
        {isCover && (
          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-sk-primary text-white dark:text-primary-foreground text-[10px] font-bold leading-none">
            <Star className="w-2.5 h-2.5 fill-current" /> {t('Cover')}
          </span>
        )}
      </span>
      <ChevronRight className="w-4 h-4 shrink-0 text-sk-outline" aria-hidden="true" />
    </button>
  );
}
