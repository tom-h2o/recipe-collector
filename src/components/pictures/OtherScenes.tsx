import { useId, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { useT } from '@/i18n';
import { CollectionCover } from '@/components/CollectionCover';
import { collageOf, creatorName, sceneTitle } from '@/lib/pictureStyles';
import type { SceneWithPictures } from '@/types';

/**
 * Every other scene of the recipe, newest first: the ones made before, and
 * any a connected account made, named "by <name>" when it is one of the
 * person's connections. Choosing one shows it (its pictures already exist, so
 * nothing is painted). Deleting a scene takes it from everyone, so it is the
 * owner's alone; the server refuses it while anyone shows it.
 */
export function OtherScenes({ scenes, currentId, firstStyle, viewerId, names, busy, canDelete, onUse, onDelete }: {
  scenes: SceneWithPictures[];
  /** The scene seen, which is not listed. */
  currentId: string | null;
  /** The style the person wants, put first in each collage. */
  firstStyle: string | null;
  viewerId: string | null;
  names: Record<string, string>;
  busy: boolean;
  canDelete: boolean;
  onUse: (sceneId: string) => void;
  onDelete: (sceneId: string) => Promise<boolean>;
}) {
  const t = useT();
  const headingId = useId();
  const [confirming, setConfirming] = useState<string | null>(null);
  const others = scenes
    .filter((s) => s.id !== currentId && s.pictures.length > 0)
    .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id));
  if (others.length === 0) return null;

  return (
    <section aria-labelledby={headingId} className="space-y-2">
      <h3 id={headingId} className="text-[11px] font-sans font-semibold uppercase tracking-wider text-sk-outline dark:text-muted-foreground">
        {t('Other scenes')}
      </h3>
      <ul className="space-y-2">
        {others.map((scene) => {
          const by = creatorName(scene.created_by, viewerId, names);
          return (
            <li key={scene.id} className="space-y-1.5">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onUse(scene.id)}
                  disabled={busy}
                  className="flex min-w-0 flex-1 items-center gap-3 rounded-xl text-left disabled:opacity-60"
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
                </button>
                {canDelete && confirming !== scene.id && (
                  <button
                    type="button"
                    onClick={() => setConfirming(scene.id)}
                    disabled={busy}
                    aria-label={t('Delete scene')}
                    title={t('Delete scene')}
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sk-outline hover:bg-destructive/10 hover:text-destructive disabled:opacity-40"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                )}
              </div>
              {canDelete && confirming === scene.id && (
                <div className="flex flex-wrap items-center gap-2 rounded-xl bg-sk-surface-low dark:bg-muted px-3 py-2">
                  <span className="flex-1 min-w-[10rem] text-sm font-sans text-sk-on-surface dark:text-foreground">{t('Delete this scene for everyone?')}</span>
                  <button
                    type="button"
                    onClick={async () => { await onDelete(scene.id); setConfirming(null); }}
                    disabled={busy}
                    className="rounded-full bg-destructive px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                  >
                    {t('Delete')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirming(null)}
                    className="rounded-full px-3 py-1.5 text-xs font-semibold text-sk-on-surface-variant dark:text-muted-foreground"
                  >
                    {t('Cancel')}
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
