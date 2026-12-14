import type { Page, Route } from '@playwright/test';
import { PICTURE_STYLE_IDS, RANDOM_STYLE, hash, variantFor, type PictureStyleId } from '../../../shared/sketchPrompt';

/**
 * Pictures of dishes for the mock backend (migration 0093): the scene tables,
 * the two choice tables, `my_picture_view` and the person's routes behind
 * /api/account. The tables remember what is written to them, so a choice made
 * on screen comes back in the next read.
 *
 * `my_picture_view` is answered by a few lines rather than the database's
 * rules: the viewer's chosen scene, else the newest scene the owner or the
 * server made; the wanted style if the scene has it, else Post-Impressionism,
 * else its oldest picture; the viewer's chosen picture of a style, else the
 * oldest. Only what the specs need: owners' choices, read by everyone else in
 * the real function, are left out. Random (migration 0095) draws the viewer's
 * own style per recipe from their seed by `randomStyleFor`, not by the
 * database's hash.
 *
 * Repaint refuses what the server refuses (api/_lib/pictureActions.ts): any
 * painting on an earlier scene (422), and a style, or a variant of it, the
 * scene already has (409), except Creative, which always paints a new idea.
 * Choosing a scene paints nothing, as there: a scene of today's kind has the
 * styles it lacks ordered in Batch mode (they join `waiting`), an earlier
 * scene nothing.
 */

export interface MockScene {
  id: string;
  recipe_id: string;
  title_en: string;
  title_de: string;
  kind?: 'scene' | 'legacy';
  created_at: string;
  /** Who made it; null: the server (counts as the owner's). */
  created_by?: string | null;
}

export interface MockPicture {
  id: string;
  scene_id: string;
  style: string;
  variant?: string | null;
  url: string;
  created_at: string;
  created_by?: string | null;
}

export interface PictureFixture {
  /** Who owns recipe-a; the person signed in when left out. */
  owner?: string;
  /** Fields of recipe-a as stored (image_url, cover_shows_dish…). */
  recipe?: Record<string, unknown>;
  /** The viewer's own style; Post-Impressionism when left out. */
  ownStyle?: string;
  /** What the viewer's own settings row holds (null: none chosen); the admin's default stands in. */
  ownSketchStyle?: string | null;
  /** The viewer's sketch_seed, which Random deals the styles by (null: never shuffled). */
  ownSeed?: number | null;
  /** The admin's default style (settings row 1); Post-Impressionism when left out. */
  adminStyle?: string;
  /** Recipes the viewer shows in another style, by recipe id. */
  otherStyles?: Record<string, string>;
  /** More recipes beside the two of the mock backend (no pictures of their own). */
  moreRecipes?: Record<string, unknown>[];
  scenes?: MockScene[];
  pictures?: MockPicture[];
  /** Styles handed to a batch and not collected yet. */
  waiting?: { scene_id: string; style: string }[];
  /** Picture or scene ids someone else shows: deleting them is refused. */
  shownElsewhere?: string[];
  /** Whether the admin has switched pictures on (an image model chosen). */
  drawingOn?: boolean;
  /** Connected accounts, by the name the viewer gave them. */
  people?: { id: string; name: string; email: string }[];
  /** An action answered with this status and error instead. */
  refuse?: Partial<Record<PictureAction, { status: number; error: string }>>;
}

const ACTIONS = ['new-scene', 'repaint', 'use-scene', 'delete-pictures', 'collect-pictures'] as const;
export type PictureAction = typeof ACTIONS[number];

interface RecipeChoice { user_id: string; recipe_id: string; scene_id?: string | null; style?: string | null; painting_over_photo?: boolean | null; photo_url?: string | null }
interface SceneChoice { user_id: string; scene_id: string; style: string; picture_id: string }

export interface MockPictures {
  scenes: MockScene[];
  pictures: MockPicture[];
  waiting: { scene_id: string; style: string }[];
  recipeChoices: RecipeChoice[];
  sceneChoices: SceneChoice[];
  /** Every call to a picture route, in order. */
  requests: { action: string; body: Record<string, unknown> }[];
  /** Every write to a choice table, in order. */
  writes: { table: string; row: Record<string, unknown> }[];
  /** Every write to the viewer's own settings row, in order (a save's upsert, Shuffle again's update). */
  settingsWrites: Record<string, unknown>[];
  /** Painting routes wait until release() is called. */
  hold(): void;
  release(): void;
}

const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

const byTime = (a: { created_at: string; id: string }, b: { created_at: string; id: string }) =>
  a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id);

/** `eq.x` → x, `in.(a,b)` → [a, b]. */
function filterValue(url: URL, column: string): string | null {
  return url.searchParams.get(column)?.replace(/^eq\./, '') ?? null;
}
function filterList(url: URL, column: string): string[] {
  const raw = url.searchParams.get(column);
  const match = raw?.match(/^in\.\((.*)\)$/);
  return match ? match[1].split(',').map((v) => v.replace(/^"|"$/g, '')) : [];
}

/** The style Random gives a recipe for a seed: one of the seven, Creative included. */
export function randomStyleFor(recipeId: string, seed: number | null | undefined): PictureStyleId {
  return PICTURE_STYLE_IDS[hash(`${recipeId}:${seed ?? 0}`) % PICTURE_STYLE_IDS.length];
}

export async function installPictures(page: Page, viewer: string, recipes: Record<string, unknown>[], fixture: PictureFixture): Promise<MockPictures> {
  const owner = fixture.owner ?? viewer;
  let gate: Promise<void> | null = null;
  let open: () => void = () => {};
  const state: MockPictures = {
    scenes: [...(fixture.scenes ?? [])],
    pictures: [...(fixture.pictures ?? [])],
    waiting: [...(fixture.waiting ?? [])],
    recipeChoices: Object.entries(fixture.otherStyles ?? {}).map(([recipe_id, style]) => ({ user_id: viewer, recipe_id, style })),
    sceneChoices: [],
    requests: [],
    writes: [],
    settingsWrites: [],
    hold() { gate = new Promise((resolve) => { open = resolve; }); },
    release() { open(); gate = null; },
  };
  let made = 0;
  // The viewer's own settings row: what they saved, else the admin's default.
  let ownSketchStyle: string | null = fixture.ownSketchStyle ?? fixture.ownStyle ?? null;
  let ownSeed: number | null = fixture.ownSeed ?? null;

  function viewFor(recipeId: string) {
    const setting = ownSketchStyle ?? fixture.ownStyle ?? fixture.adminStyle ?? 'cezanne';
    const random = setting === RANDOM_STYLE;
    const own = random ? randomStyleFor(recipeId, ownSeed) : setting;
    const mine = state.recipeChoices.find((c) => c.recipe_id === recipeId && c.user_id === viewer);
    const recipeStyle = mine?.style ?? null;
    const wanted = recipeStyle ?? own;
    const painted = state.scenes.filter((s) => s.recipe_id === recipeId && state.pictures.some((p) => p.scene_id === s.id));
    const scene = painted.find((s) => s.id === mine?.scene_id)
      ?? painted.filter((s) => !s.created_by || s.created_by === owner).sort(byTime).at(-1)
      ?? null;
    const none = {
      scene_id: null, style: null, wanted_style: wanted, own_style: own, random_style: random, recipe_style: recipeStyle,
      picture_id: null, url: null, variant: null, shown: {}, painting_over_photo: mine?.painting_over_photo ?? null, photo_url: mine?.photo_url ?? null,
      owner_painting_over_photo: viewer === owner ? mine?.painting_over_photo ?? null : null,
    };
    if (!scene) return none;
    const pictures = state.pictures.filter((p) => p.scene_id === scene.id).sort(byTime);
    const styles = [...new Set(pictures.map((p) => p.style))];
    const style = [wanted, 'cezanne'].find((s) => styles.includes(s)) ?? pictures[0].style;
    const shown = Object.fromEntries(styles.map((s) => [
      s,
      state.sceneChoices.find((c) => c.user_id === viewer && c.scene_id === scene.id && c.style === s)?.picture_id
        ?? pictures.find((p) => p.style === s)!.id,
    ]));
    const picture = pictures.find((p) => p.id === shown[style])!;
    return { ...none, scene_id: scene.id, style, picture_id: picture.id, url: picture.url, variant: picture.variant ?? null, shown };
  }

  function chooseScene(recipeId: string, sceneId: string) {
    const row = state.recipeChoices.find((c) => c.recipe_id === recipeId && c.user_id === viewer);
    if (row) row.scene_id = sceneId;
    else state.recipeChoices.push({ user_id: viewer, recipe_id: recipeId, scene_id: sceneId });
  }

  const now = () => new Date(Date.UTC(2026, 11, 13, 12, made)).toISOString();

  // Recipe rows carry the viewer's painting, as the computed fields do.
  await page.route((url) => url.pathname.endsWith('/rest/v1/recipes'), (route) => {
    if (route.request().method() !== 'GET') return json(route, [{ id: 'recipe-a' }]);
    const wanted = filterList(new URL(route.request().url()), 'id');
    const rows = [...recipes, ...(fixture.moreRecipes ?? [])]
      .filter((r) => !wanted.length || wanted.includes(String(r.id)))
      .map((r) => {
        if (r.id !== 'recipe-a') return r;
        const view = viewFor(String(r.id));
        return { ...r, user_id: owner, ...fixture.recipe, painting: view.url, painting_over_photo: view.painting_over_photo, cover_photo: view.photo_url };
      });
    return json(route, rows);
  });

  await page.route((url) => url.pathname.endsWith('/rest/v1/rpc/my_picture_view'), (route) => {
    const { p_recipe } = route.request().postDataJSON() as { p_recipe: string };
    return json(route, viewFor(p_recipe));
  });

  await page.route((url) => url.pathname.endsWith('/rest/v1/recipe_scenes'), (route) => {
    const url = new URL(route.request().url());
    const recipeId = filterValue(url, 'recipe_id');
    const rows = state.scenes
      .filter((s) => !recipeId || s.recipe_id === recipeId)
      .sort(byTime).reverse()
      .map((s) => ({
        kind: 'scene', created_by: null, ...s,
        scene_pictures: state.pictures.filter((p) => p.scene_id === s.id).sort(byTime).map((p) => ({ variant: null, created_by: null, ...p })),
      }));
    return json(route, rows);
  });

  await page.route((url) => url.pathname.endsWith('/rest/v1/picture_jobs'), (route) => {
    const ids = filterList(new URL(route.request().url()), 'scene_id');
    return json(route, state.waiting.filter((j) => ids.includes(j.scene_id)));
  });

  // The choice tables: upserts, answered with the row as stored.
  await page.route((url) => /\/rest\/v1\/(recipe|scene)_picture_choices$/.test(url.pathname), (route) => {
    const table = new URL(route.request().url()).pathname.split('/').at(-1)!;
    if (route.request().method() === 'GET' && table === 'recipe_picture_choices') {
      return json(route, state.recipeChoices.filter((c) => c.user_id === viewer && c.style != null));
    }
    if (route.request().method() === 'PATCH' && table === 'recipe_picture_choices') {
      // style = null on the rows named by `recipe_id=in.(…)`; nothing else on the row changes.
      const ids = filterList(new URL(route.request().url()), 'recipe_id');
      const patch = route.request().postDataJSON() as Partial<RecipeChoice>;
      state.writes.push({ table, row: { recipe_ids: ids, ...patch } });
      const hit = state.recipeChoices.filter((c) => c.user_id === viewer && ids.includes(c.recipe_id));
      hit.forEach((c) => Object.assign(c, patch));
      return json(route, hit);
    }
    const body = route.request().postDataJSON() as Record<string, unknown> | Record<string, unknown>[];
    const rows = (Array.isArray(body) ? body : [body]).map((row) => {
      state.writes.push({ table, row });
      if (table === 'recipe_picture_choices') {
        const found = state.recipeChoices.find((c) => c.recipe_id === row.recipe_id && c.user_id === row.user_id);
        if (found) return Object.assign(found, row);
        const added = { ...row } as unknown as RecipeChoice;
        state.recipeChoices.push(added);
        return added;
      }
      const found = state.sceneChoices.find((c) => c.scene_id === row.scene_id && c.style === row.style && c.user_id === row.user_id);
      if (found) return Object.assign(found, row);
      const added = { ...row } as unknown as SceneChoice;
      state.sceneChoices.push(added);
      return added;
    });
    return json(route, rows, 201);
  });

  await page.route((url) => url.pathname.endsWith('/rest/v1/settings') && (url.searchParams.get('select') ?? '').includes('sketch_model'), (route) =>
    json(route, { sketch_model: fixture.drawingOn ? 'gemini-nano-banana-3' : null }));

  // The settings rows: the viewer's own (temperature unit, style) and the global one.
  await page.route((url) => url.pathname.endsWith('/rest/v1/settings'), (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if ((url.searchParams.get('select') ?? '').includes('sketch_model')) return route.fallback();
    if (request.method() === 'POST') {
      const row = request.postDataJSON() as Record<string, unknown>;
      state.settingsWrites.push(row);
      if ('sketch_style' in row) ownSketchStyle = (row.sketch_style as string | null) ?? null;
      if ('sketch_seed' in row) ownSeed = (row.sketch_seed as number | null) ?? null;
      return json(route, [row], 201);
    }
    if (request.method() === 'PATCH') {
      // Shuffle again: a new seed on the viewer's own row, answered with the row.
      const patch = request.postDataJSON() as Record<string, unknown>;
      state.settingsWrites.push(patch);
      if ('sketch_seed' in patch) ownSeed = (patch.sketch_seed as number | null) ?? null;
      return json(route, [{ user_id: viewer }]);
    }
    if (filterValue(url, 'id') === '1') {
      return json(route, { gemini_model: 'gemini-4-hydrogen', task_models: {}, sketch_style: fixture.adminStyle ?? 'cezanne' });
    }
    return json(route, { temperature_unit: 'C', sketch_style: ownSketchStyle });
  });

  if (fixture.people?.length) {
    const links = fixture.people.map((p, i) => ({
      id: `link-${i}`, requester_id: viewer, requester_email: 'test@example.com', addressee_id: p.id, addressee_email: p.email,
      requester_label: p.name, addressee_label: null, status: 'accepted', created_at: now(),
    }));
    await page.route('**/rest/v1/account_links**', (route) => json(route, links));
  }

  // The person's taps (Task 7's routes); every answer carries the view.
  await page.route((url) => url.pathname === '/api/account' && (ACTIONS as readonly string[]).includes(url.searchParams.get('action') ?? ''), async (route) => {
    const action = new URL(route.request().url()).searchParams.get('action') as PictureAction;
    const body = (route.request().postDataJSON() ?? {}) as Record<string, unknown>;
    state.requests.push({ action, body });
    const recipeId = String(body.recipeId ?? 'recipe-a');
    if (gate && action !== 'collect-pictures') await gate;
    const refused = fixture.refuse?.[action];
    if (refused) return json(route, { error: refused.error }, refused.status);

    if (action === 'new-scene') {
      made += 1;
      const id = `scene-new-${made}`;
      state.scenes.push({ id, recipe_id: recipeId, title_en: 'A new scene', title_de: 'Eine neue Szene', kind: 'scene', created_at: now(), created_by: viewer });
      state.pictures.push({ id: `p-new-${made}`, scene_id: id, style: fixture.ownStyle ?? 'cezanne', url: `https://pictures.test/p-new-${made}.svg`, created_at: now(), created_by: viewer });
      chooseScene(recipeId, id);
    } else if (action === 'repaint') {
      const sceneId = String(body.sceneId);
      const style = String(body.style);
      const variant = (body.variant as string | undefined) ?? variantFor(style as PictureStyleId, sceneId);
      if (state.scenes.find((s) => s.id === sceneId)?.kind === 'legacy') {
        return json(route, { error: 'An earlier picture cannot be painted in other styles. Make a new scene.' }, 422);
      }
      if (style !== 'surprise' && state.pictures.some((p) => p.scene_id === sceneId && p.style === style && (p.variant ?? null) === variant)) {
        return json(route, { error: 'This style is painted once per scene. A new scene paints it again.' }, 409);
      }
      made += 1;
      const picture = { id: `p-repaint-${made}`, scene_id: sceneId, style, variant, url: `https://pictures.test/p-repaint-${made}.svg`, created_at: now(), created_by: viewer };
      state.pictures.push(picture);
      const row = state.sceneChoices.find((c) => c.scene_id === picture.scene_id && c.style === picture.style);
      if (row) row.picture_id = picture.id;
      else state.sceneChoices.push({ user_id: viewer, scene_id: picture.scene_id, style: picture.style, picture_id: picture.id });
    } else if (action === 'use-scene') {
      const sceneId = String(body.sceneId);
      if (state.scenes.find((s) => s.id === sceneId)?.kind !== 'legacy') {
        for (const style of PICTURE_STYLE_IDS) {
          const has = state.pictures.some((p) => p.scene_id === sceneId && p.style === style);
          const ordered = state.waiting.some((j) => j.scene_id === sceneId && j.style === style);
          if (!has && !ordered) state.waiting.push({ scene_id: sceneId, style });
        }
      }
      chooseScene(recipeId, sceneId);
    } else if (action === 'delete-pictures') {
      const target = String(body.pictureId ?? body.sceneId);
      const view = viewFor(recipeId);
      if (fixture.shownElsewhere?.includes(target)) return json(route, { error: 'Someone else shows this.' }, 409);
      if (target === view.scene_id || Object.values(view.shown).includes(target)) return json(route, { error: 'This is what you see. Choose another one first.' }, 409);
      state.pictures = state.pictures.filter((p) => p.id !== target && p.scene_id !== target);
      state.scenes = state.scenes.filter((s) => s.id !== target);
    } else {
      return json(route, { done: 0, failed: 0, waiting: state.waiting.length, view: viewFor(recipeId) });
    }
    return json(route, { view: viewFor(recipeId) });
  });

  return state;
}
