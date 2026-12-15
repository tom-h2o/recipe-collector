import { useId, type ReactNode } from 'react';
import { Loader2, Sparkles, Trash2 } from 'lucide-react';
import { useT } from '@/i18n';
import { CollectionCover } from '@/components/CollectionCover';
import { collageOf, creatorName, sceneTitle } from '@/lib/pictureStyles';
import { cn } from '@/lib/utils';
import type { SceneWithPictures } from '@/types';

/**
 * "Scene deleted · Undo": what stands in the place of a scene or a picture
 * while its delete waits (usePendingDelete). Said inside the overview, since a
 * notification would sit behind the sheet.
 */
export function UndoRow({ text, onUndo }: { text: string; onUndo: () => void }) {
  const t = useT();
  return (
    <div role="status" className="flex flex-wrap items-center gap-x-2 rounded-xl bg-sk-surface-low dark:bg-muted px-3 text-sm font-sans text-sk-on-surface dark:text-foreground">
      <span className="py-2.5">{text}</span>
      <span aria-hidden="true" className="text-sk-outline">·</span>
      <button
        type="button"
        onClick={onUndo}
        className="min-h-11 font-semibold text-sk-primary dark:text-primary"
      >
        {t('Undo')}
      </button>
    </div>
  );
}

/**
 * The overview's scenes: the title of the scene seen, **New scene**, then
 * every other scene, newest first, "by <name>" when one of the person's
 * connections made it. Tapping a scene shows it at once (the overview's large
 * picture), with a spinner on its row while the choice is saved and every
 * row waiting until it is; choosing paints nothing.
 *
 * Deleting a scene takes it from everyone, so it is the owner's alone, and
 * never the scene seen. It asks nothing: the row becomes "Scene deleted ·
 * Undo" for a few seconds, naming the connected people who see it too, and
 * the delete is sent afterwards (or when the overview closes).
 */
export function ScenesBlock({
  scenes, currentId, firstStyle, viewerId, names, drawingOn, canDelete, painting, disabled, switchingId, pendingId, alert,
  onNewScene, onUse, onDelete, onUndo,
}: {
  scenes: SceneWithPictures[];
  /** The scene seen (saved), shown as a title and not listed. */
  currentId: string | null;
  /** The style the person wants, put first in each collage. */
  firstStyle: string | null;
  viewerId: string | null;
  /** The person's connections by account id: they see the recipe too. */
  names: Record<string, string>;
  drawingOn: boolean;
  canDelete: boolean;
  /** A new scene is being painted. */
  painting: boolean;
  /** Something is under way: nothing here can be tapped. */
  disabled: boolean;
  /** The scene being switched to, whose row shows a spinner. */
  switchingId: string | null;
  /** The scene whose delete waits for its Undo. */
  pendingId: string | null;
  /** A failure of the last action here, said beside New scene. */
  alert: ReactNode;
  onNewScene: () => void;
  onUse: (scene: SceneWithPictures) => void;
  onDelete: (sceneId: string) => void;
  onUndo: () => void;
}) {
  const t = useT();
  const headingId = useId();
  const current = scenes.find((s) => s.id === currentId) ?? null;
  const others = scenes
    .filter((s) => s.id !== currentId && (s.pictures.length > 0 || s.id === pendingId))
    .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id));
  if (!current && others.length === 0 && !drawingOn && !alert) return null;

  const people = [...new Set(Object.values(names))];
  const deletedText = people.length
    ? t('Scene deleted, also for {names}', { names: people.join(', ') })
    : t('Scene deleted');

  return (
    <section aria-labelledby={headingId} className="space-y-3">
      <h3 id={headingId} className="text-[11px] font-sans font-semibold uppercase tracking-wider text-sk-outline dark:text-muted-foreground">
        {t('Scenes')}
      </h3>
      {current && (
        <p data-current-scene className="font-serif text-base leading-snug text-sk-on-surface dark:text-foreground">
          {sceneTitle(current)}
        </p>
      )}
      {drawingOn && (
        <button
          type="button"
          onClick={onNewScene}
          disabled={disabled}
          className="inline-flex min-h-11 w-full sm:w-auto items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold font-sans text-sk-primary dark:text-primary ring-1 ring-inset ring-sk-outline-variant/70 dark:ring-white/10 hover:bg-sk-surface-low dark:hover:bg-muted disabled:opacity-60"
        >
          {painting ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Sparkles className="w-4 h-4" aria-hidden="true" />}
          {t('New scene')}
        </button>
      )}
      {alert}

      {others.length > 0 && (
        <ul className="space-y-2">
          {others.map((scene) => {
            if (scene.id === pendingId) {
              return (
                <li key={scene.id}>
                  <UndoRow text={deletedText} onUndo={onUndo} />
                </li>
              );
            }
            const by = creatorName(scene.created_by, viewerId, names);
            const switching = scene.id === switchingId;
            return (
              <li key={scene.id} className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onUse(scene)}
                  disabled={disabled}
                  aria-busy={switching || undefined}
                  // The tapped row stays clear while it saves; the others fade.
                  className={cn('flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-xl text-left', !switching && 'disabled:opacity-60')}
                >
                  <CollectionCover pictures={collageOf(scene, null, firstStyle)} className="w-20 shrink-0 aspect-[4/3] rounded-lg" />
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 font-serif text-sm leading-snug text-sk-on-surface dark:text-foreground">{sceneTitle(scene)}</span>
                    {by && (
                      <span className="block truncate text-xs font-sans text-sk-on-surface-variant dark:text-muted-foreground">
                        {t('by {name}', { name: by })}
                      </span>
                    )}
                  </span>
                  {switching && <Loader2 className="w-4 h-4 shrink-0 animate-spin text-sk-primary dark:text-primary" aria-hidden="true" />}
                </button>
                {canDelete && (
                  <button
                    type="button"
                    onClick={() => onDelete(scene.id)}
                    disabled={disabled}
                    aria-label={t('Delete scene')}
                    title={t('Delete scene')}
                    className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-sk-outline hover:bg-destructive/10 hover:text-destructive disabled:opacity-40"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
