import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';

/**
 * A person's actions on a recipe's scenes (POST /api/account?action=new-scene,
 * repaint, use-scene, delete-pictures, collect-pictures, draw; migration 0093).
 * Order inside every paying route: 400, 403, 409 (off), 404/422 (nothing to
 * do), 429, then the AI. A unit is taken only for a tap that will paint.
 */
const RECIPE = '11111111-1111-4111-8111-111111111111';
const SCENE = '22222222-2222-4222-8222-222222222222';
const OTHER_SCENE = '22222222-2222-4222-8222-333333333333';
const PIC = '33333333-3333-4333-8333-333333333333';
const PIC2 = '33333333-3333-4333-8333-444444444444';

type Row = Record<string, unknown>;
const h = vi.hoisted(() => ({
  userId: vi.fn<() => Promise<string | null>>(),
  canRead: vi.fn<() => Promise<boolean>>(),
  owns: vi.fn<() => Promise<boolean>>(),
  admin: vi.fn<() => Promise<boolean>>(),
  model: vi.fn<() => Promise<string | null>>(),
  allowed: vi.fn<(bucket: string, limit?: number) => Promise<{ allowed: boolean; limit: number }>>(),
  paint: vi.fn<(supabase: unknown, input: Record<string, unknown>) => Promise<Row>>(),
  queue: vi.fn<(supabase: unknown, input: { styles: string[] }) => Promise<unknown>>(),
  collect: vi.fn<(supabase: unknown, input: Record<string, unknown>) => Promise<unknown>>(),
  writeScene: vi.fn<(supabase: unknown, input: Record<string, unknown>) => Promise<Row>>(),
  removeFiles: vi.fn<(supabase: unknown, paths: string[]) => Promise<string[]>>(),
  views: new Map<string, unknown>(),
  inUse: [] as Row[],
  db: {} as Record<string, Row[]>,
}));

function builder(table: string) {
  const filters: ((r: Row) => boolean)[] = [];
  let op: 'select' | 'insert' | 'update' | 'delete' | 'upsert' = 'select';
  let payload: Row | Row[] = {};
  const rows = () => (h.db[table] ??= []);
  const run = () => {
    const hit = rows().filter((r) => filters.every((f) => f(r)));
    if (op === 'insert') {
      const added = (Array.isArray(payload) ? payload : [payload]).map((p, i) => ({ id: `${table}-${rows().length + i}`, ...p }));
      rows().push(...added);
      return added;
    }
    if (op === 'upsert') {
      const p = payload as Row;
      const found = rows().find((r) => r.user_id === p.user_id && r.recipe_id === p.recipe_id);
      if (found) Object.assign(found, p); else rows().push(p);
      return [p];
    }
    if (op === 'update') { hit.forEach((r) => Object.assign(r, payload)); return hit; }
    if (op === 'delete') { h.db[table] = rows().filter((r) => !hit.includes(r)); return hit; }
    return hit;
  };
  const q: Record<string, unknown> = {
    select: () => q,
    insert: (p: Row | Row[]) => { op = 'insert'; payload = p; return q; },
    update: (p: Row) => { op = 'update'; payload = p; return q; },
    upsert: (p: Row) => { op = 'upsert'; payload = p; return q; },
    delete: () => { op = 'delete'; return q; },
    eq: (k: string, v: unknown) => { filters.push((r) => r[k] === v); return q; },
    in: (k: string, v: unknown[]) => { filters.push((r) => v.includes(r[k])); return q; },
    is: (k: string, v: unknown) => { filters.push((r) => (r[k] ?? null) === v); return q; },
    lt: () => q,
    limit: () => q,
    maybeSingle: async () => ({ data: run()[0] ?? null, error: null }),
    single: async () => ({ data: run()[0] ?? null, error: null }),
    then: (resolve: (v: unknown) => unknown) => resolve({ data: run(), error: null }),
  };
  return q;
}
const fake = {
  from: (table: string) => builder(table),
  rpc: async (name: string, args: Record<string, string>) => {
    if (name === 'picture_view') return { data: h.views.get(args.p_viewer) ?? null, error: null };
    if (name === 'pictures_in_use') return { data: h.inUse, error: null };
    return { data: null, error: { message: `unexpected rpc ${name}` } };
  },
};

vi.mock('./_lib/supabase.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./_lib/supabase.js')>()),
  getUserId: () => h.userId(),
  userCanReadRecipe: () => h.canRead(),
  userOwnsRecipe: () => h.owns(),
  isAdminUser: () => h.admin(),
  getServerSupabase: () => fake,
}));
vi.mock('./_lib/sketch.js', () => ({ readSketchModel: () => h.model(), saveSketchModel: vi.fn(), readSketchStyle: vi.fn(), saveSketchStyle: vi.fn() }));
vi.mock('./_lib/painting.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./_lib/painting.js')>()),
  firstScene: vi.fn(),
  paintNow: (s: unknown, input: Record<string, unknown>) => h.paint(s, input),
}));
vi.mock('./_lib/pictureBatch.js', () => ({
  queueStyles: (s: unknown, input: { styles: string[] }) => h.queue(s, input),
  collectBatches: (s: unknown, input: Record<string, unknown>) => h.collect(s, input),
}));
vi.mock('./_lib/scenes.js', () => ({ writeScene: (s: unknown, input: Record<string, unknown>) => h.writeScene(s, input) }));
vi.mock('./_lib/recipeFiles.js', () => ({
  deleteRecipeAndFiles: vi.fn(),
  removeUnusedFiles: (s: unknown, paths: string[]) => h.removeFiles(s, paths),
}));
vi.mock('./_lib/rateLimit.js', () => ({
  checkRateLimit: (_s: unknown, _u: string, opts?: { endpoint?: string; limit?: number }) => h.allowed(opts?.endpoint ?? 'ai', opts?.limit),
}));
vi.mock('./_lib/sentry.js', () => ({ captureException: vi.fn() }));

import handler from './account';
import { ONCE_PER_SCENE, EARLIER_SCENE } from './_lib/pictureActions';
import { PICTURE_STYLES } from '../shared/sketchPrompt';

function call(action: string, body: unknown) {
  const res = {
    statusCode: 0,
    body: undefined as unknown,
    setHeader: vi.fn(),
    status(code: number) { this.statusCode = code; return this; },
    json(payload: unknown) { this.body = payload; return this; },
    end() { return this; },
  };
  const req = { method: 'POST', query: { action }, headers: { authorization: 'Bearer t' }, body };
  return handler(req as unknown as VercelRequest, res as unknown as VercelResponse).then(() => res);
}

const FOREIGN_SCENE = '22222222-2222-4222-8222-555555555555';
const scene = (id = SCENE, direction = 'from above') => ({ id, recipe_id: RECIPE, scene: 'on a table', direction, kind: 'scene' });
const picture = (style: string, id = `p-${style}`) => ({ id, scene_id: SCENE, style, storage_path: `sketches/${id}.png`, url: `https://x/${id}.png` });
const ALL = ['baroque', 'impressionism', 'cezanne', 'cubism', 'pop', 'modern', 'surprise'];
/** Which counters were asked, in order: 'sketch' is the day's paintings, 'ai' the general allowance. */
const buckets = () => h.allowed.mock.calls.map(([bucket]) => bucket);
const refuse = (refused: string) => h.allowed.mockImplementation(async (bucket) => ({ allowed: bucket !== refused, limit: bucket === 'sketch' ? 20 : 100 }));
const view = (extra: Row = {}) => ({ scene_id: SCENE, wanted_style: 'baroque', picture_id: PIC, shown: { baroque: PIC }, ...extra });

beforeEach(() => {
  vi.clearAllMocks();
  h.views.clear();
  h.inUse = [];
  h.db = {
    recipes: [{ id: RECIPE, user_id: 'me', title: 'Soup', dish_look: 'A bowl of soup', sketch_ingredients: null, tags: ['Soup'], image_url: 'https://x/cover.jpg', sketch_url: null }],
    recipe_scenes: [scene(), { ...scene(FOREIGN_SCENE), recipe_id: '99999999-9999-4999-8999-999999999999' }],
    scene_pictures: [],
    picture_jobs: [],
    recipe_picture_choices: [],
  };
  h.userId.mockResolvedValue('me');
  h.canRead.mockResolvedValue(true);
  h.owns.mockResolvedValue(true);
  h.admin.mockResolvedValue(false);
  h.model.mockResolvedValue('image-model');
  h.allowed.mockResolvedValue({ allowed: true, limit: 100 });
  h.paint.mockImplementation(async (_s, input) => ({ id: 'new-pic', url: 'https://x/new.png', scene_id: (input.scene as Row).id, style: input.style, storage_path: 'sketches/new.png' }));
  h.queue.mockResolvedValue({ batchName: 'b', queued: 1 });
  h.collect.mockResolvedValue({ done: 1, failed: 0, waiting: 0 });
  h.writeScene.mockResolvedValue({ scene: 'a new scene', title_en: 'T', title_de: 'T', direction: 'from the side' });
  h.removeFiles.mockImplementation(async (_s, paths) => paths);
  h.views.set('me', view());
  h.views.set('owner', view());
});

describe('POST /api/account?action=new-scene', () => {
  it('lets a connected reader paint, takes one painting and one unit, paints their style now and queues the rest', async () => {
    const res = await call('new-scene', { recipeId: RECIPE });
    expect(res.statusCode).toBe(200);
    expect(buckets()).toEqual(['sketch', 'ai']);
    expect(h.allowed).toHaveBeenCalledWith('sketch', 20);
    expect(h.paint).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ style: 'baroque', userId: 'me', chooseFor: 'me', model: 'image-model' }));
    expect(h.queue).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ styles: ALL.filter((s) => s !== 'baroque') }));
    expect(res.body).toEqual({ view: view() });
    // created by the caller, and different from the scene they see now
    expect(h.writeScene).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ avoid: 'from above', userId: 'me', tags: ['Soup'] }));
    expect(h.db.recipe_scenes.at(-1)).toMatchObject({ created_by: 'me', direction: 'from the side' });
  });

  it('never writes the recipe\'s own sketch_url: every reader takes the painting from the scenes', async () => {
    await call('new-scene', { recipeId: RECIPE });
    expect(h.db.recipes[0].sketch_url).toBeNull();
    // A connected account's picture neither.
    h.db.recipes[0].user_id = 'owner';
    expect((await call('new-scene', { recipeId: RECIPE })).statusCode).toBe(200);
    expect(h.db.recipes[0].sketch_url).toBeNull();
  });

  it('answers 500, not "could not be created", when only reading the answer fails after the picture exists', async () => {
    const real = fake.rpc;
    // the first rpc is the view read before painting; the second reads the answer
    let calls = 0;
    fake.rpc = async (name, args) => (++calls === 2 ? { data: null, error: { message: 'down' } } : real(name, args));
    const res = await call('new-scene', { recipeId: RECIPE });
    fake.rpc = real;
    expect(res.statusCode).toBe(500);
    expect(h.paint).toHaveBeenCalled();
    expect(h.db.recipe_scenes.length).toBe(3);
  });

  it('refuses a stranger before anything is spent', async () => {
    h.canRead.mockResolvedValueOnce(false);
    expect((await call('new-scene', { recipeId: RECIPE })).statusCode).toBe(403);
    h.userId.mockResolvedValueOnce(null);
    expect((await call('new-scene', { recipeId: RECIPE })).statusCode).toBe(401);
    expect((await call('new-scene', { recipeId: 'nope' })).statusCode).toBe(400);
    expect(h.allowed).not.toHaveBeenCalled();
    expect(h.paint).not.toHaveBeenCalled();
  });

  it('does nothing while pictures are off, and takes no unit for a recipe with no look of the dish', async () => {
    h.model.mockResolvedValueOnce(null);
    expect((await call('new-scene', { recipeId: RECIPE })).statusCode).toBe(409);
    h.db.recipes[0].dish_look = null;
    expect((await call('new-scene', { recipeId: RECIPE })).statusCode).toBe(422);
    expect(h.allowed).not.toHaveBeenCalled();
  });

  it('stops at an used-up allowance without calling the AI', async () => {
    refuse('ai');
    const res = await call('new-scene', { recipeId: RECIPE });
    expect(res.statusCode).toBe(429);
    expect(h.writeScene).not.toHaveBeenCalled();
    expect(h.paint).not.toHaveBeenCalled();
  });

  it('stops at the day\'s 20 paintings in words, before the allowance is touched or the AI called', async () => {
    refuse('sketch');
    const res = await call('new-scene', { recipeId: RECIPE });
    expect(res.statusCode).toBe(429);
    expect(res.body).toEqual({ error: 'You have had 20 pictures painted today, the most for one day. More tomorrow.' });
    expect(buckets()).toEqual(['sketch']);
    expect(h.writeScene).not.toHaveBeenCalled();
    expect(h.paint).not.toHaveBeenCalled();
  });

  it('deletes the empty scene and says in words when the first picture fails', async () => {
    h.paint.mockRejectedValueOnce(new Error('billing'));
    const res = await call('new-scene', { recipeId: RECIPE });
    expect(res.statusCode).toBe(502);
    expect(res.body).toEqual({ error: 'The picture could not be created. The recipe stays as it was.' });
    expect(h.db.recipe_scenes.map((s) => s.id)).toEqual([SCENE, FOREIGN_SCENE]);
    expect(h.queue).not.toHaveBeenCalled();
  });
});

describe('POST /api/account?action=draw (a browser on the previous build)', () => {
  it('answers the painted picture and the recipe\'s real cover, never null by default', async () => {
    const res = await call('draw', { recipeId: RECIPE });
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ sketch_url: 'https://x/new.png', image_url: 'https://x/cover.jpg', view: view() });
  });

  it('keeps the cover of a recipe whose cover is not the dish', async () => {
    h.db.recipes[0].cover_shows_dish = false;
    const res = await call('draw', { recipeId: RECIPE });
    expect((res.body as Row).image_url).toBe('https://x/cover.jpg');
  });
});

describe('POST /api/account?action=repaint', () => {
  const body = { recipeId: RECIPE, sceneId: SCENE, style: 'baroque' };

  it('rejects a variant that does not belong to the style, before anything else', async () => {
    const res = await call('repaint', { ...body, variant: 'sculpture' });
    expect(res.statusCode).toBe(400);
    expect(h.canRead).not.toHaveBeenCalled();
    expect(h.allowed).not.toHaveBeenCalled();
  });

  it('paints the style now for the caller with one painting and one unit, and they pick the new picture', async () => {
    const res = await call('repaint', { ...body, style: 'pop', variant: 'sculpture' });
    expect(res.statusCode).toBe(200);
    expect(buckets()).toEqual(['sketch', 'ai']);
    expect(h.paint).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ style: 'pop', variant: 'sculpture', userId: 'me', chooseFor: 'me', pick: true }));
  });

  it('answers 404 for a scene of another recipe, with no unit taken', async () => {
    expect((await call('repaint', { ...body, sceneId: FOREIGN_SCENE })).statusCode).toBe(404);
    h.canRead.mockResolvedValueOnce(false);
    expect((await call('repaint', body)).statusCode).toBe(403);
    expect(h.allowed).not.toHaveBeenCalled();
  });

  it('stops at the day\'s 20 paintings without painting', async () => {
    refuse('sketch');
    const res = await call('repaint', body);
    expect(res.statusCode).toBe(429);
    expect(buckets()).toEqual(['sketch']);
    expect(h.paint).not.toHaveBeenCalled();
  });

  it('says 502 when the paint fails', async () => {
    h.paint.mockRejectedValueOnce(new Error('x'));
    expect((await call('repaint', body)).statusCode).toBe(502);
  });

  it('repainting a style the scene has, without variants, is refused with 409 and ONCE_PER_SCENE', async () => {
    h.db.scene_pictures = [picture('baroque')];
    const res = await call('repaint', body);
    expect(res.statusCode).toBe(409);
    expect((res.body as { error: string }).error).toBe(ONCE_PER_SCENE);
    expect(h.allowed).not.toHaveBeenCalled();
    expect(h.paint).not.toHaveBeenCalled();
  });

  it('painting a style the scene lacks paints it and chooses it for the person', async () => {
    h.db.scene_pictures = [picture('cezanne')];
    const res = await call('repaint', body);
    expect(res.statusCode).toBe(200);
    expect(h.paint).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ style: 'baroque', chooseFor: 'me', pick: true }));
  });

  it('painting a missing Pop Art variant paints it; a variant already painted is refused with 409', async () => {
    h.db.scene_pictures = [{ ...picture('pop'), variant: 'sculpture' }];
    const painted = await call('repaint', { ...body, style: 'pop', variant: 'sculpture' });
    expect(painted.statusCode).toBe(409);
    expect((painted.body as { error: string }).error).toBe(ONCE_PER_SCENE);
    expect(h.paint).not.toHaveBeenCalled();
    const other = PICTURE_STYLES.find((st) => st.id === 'pop')!.variants!.map((v) => v.id).find((v) => v !== 'sculpture')!;
    const res = await call('repaint', { ...body, style: 'pop', variant: other });
    expect(res.statusCode).toBe(200);
    expect(h.paint).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ style: 'pop', variant: other }));
  });

  it('New idea on Creative paints even when the scene has Creative pictures', async () => {
    h.db.scene_pictures = [picture('surprise')];
    const res = await call('repaint', { ...body, style: 'surprise' });
    expect(res.statusCode).toBe(200);
    expect(h.paint).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ style: 'surprise' }));
  });

  it('an earlier scene refuses any painting with 422 and EARLIER_SCENE, before taking a unit', async () => {
    h.db.recipe_scenes = [{ ...scene(), kind: 'legacy' }];
    h.db.scene_pictures = [picture('baroque')];
    for (const style of ['baroque', 'surprise', 'cezanne']) {
      const res = await call('repaint', { ...body, style });
      expect(res.statusCode).toBe(422);
      expect((res.body as { error: string }).error).toBe(EARLIER_SCENE);
    }
    expect(h.allowed).not.toHaveBeenCalled();
    expect(h.paint).not.toHaveBeenCalled();
  });
});

describe('POST /api/account?action=use-scene', () => {
  const body = { recipeId: RECIPE, sceneId: SCENE };
  const complete = () => { h.db.scene_pictures = ALL.map((s) => picture(s)); };

  it('on a complete scene sets the choice with no AI call and no unit', async () => {
    complete();
    const res = await call('use-scene', body);
    expect(res.statusCode).toBe(200);
    expect(h.allowed).not.toHaveBeenCalled();
    expect(h.paint).not.toHaveBeenCalled();
    expect(h.queue).not.toHaveBeenCalled();
    expect(h.db.recipe_picture_choices).toEqual([{ user_id: 'me', recipe_id: RECIPE, scene_id: SCENE }]);
  });

  it('choosing a scene that lacks the wanted style paints nothing and shows a style it has', async () => {
    h.db.scene_pictures = [picture('cezanne')];
    h.views.set('me', view({ style: 'cezanne', wanted_style: 'baroque' }));
    const res = await call('use-scene', body);
    expect(res.statusCode).toBe(200);
    expect(h.paint).not.toHaveBeenCalled();
    expect(buckets()).toEqual(['ai']);
    expect((res.body as { view: { style: string } }).view.style).toBe('cezanne');
    expect(h.db.recipe_picture_choices).toHaveLength(1);
  });

  it('choosing an earlier scene queues nothing and takes no unit', async () => {
    h.db.recipe_scenes = [{ ...scene(), kind: 'legacy' }];
    h.db.scene_pictures = [picture('marker')];
    const res = await call('use-scene', body);
    expect(res.statusCode).toBe(200);
    expect(h.allowed).not.toHaveBeenCalled();
    expect(h.queue).not.toHaveBeenCalled();
    expect(h.paint).not.toHaveBeenCalled();
    expect(h.db.recipe_picture_choices).toHaveLength(1);
  });

  it('choosing a scene of today\'s kind that lacks styles queues them and takes one unit', async () => {
    h.db.scene_pictures = [picture('cezanne')];
    const res = await call('use-scene', body);
    expect(res.statusCode).toBe(200);
    expect(buckets()).toEqual(['ai']);
    expect(h.queue).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ styles: ALL.filter((s) => s !== 'cezanne') }));
  });

  it('choosing a scene still works with pictures off or the allowance used up, and queues nothing', async () => {
    h.db.scene_pictures = [picture('cezanne')];
    h.model.mockResolvedValueOnce(null);
    expect((await call('use-scene', body)).statusCode).toBe(200);
    h.db.recipe_picture_choices = [];
    h.db.recipes[0].dish_look = '';
    expect((await call('use-scene', body)).statusCode).toBe(200);
    h.db.recipes[0].dish_look = 'A bowl of soup';
    h.db.recipe_picture_choices = [];
    refuse('ai');
    expect((await call('use-scene', body)).statusCode).toBe(200);
    expect(h.queue).not.toHaveBeenCalled();
    expect(h.paint).not.toHaveBeenCalled();
    expect(h.db.recipe_picture_choices).toHaveLength(1);
  });

  it('a scene that has the wanted style and only queues the others takes a unit but none of the day\'s paintings', async () => {
    h.db.scene_pictures = [picture('baroque')];
    refuse('sketch');
    const res = await call('use-scene', body);
    expect(res.statusCode).toBe(200);
    expect(buckets()).toEqual(['ai']);
    expect(h.paint).not.toHaveBeenCalled();
    expect(h.queue).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ styles: ALL.filter((s) => s !== 'baroque') }));
  });

  it('does not send a style again that a waiting job already has', async () => {
    h.db.scene_pictures = ALL.filter((s) => s !== 'cubism' && s !== 'pop').map((s) => picture(s));
    h.db.picture_jobs = [{ scene_id: SCENE, style: 'cubism', status: 'waiting' }];
    await call('use-scene', body);
    expect(h.queue).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ styles: ['pop'] }));
  });

  it('sends no new job beside a failed one still to be sent again, and one for a style tried three times', async () => {
    h.db.scene_pictures = ALL.filter((s) => s !== 'cubism' && s !== 'pop' && s !== 'modern').map((s) => picture(s));
    h.db.picture_jobs = [
      { scene_id: SCENE, style: 'cubism', status: 'failed', tries: 1 },
      { scene_id: SCENE, style: 'pop', status: 'failed', tries: 3 },
    ];
    await call('use-scene', body);
    expect(h.queue).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ styles: ['pop', 'modern'] }));
  });

  it('a scene whose only lacking style has a failed job still to be sent again costs nothing', async () => {
    h.db.scene_pictures = ALL.filter((s) => s !== 'cubism').map((s) => picture(s));
    h.db.picture_jobs = [{ scene_id: SCENE, style: 'cubism', status: 'failed', tries: 2 }];
    await call('use-scene', body);
    expect(h.allowed).not.toHaveBeenCalled();
    expect(h.queue).not.toHaveBeenCalled();
  });

  it('a scene whose styles are all there or waiting costs nothing', async () => {
    h.db.scene_pictures = ALL.filter((s) => s !== 'cubism').map((s) => picture(s));
    h.db.picture_jobs = [{ scene_id: SCENE, style: 'cubism', status: 'waiting' }];
    await call('use-scene', body);
    expect(h.allowed).not.toHaveBeenCalled();
    expect(h.queue).not.toHaveBeenCalled();
  });

  it('takes no unit for a scene of another recipe or one without a picture', async () => {
    expect((await call('use-scene', { ...body, sceneId: FOREIGN_SCENE })).statusCode).toBe(404);
    expect((await call('use-scene', body)).statusCode).toBe(422);
    h.db.scene_pictures = [picture('cezanne')];
    h.canRead.mockResolvedValueOnce(false);
    expect((await call('use-scene', body)).statusCode).toBe(403);
    expect(h.allowed).not.toHaveBeenCalled();
  });
});

describe('POST /api/account?action=delete-pictures', () => {
  beforeEach(() => {
    h.db.scene_pictures = [picture('baroque', PIC), picture('cubism', PIC2)];
    h.views.set('me', view({ scene_id: OTHER_SCENE, picture_id: 'elsewhere', shown: {} }));
  });

  it('is for the owner only', async () => {
    h.owns.mockResolvedValueOnce(false);
    expect((await call('delete-pictures', { recipeId: RECIPE, sceneId: SCENE, pictureId: PIC2 })).statusCode).toBe(403);
    expect(h.removeFiles).not.toHaveBeenCalled();
  });

  it('lets the owner undo a mistaken Create a picture on a recipe whose photo shows the dish', async () => {
    h.views.set('me', view({ painting_over_photo: null }));
    h.db.recipes[0].cover_shows_dish = true;
    const res = await call('delete-pictures', { recipeId: RECIPE, sceneId: SCENE });
    expect(res.statusCode).toBe(200);
    expect(h.db.recipe_scenes.map((x) => x.id)).toEqual([FOREIGN_SCENE]);
    // but a painting the owner put over the photo is what they see
    h.db.recipe_scenes.push(scene());
    h.views.set('me', view({ painting_over_photo: true }));
    expect((await call('delete-pictures', { recipeId: RECIPE, sceneId: SCENE })).statusCode).toBe(409);
  });

  it('refuses what the owner sees, telling it apart from what someone else sees', async () => {
    h.views.set('me', view());
    h.db.recipes[0].cover_shows_dish = false; // the painting is what the owner sees
    const own = await call('delete-pictures', { recipeId: RECIPE, sceneId: SCENE, pictureId: PIC });
    expect(own.statusCode).toBe(409);
    expect(own.body).toEqual({ error: 'This is what you see. Choose another one first.' });
    const ownScene = await call('delete-pictures', { recipeId: RECIPE, sceneId: SCENE });
    expect(ownScene.body).toEqual({ error: 'This is what you see. Choose another one first.' });
    expect(h.db.scene_pictures).toHaveLength(2);
    expect(h.removeFiles).not.toHaveBeenCalled();
  });

  it('refuses a picture a connected account shows, removing nothing', async () => {
    h.inUse = [{ scene_id: SCENE, picture_id: PIC2 }];
    const res = await call('delete-pictures', { recipeId: RECIPE, sceneId: SCENE, pictureId: PIC2 });
    expect(res.statusCode).toBe(409);
    expect(res.body).toEqual({ error: 'Someone else shows this.' });
    const whole = await call('delete-pictures', { recipeId: RECIPE, sceneId: SCENE });
    expect(whole.body).toEqual({ error: 'Someone else shows this.' });
    expect(h.db.scene_pictures).toHaveLength(2);
    expect(h.db.recipe_scenes).toHaveLength(2);
    expect(h.removeFiles).not.toHaveBeenCalled();
  });

  it('removes an unseen picture, its row and then its file, and keeps the scene', async () => {
    const res = await call('delete-pictures', { recipeId: RECIPE, sceneId: SCENE, pictureId: PIC2 });
    expect(res.statusCode).toBe(200);
    expect(h.db.scene_pictures.map((p) => p.id)).toEqual([PIC]);
    expect(h.removeFiles).toHaveBeenCalledWith(expect.anything(), [`sketches/${PIC2}.png`]);
    expect(h.db.recipe_scenes).toHaveLength(2);
  });

  it('removes an unseen scene with the files of all its pictures', async () => {
    const res = await call('delete-pictures', { recipeId: RECIPE, sceneId: SCENE });
    expect(res.statusCode).toBe(200);
    expect(h.db.recipe_scenes.map((x) => x.id)).toEqual([FOREIGN_SCENE]);
    expect(h.removeFiles).toHaveBeenCalledWith(expect.anything(), [`sketches/${PIC}.png`, `sketches/${PIC2}.png`]);
  });
});

describe('POST /api/account?action=collect-pictures', () => {
  it('collects one recipe for any reader, with no unit', async () => {
    const res = await call('collect-pictures', { recipeId: RECIPE });
    expect(res.statusCode).toBe(200);
    expect(h.collect).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ recipeId: RECIPE }));
    expect(h.allowed).not.toHaveBeenCalled();
    h.canRead.mockResolvedValueOnce(false);
    expect((await call('collect-pictures', { recipeId: RECIPE })).statusCode).toBe(403);
  });

  it('collects everything only for the admin', async () => {
    expect((await call('collect-pictures', {})).statusCode).toBe(403);
    h.admin.mockResolvedValueOnce(true);
    const res = await call('collect-pictures', {});
    expect(res.statusCode).toBe(200);
    expect(h.collect).toHaveBeenCalledWith(expect.anything(), expect.not.objectContaining({ recipeId: expect.anything() }));
  });
});
