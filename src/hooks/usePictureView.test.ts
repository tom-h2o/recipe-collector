import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

/**
 * usePictureView (migration 0093): one painting action at a time, choices
 * written to the person's own rows and asked back, collecting only when a
 * style is waiting, and the recipe in the list following what is seen with
 * nothing written to `recipes`.
 */
const VIEW = {
  scene_id: 'scene-1', style: 'cezanne', wanted_style: 'cezanne', own_style: 'cezanne', recipe_style: null,
  picture_id: 'p-1', url: 'https://pictures.test/p-1.png', variant: null, shown: { cezanne: 'p-1' }, painting_over_photo: null,
};
const SCENE = {
  id: 'scene-1', recipe_id: 'recipe-a', title_en: 'On the windowsill', title_de: 'Auf der Fensterbank', kind: 'scene',
  created_at: '2026-12-13T10:00:00Z', created_by: null,
  scene_pictures: [{ id: 'p-1', scene_id: 'scene-1', style: 'cezanne', variant: null, url: 'https://pictures.test/p-1.png', created_at: '2026-12-13T10:00:00Z', created_by: null }],
};

const rpc = vi.fn();
const jobs = vi.fn();
const upserts: { table: string; row: Record<string, unknown>; onConflict: string }[] = [];
const upsertAnswer = vi.fn();
const recipesWritten = vi.fn();
const apiFetch = vi.fn();
const mergeRecipe = vi.fn();

vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: { getSession: async () => ({ data: { session: { user: { id: 'u1' } } } }) },
    rpc: (...args: unknown[]) => rpc(...args),
    from: (table: string) => {
      if (table === 'recipes') recipesWritten(table);
      return {
        select: () => ({
          eq: () => ({ order: async () => ({ data: [SCENE], error: null }) }),
          in: () => ({ eq: async () => jobs() }),
        }),
        upsert: (row: Record<string, unknown>, { onConflict }: { onConflict: string }) => {
          upserts.push({ table, row, onConflict });
          return { select: async () => upsertAnswer(row) };
        },
      };
    },
  },
}));
vi.mock('@/lib/api', () => ({ apiFetch: (...args: unknown[]) => apiFetch(...args) }));
// A written or cleared style asks the store to read the style rows again.
const reloadStyleChoices = vi.fn().mockResolvedValue(undefined);
vi.mock('@/store/recipeStore', () => ({
  useRecipeStore: Object.assign(
    (select: (s: { mergeRecipe: typeof mergeRecipe }) => unknown) => select({ mergeRecipe }),
    { getState: () => ({ reloadStyleChoices }) },
  ),
}));

import { usePictureView } from './usePictureView';

const answer = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body });
const actions = () => apiFetch.mock.calls.map(([url]) => new URL(String(url), 'http://x').searchParams.get('action'));

beforeEach(() => {
  vi.clearAllMocks();
  upserts.length = 0;
  rpc.mockResolvedValue({ data: VIEW, error: null });
  jobs.mockResolvedValue({ data: [], error: null });
  upsertAnswer.mockImplementation((row: unknown) => ({ data: [row], error: null }));
  apiFetch.mockResolvedValue(answer({ view: VIEW }));
});

async function loaded() {
  const hook = renderHook(() => usePictureView('recipe-a', true));
  await waitFor(() => expect(hook.result.current.view).not.toBeNull());
  return hook;
}

describe('usePictureView', () => {
  it('reads the view and the scenes with their pictures', async () => {
    const { result } = await loaded();
    expect(result.current.view?.url).toBe(VIEW.url);
    expect(result.current.scenes.map((s) => s.id)).toEqual(['scene-1']);
    expect(result.current.scenes[0].pictures.map((p) => p.id)).toEqual(['p-1']);
    expect(rpc).toHaveBeenCalledWith('my_picture_view', { p_recipe: 'recipe-a' });
  });

  it('takes no view from an answer that is not one (an older backend, no session)', async () => {
    rpc.mockResolvedValue({ data: [], error: null });
    const { result } = renderHook(() => usePictureView('recipe-a', true));
    await waitFor(() => expect(result.current.scenes).toHaveLength(1));
    expect(result.current.view).toBeNull();
  });

  it('sends one New scene however often it is tapped while it runs', async () => {
    const { result } = await loaded();
    let finish!: (value: unknown) => void;
    apiFetch.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    let first!: Promise<boolean>;
    let second!: Promise<boolean>;
    act(() => {
      first = result.current.newScene();
      second = result.current.newScene();
    });
    await waitFor(() => expect(result.current.busy).toBe('new-scene'));
    await expect(second).resolves.toBe(false);
    // Choosing waits too.
    await act(async () => { await expect(result.current.backToMyStyle()).resolves.toBe(false); });
    finish(answer({ view: { ...VIEW, url: 'https://pictures.test/new.png' } }));
    await act(async () => { await expect(first).resolves.toBe(true); });
    expect(actions()).toEqual(['new-scene']);
    expect(JSON.parse(apiFetch.mock.calls[0][1].body)).toEqual({ recipeId: 'recipe-a' });
    expect(result.current.busy).toBeNull();
    // The list follows, locally.
    expect(mergeRecipe).toHaveBeenCalledWith('recipe-a', { painting: 'https://pictures.test/new.png', painting_over_photo: null, cover_photo: null });
    expect(recipesWritten).not.toHaveBeenCalled();
  });

  it('keeps the action under way for a recipe opened again while it paints', async () => {
    const first = await loaded();
    let finish!: (value: unknown) => void;
    apiFetch.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    let painting!: Promise<boolean>;
    act(() => { painting = first.result.current.newScene(); });
    await waitFor(() => expect(first.result.current.busy).toBe('new-scene'));
    first.unmount();

    // A new instance (the recipe closed and opened again, or drawn anew after an edit).
    const again = await loaded();
    expect(again.result.current.busy).toBe('new-scene');
    await act(async () => { await expect(again.result.current.newScene()).resolves.toBe(false); });
    rpc.mockClear();
    finish(answer({ view: VIEW }));
    await act(async () => { await expect(painting).resolves.toBe(true); });
    await waitFor(() => expect(again.result.current.busy).toBeNull());
    expect(actions()).toEqual(['new-scene']);
    // The new instance reads what the action made.
    expect(rpc).toHaveBeenCalled();
  });

  it('tells New scene\'s caller what the server said, after closing too, and nothing when nothing was sent', async () => {
    const LIMIT = 'Daily AI call limit reached (100 calls/day). Resets at midnight UTC.';
    const heard: (string | null)[] = [];
    const onFailure = (message: string | null) => { heard.push(message); };
    const first = await loaded();

    // Refused while the sheet is gone: the caller still hears why.
    let refuse!: (value: unknown) => void;
    apiFetch.mockReturnValueOnce(new Promise((resolve) => { refuse = resolve; }));
    let painting!: Promise<boolean>;
    act(() => { painting = first.result.current.newScene({ onFailure }); });
    await waitFor(() => expect(first.result.current.busy).toBe('new-scene'));
    first.unmount();
    refuse(answer({ error: LIMIT }, 429));
    await act(async () => { await expect(painting).resolves.toBe(false); });
    expect(heard).toEqual([LIMIT]);

    // Another action under way: nothing is sent, and nothing is said.
    const again = await loaded();
    let finish!: (value: unknown) => void;
    apiFetch.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    let running!: Promise<boolean>;
    act(() => { running = again.result.current.newScene(); });
    await waitFor(() => expect(again.result.current.busy).toBe('new-scene'));
    await act(async () => { await expect(again.result.current.newScene({ onFailure })).resolves.toBe(false); });
    finish(answer({ view: VIEW }));
    await act(async () => { await expect(running).resolves.toBe(true); });
    expect(heard).toEqual([LIMIT]);
    expect(actions()).toEqual(['new-scene', 'new-scene']);
  });

  it('writes a choice to the person\'s own row and asks it back, with no AI call', async () => {
    const { result } = await loaded();
    await act(async () => { await expect(result.current.chooseCover({ painting_over_photo: true, photo_url: null })).resolves.toBe(true); });
    await act(async () => { await expect(result.current.backToMyStyle()).resolves.toBe(true); });
    expect(upserts).toEqual([
      { table: 'recipe_picture_choices', row: { user_id: 'u1', recipe_id: 'recipe-a', painting_over_photo: true, photo_url: null }, onConflict: 'user_id,recipe_id' },
      { table: 'recipe_picture_choices', row: { user_id: 'u1', recipe_id: 'recipe-a', style: null }, onConflict: 'user_id,recipe_id' },
    ]);
    expect(apiFetch).not.toHaveBeenCalled();
    expect(mergeRecipe).toHaveBeenCalledWith('recipe-a', { painting: VIEW.url, painting_over_photo: null, cover_photo: null });
    // Only the write of a recipe's style, not the cover choice.
    expect(reloadStyleChoices).toHaveBeenCalledTimes(1);
  });

  it('useAsCover writes the recipe style only when it differs from the person\'s own, and the picture choice', async () => {
    const { result } = await loaded();
    const patch = { painting_over_photo: true, photo_url: null };
    await act(async () => { await expect(result.current.useAsCover({ sceneId: 'scene-1', style: 'cezanne', pictureId: 'p-1', patch })).resolves.toBe(true); });
    await act(async () => { await expect(result.current.useAsCover({ sceneId: 'scene-1', style: 'pop', pictureId: 'p-2', patch })).resolves.toBe(true); });
    expect(upserts).toEqual([
      { table: 'recipe_picture_choices', row: { user_id: 'u1', recipe_id: 'recipe-a', scene_id: 'scene-1', style: null, painting_over_photo: true, photo_url: null }, onConflict: 'user_id,recipe_id' },
      { table: 'scene_picture_choices', row: { user_id: 'u1', scene_id: 'scene-1', style: 'cezanne', picture_id: 'p-1' }, onConflict: 'user_id,scene_id,style' },
      { table: 'recipe_picture_choices', row: { user_id: 'u1', recipe_id: 'recipe-a', scene_id: 'scene-1', style: 'pop', painting_over_photo: true, photo_url: null }, onConflict: 'user_id,recipe_id' },
      { table: 'scene_picture_choices', row: { user_id: 'u1', scene_id: 'scene-1', style: 'pop', picture_id: 'p-2' }, onConflict: 'user_id,scene_id,style' },
    ]);
    expect(apiFetch).not.toHaveBeenCalled();
  });

  // Under Random the person's style is drawn per recipe, and Shuffle again
  // would move a recipe whose style is not written down (Task 8 #109).
  it('useAsCover under Random writes the style even when it is the one drawn', async () => {
    rpc.mockResolvedValue({ data: { ...VIEW, random_style: true }, error: null });
    const { result } = await loaded();
    const patch = { painting_over_photo: true, photo_url: null };
    await act(async () => { await expect(result.current.useAsCover({ sceneId: 'scene-1', style: 'cezanne', pictureId: 'p-1', patch })).resolves.toBe(true); });
    expect(upserts).toEqual([
      { table: 'recipe_picture_choices', row: { user_id: 'u1', recipe_id: 'recipe-a', scene_id: 'scene-1', style: 'cezanne', painting_over_photo: true, photo_url: null }, onConflict: 'user_id,recipe_id' },
      { table: 'scene_picture_choices', row: { user_id: 'u1', scene_id: 'scene-1', style: 'cezanne', picture_id: 'p-1' }, onConflict: 'user_id,scene_id,style' },
    ]);
    expect(reloadStyleChoices).toHaveBeenCalledTimes(1);
  });

  it('useAsCover with Random off leaves the style unwritten when it is the person\'s own', async () => {
    rpc.mockResolvedValue({ data: { ...VIEW, random_style: false }, error: null });
    const { result } = await loaded();
    await act(async () => { await result.current.useAsCover({ sceneId: 'scene-1', style: 'cezanne', pictureId: 'p-1', patch: { painting_over_photo: true, photo_url: null } }); });
    expect(upserts[0].row.style).toBeNull();
  });

  it('chooseCover retries without photo_url when the column is missing', async () => {
    upsertAnswer.mockImplementation((row: Record<string, unknown>) =>
      'photo_url' in row
        ? { data: null, error: { code: 'PGRST204', message: "Could not find the 'photo_url' column of 'recipe_picture_choices'" } }
        : { data: [row], error: null });
    const { result } = await loaded();
    await act(async () => { await expect(result.current.chooseCover({ painting_over_photo: false, photo_url: null })).resolves.toBe(true); });
    expect(upserts).toHaveLength(2);
    expect(upserts[0].row).toEqual({ user_id: 'u1', recipe_id: 'recipe-a', painting_over_photo: false, photo_url: null });
    expect(upserts[1].row).toEqual({ user_id: 'u1', recipe_id: 'recipe-a', painting_over_photo: false });
    // A refusal that is not the missing column is a failure, with no retry.
    upserts.length = 0;
    upsertAnswer.mockReturnValue({ data: null, error: { code: '42501', message: 'row-level security' } });
    await act(async () => { await expect(result.current.chooseCover({ painting_over_photo: null, photo_url: 'x' })).resolves.toBe(false); });
    expect(upserts).toHaveLength(1);
    expect(result.current.error).toBe('Could not save your choice.');
  });

  it('a second action while one runs sends nothing', async () => {
    const { result } = await loaded();
    let finish!: (value: unknown) => void;
    apiFetch.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    let first!: Promise<boolean>;
    act(() => { first = result.current.repaint('scene-1', 'baroque'); });
    await waitFor(() => expect(result.current.busy).toBe('repaint'));
    await act(async () => {
      await expect(result.current.chooseCover({ painting_over_photo: true, photo_url: null })).resolves.toBe(false);
      await expect(result.current.useAsCover({ sceneId: 'scene-1', style: 'pop', pictureId: 'p-2', patch: { painting_over_photo: true, photo_url: null } })).resolves.toBe(false);
    });
    expect(upserts).toHaveLength(0);
    finish(answer({ view: VIEW }));
    await act(async () => { await first; });
    expect(actions()).toEqual(['repaint']);
  });

  it('says so when the row does not come back (refused by RLS)', async () => {
    upsertAnswer.mockReturnValue({ data: [], error: null });
    const { result } = await loaded();
    await act(async () => { await expect(result.current.backToMyStyle()).resolves.toBe(false); });
    expect(result.current.error).toBe('Could not save your choice.');
  });

  it('gives a refused action the server\'s words', async () => {
    const { result } = await loaded();
    apiFetch.mockResolvedValueOnce(answer({ error: 'Someone else shows this.' }, 409));
    await act(async () => { await expect(result.current.deletePicture('scene-1', 'p-1')).resolves.toBe(false); });
    expect(result.current.error).toBe('Someone else shows this.');
    expect(JSON.parse(apiFetch.mock.calls[0][1].body)).toEqual({ recipeId: 'recipe-a', sceneId: 'scene-1', pictureId: 'p-1' });
  });

  it('collects finished batches only while a style is being painted', async () => {
    const { result } = await loaded();
    await act(async () => { await result.current.refresh(); });
    expect(actions()).toEqual([]);

    jobs.mockResolvedValue({ data: [{ scene_id: 'scene-1', style: 'cubism' }], error: null });
    await act(async () => { await result.current.refresh(); });
    expect(result.current.waiting).toEqual([{ scene_id: 'scene-1', style: 'cubism' }]);
    await act(async () => { await result.current.refresh(); });
    expect(actions()).toEqual(['collect-pictures']);
  });
});
