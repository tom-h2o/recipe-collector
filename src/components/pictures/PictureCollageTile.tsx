import { ChevronRight } from 'lucide-react';
import { useT } from '@/i18n';
import { CollectionCover } from '@/components/CollectionCover';
import { collageOf, sceneTitle } from '@/lib/pictureStyles';
import type { SceneWithPictures } from '@/types';

/**
 * The pictures of the dish at the end of the gallery, as one tile: up to four
 * styles of the scene the person sees, the style seen first, and the scene's
 * title. A tile per style would bury the photos under seven paintings of the
 * same table. Opens the overview of every style and scene.
 */
export function PictureCollageTile({ scene, shown, first, onOpen }: {
  scene: SceneWithPictures;
  /** Of each style, the picture the person sees. */
  shown?: Record<string, string> | null;
  /** The style seen, which comes first. */
  first?: string | null;
  onOpen: () => void;
}) {
  const t = useT();
  return (
    <button
      type="button"
      onClick={onOpen}
      data-picture-collage
      className="col-span-2 flex items-center gap-2 rounded-lg text-left"
    >
      {/* As wide as one photo tile: half of two columns, less half the gap. */}
      <CollectionCover pictures={collageOf(scene, shown, first)} className="w-[calc(50%-0.25rem)] shrink-0 aspect-[4/3] rounded-lg" />
      <span className="min-w-0 flex-1 space-y-0.5">
        <span className="block text-[10px] font-sans font-semibold uppercase tracking-wider text-sk-primary dark:text-primary">
          {t('Pictures in every style')}
        </span>
        <span className="line-clamp-3 font-serif text-sm leading-snug text-sk-on-surface dark:text-foreground">
          {sceneTitle(scene)}
        </span>
      </span>
      <ChevronRight className="w-4 h-4 shrink-0 text-sk-outline" aria-hidden="true" />
    </button>
  );
}
