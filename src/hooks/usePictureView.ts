import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { supabase } from '@/lib/supabase';
import { apiFetch } from '@/lib/api';
import { msg, t, translateMessage } from '@/i18n';
import { useRecipeStore } from '@/store/recipeStore';
import type { PictureView, ScenePicture, SceneWithPictures } from '@/types';
import type { CoverPatch } from '@/lib/coverChoice';
import type { PictureStyleId } from '../../shared/sketchPrompt';

/**
 * What one person sees of a recipe's pictures (migration 0093), and what they
 * can do about it: the view (`my_picture_view`), every scene with its
 * pictures, and the styles still being painted.
 *
 * Choosing (a style for this recipe, a picture of a style, painting or photo)
 * is a write to the person's own choice rows and never an AI call. Painting
 * (New scene, Repaint) and choosing a scene or deleting go through
 * /api/account. While one of them runs every other is a no-op, so a second
 * tap cannot paint twice. That is kept per recipe outside the component
 * (`underWay`): the recipe closed and opened again while it paints, or drawn
 * anew after an edit, still shows the picture coming and offers nothing that
 * would paint a second time. After each, the recipe in the list is given the
 * painting the person now sees, locally: `painting` is computed per reader,
 * there is nothing to write.
 */

export type PictureBusy = 'new-scene' | 'repaint' | 'use-scene' | null;

export interface PictureViewState {
  view: PictureView | null;
  scenes: SceneWithPictures[];
  waiting: { scene_id: string; style: string }[];
  busy: PictureBusy;
  error: string | null;
  /**
   * `onFailure` hears why it failed (the server's words in the app's language,
   * or null for a fault of the app's own), even after the sheet has closed;
   * never when nothing was sent because another action was under way.
   */
  newScene(options?: { onFailure?: (message: string | null) => void }): Promise<boolean>;
  repaint(sceneId: string, style: PictureStyleId, variant?: string): Promise<boolean>;
  useScene(sceneId: string): Promise<boolean>;
  useStyleHere(style: string): Promise<boolean>;
  backToMyStyle(): Promise<boolean>;
  showPicture(sceneId: string, style: string, pictureId: string): Promise<boolean>;
  setPaintingOverPhoto(value: boolean | null): Promise<boolean>;
  /** Writes the person's painting-or-photo choice and cover photo (what `coverChoice` decided); never the recipe's own cover. */
  chooseCover(patch: CoverPatch): Promise<boolean>;
  /** Uses a picture as the cover: the recipe's scene and style, the picture of that style, and the cover choice. */
  useAsCover(input: { sceneId: string; style: string; pictureId: string; patch: CoverPatch }): Promise<boolean>;
  deletePicture(sceneId: string, pictureId?: string): Promise<boolean>;
  /** Reads everything again, collecting finished batches first when a style is still being painted. */
  refresh(): Promise<void>;
}

const NOT_SAVED = msg('Could not save your choice.');
const NO_CONNECTION = msg('No connection to the server. Check your connection and try again.');

const SCENE_COLUMNS = 'id, recipe_id, title_en, title_de, kind, created_at, created_by, scene_pictures(id, scene_id, style, variant, url, created_at, created_by)';

/** A view as the database answers it; anything else (null, a list from an older backend) is none. */
function asView(raw: unknown): PictureView | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || !('own_style' in raw)) return null;
  return raw as PictureView;
}

type SceneRow = Omit<SceneWithPictures, 'pictures'> & { scene_pictures?: ScenePicture[] | null };

const byAge = (a: ScenePicture, b: ScenePicture) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id);

class PictureError extends Error {}

function missingPhotoColumn(error: { code?: string; message?: string }): boolean {
  return (error.code === 'PGRST204' || error.code === '42703') && (error.message ?? '').includes('photo_url');
}

async function userId(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  const id = data.session?.user.id;
  if (!id) throw new PictureError(t(NOT_SAVED));
  return id;
}

/** One of the person's routes; the view it answers, or its error in the app's language. */
async function post(action: string, body: Record<string, unknown>): Promise<PictureView | null> {
  let res: Response;
  try {
    res = await apiFetch(`/api/account?action=${action}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw new PictureError(t(NO_CONNECTION));
  }
  const data = (await res.json().catch(() => ({}))) as { error?: string; view?: unknown };
  if (!res.ok) throw new PictureError(translateMessage(data.error || 'Request failed.'));
  return asView(data.view);
}

/**
 * Actions under way, by recipe id ('choice' for a write of the person's own
 * row, which shows no progress), and how many have ended, which tells every
 * open view of the recipe to read again. Module state on purpose: a
 * component's ref ends with the component, and the request does not.
 */
type UnderWay = Exclude<PictureBusy, null> | 'choice';
const underWay = new Map<string, UnderWay>();
const ended = new Map<string, number>();
const watchers = new Set<() => void>();
const openViews = new Map<string, number>();

function mark(recipeId: string, kind: UnderWay | null) {
  if (kind) underWay.set(recipeId, kind);
  else {
    underWay.delete(recipeId);
    ended.set(recipeId, (ended.get(recipeId) ?? 0) + 1);
  }
  watchers.forEach((watcher) => watcher());
}

function watch(watcher: () => void) {
  watchers.add(watcher);
  return () => { watchers.delete(watcher); };
}

/** Whether the recipe's pictures are on screen, in any instance (a notification about them would repeat it). */
export function pictureViewOpen(recipeId: string): boolean {
  return (openViews.get(recipeId) ?? 0) > 0;
}

interface Loaded {
  recipeId: string;
  view: PictureView | null;
  scenes: SceneWithPictures[];
  waiting: { scene_id: string; style: string }[];
}

const NOTHING: { scene_id: string; style: string }[] = [];
const NO_SCENES: SceneWithPictures[] = [];

export function usePictureView(recipeId: string, enabled: boolean): PictureViewState {
  // Kept with the recipe it belongs to, so another recipe never shows this one's pictures.
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const running = useSyncExternalStore(watch, () => underWay.get(recipeId) ?? null);
  const endedCount = useSyncExternalStore(watch, () => ended.get(recipeId) ?? 0);
  const busy: PictureBusy = running === 'choice' ? null : running;
  const [failure, setFailure] = useState<{ recipeId: string; message: string } | null>(null);
  const mergeRecipe = useRecipeStore((s) => s.mergeRecipe);

  const mounted = useRef(true);
  const waitingRef = useRef(NOTHING);
  const loadedOwnStyle = useRef<string | null>(null);
  const loadSeq = useRef(0);
  const loading = useRef<Promise<PictureView | null> | null>(null);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    if (!enabled || !recipeId) return;
    openViews.set(recipeId, (openViews.get(recipeId) ?? 0) + 1);
    return () => {
      const left = (openViews.get(recipeId) ?? 1) - 1;
      if (left > 0) openViews.set(recipeId, left);
      else openViews.delete(recipeId);
    };
  }, [recipeId, enabled]);

  /**
   * The view shown follows an action at once, and the recipe in the list with
   * it, even once the recipe is closed: its card, and the recipe opened again
   * from a notification, show the new picture.
   */
  const follow = useCallback((next: PictureView | null) => {
    if (!next) return;
    if (mounted.current) setLoaded((d) => (d && d.recipeId === recipeId ? { ...d, view: next } : d));
    mergeRecipe(recipeId, { painting: next.url, painting_over_photo: next.painting_over_photo, cover_photo: next.photo_url ?? null });
  }, [mergeRecipe, recipeId]);

  /** Reads the view, the scenes and the jobs waiting; the view read, or null if superseded or unreadable. */
  const load = useCallback((): Promise<PictureView | null> => {
    const seq = ++loadSeq.current;
    const id = recipeId;
    const run = (async () => {
      const [viewRes, scenesRes] = await Promise.all([
        supabase.rpc('my_picture_view', { p_recipe: id }),
        supabase.from('recipe_scenes').select(SCENE_COLUMNS).eq('recipe_id', id).order('created_at', { ascending: false }),
      ]);
      const rows = (scenesRes.error || !Array.isArray(scenesRes.data) ? [] : scenesRes.data) as SceneRow[];
      const scenes: SceneWithPictures[] = rows.map(({ scene_pictures, ...scene }) => ({
        ...scene,
        pictures: [...(scene_pictures ?? [])].sort(byAge),
      }));
      let waiting = NOTHING;
      if (scenes.length) {
        const jobsRes = await supabase.from('picture_jobs').select('scene_id, style')
          .in('scene_id', scenes.map((s) => s.id)).eq('status', 'waiting');
        if (!jobsRes.error && Array.isArray(jobsRes.data)) waiting = jobsRes.data as typeof waiting;
      }
      if (seq !== loadSeq.current || !mounted.current) return null;
      const view = viewRes.error ? null : asView(viewRes.data);
      setLoaded({ recipeId: id, view, scenes, waiting });
      waitingRef.current = waiting;
      loadedOwnStyle.current = view?.own_style ?? null;
      return view;
    })().catch(() => null /* nothing readable: what was shown stays */);
    loading.current = run;
    return run;
  }, [recipeId]);

  // Read on opening, and again whenever an action on this recipe ends, here
  // or in an instance closed since (its answer is the new scene).
  useEffect(() => {
    if (!enabled || !recipeId) {
      loadSeq.current += 1;
      return;
    }
    void load();
  }, [recipeId, enabled, load, endedCount]);

  const refresh = useCallback(async () => {
    if (!enabled || !recipeId) return;
    if (loading.current) await loading.current;
    if (waitingRef.current.length) {
      try {
        follow(await post('collect-pictures', { recipeId }));
      } catch { /* collecting can wait for the next opening */ }
    }
    await load();
  }, [enabled, recipeId, load, follow]);

  /** Runs one action unless another is running; says what went wrong in `error`. */
  const act = useCallback(async (
    kind: PictureBusy,
    work: () => Promise<PictureView | null | void>,
    onFailure?: (message: string | null) => void,
  ): Promise<boolean> => {
    if (underWay.has(recipeId) || !enabled || !recipeId) return false;
    mark(recipeId, kind ?? 'choice');
    setFailure(null);
    try {
      const next = await work();
      follow(next ?? null);
      const read = await load();
      // A choice written by the browser has no answer of its own: the list follows what was read.
      if (!next) follow(read);
      return true;
    } catch (err) {
      const message = err instanceof PictureError ? err.message : null;
      if (mounted.current) setFailure({ recipeId, message: message ?? t(NOT_SAVED) });
      onFailure?.(message);
      return false;
    } finally {
      mark(recipeId, null);
    }
  }, [enabled, recipeId, follow, load]);

  /** An upsert of the person's own row; RLS may refuse it silently, so the row is asked back. */
  const choose = useCallback(async (table: 'recipe_picture_choices' | 'scene_picture_choices', row: Record<string, unknown>, onConflict: string) => {
    const full = { user_id: await userId(), ...row };
    let { data, error: writeError } = await supabase.from(table).upsert(full, { onConflict }).select();
    // Before migration 0095 the column is not there: write the rest once.
    if (writeError && 'photo_url' in full && missingPhotoColumn(writeError)) {
      const plain: Record<string, unknown> = { ...full };
      delete plain.photo_url;
      ({ data, error: writeError } = await supabase.from(table).upsert(plain, { onConflict }).select());
    }
    if (writeError || !data || data.length === 0) throw new PictureError(t(NOT_SAVED));
  }, []);

  const newScene = useCallback((options?: { onFailure?: (message: string | null) => void }) =>
    act('new-scene', () => post('new-scene', { recipeId }), options?.onFailure), [act, recipeId]);

  const repaint = useCallback((sceneId: string, style: PictureStyleId, variant?: string) =>
    act('repaint', () => post('repaint', variant ? { recipeId, sceneId, style, variant } : { recipeId, sceneId, style })), [act, recipeId]);

  const useScene = useCallback((sceneId: string) =>
    act('use-scene', () => post('use-scene', { recipeId, sceneId })), [act, recipeId]);

  // A written or cleared style changes which recipes show another one.
  const chooseStyle = useCallback(async (style: string | null) => {
    await choose('recipe_picture_choices', { recipe_id: recipeId, style }, 'user_id,recipe_id');
    await useRecipeStore.getState().reloadStyleChoices();
  }, [choose, recipeId]);

  const useStyleHere = useCallback((style: string) => act(null, () => chooseStyle(style)), [act, chooseStyle]);

  // Clears the style only: the scene and the painting-or-photo choice stay.
  const backToMyStyle = useCallback(() =>
    act(null, () => chooseStyle(null)), [act, chooseStyle]);

  const showPicture = useCallback((sceneId: string, style: string, pictureId: string) =>
    act(null, () => choose('scene_picture_choices', { scene_id: sceneId, style, picture_id: pictureId }, 'user_id,scene_id,style')), [act, choose]);

  const setPaintingOverPhoto = useCallback((value: boolean | null) =>
    act(null, () => choose('recipe_picture_choices', { recipe_id: recipeId, painting_over_photo: value }, 'user_id,recipe_id')), [act, choose, recipeId]);

  const chooseCover = useCallback((patch: CoverPatch) =>
    act(null, () => choose('recipe_picture_choices', {
      recipe_id: recipeId, painting_over_photo: patch.painting_over_photo, photo_url: patch.photo_url,
    }, 'user_id,recipe_id')), [act, choose, recipeId]);

  const useAsCover = useCallback((input: { sceneId: string; style: string; pictureId: string; patch: CoverPatch }) =>
    act(null, async () => {
      const own = loadedOwnStyle.current;
      await choose('recipe_picture_choices', {
        recipe_id: recipeId,
        scene_id: input.sceneId,
        style: input.style === own ? null : input.style,
        painting_over_photo: input.patch.painting_over_photo,
        photo_url: input.patch.photo_url,
      }, 'user_id,recipe_id');
      await choose('scene_picture_choices', { scene_id: input.sceneId, style: input.style, picture_id: input.pictureId }, 'user_id,scene_id,style');
      await useRecipeStore.getState().reloadStyleChoices();
    }), [act, choose, recipeId]);

  const deletePicture = useCallback((sceneId: string, pictureId?: string) =>
    act(null, () => post('delete-pictures', pictureId ? { recipeId, sceneId, pictureId } : { recipeId, sceneId })), [act, recipeId]);

  const mine = enabled && loaded?.recipeId === recipeId ? loaded : null;
  return {
    view: mine?.view ?? null,
    scenes: mine?.scenes ?? NO_SCENES,
    waiting: mine?.waiting ?? NOTHING,
    busy,
    error: failure?.recipeId === recipeId ? failure.message : null,
    newScene, repaint, useScene, useStyleHere, backToMyStyle, showPicture, setPaintingOverPhoto, chooseCover, useAsCover, deletePicture, refresh,
  };
}
