import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';

vi.mock('./gemini.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('./gemini.js')>(),
  generateJson: vi.fn(),
}));
vi.mock('./supabase.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('./supabase.js')>(),
  getSettings: vi.fn(async () => ({
    gemini_model: 'claude-sonnet-5-5',
    task_models: { scene: 'claude-sonnet-5-5', surprise: 'claude-opus-5-5' },
    temperature_unit: 'C',
  })),
}));

import { generateJson } from './gemini.js';
import { MOMENTS, PLACES, VIEWPOINTS, dishKinds, pickCandidates, writeScene, writeSurprise } from './scenes';
import type { DishKind } from './scenes';
import { promptCatalog } from './promptCatalog';
import { sceneResultSchema, surpriseResultSchema } from './schemas';
import { PROMPT_LABELS } from '../../src/lib/promptLabels';

/** How many scenes the recipe has: what recipe_scenes answers to writeScene's count. */
let scenesSoFar = 0;
const supabase = {
  from: (table: string) => ({
    select: () => ({ eq: async () => (table === 'recipe_scenes' ? { count: scenesSoFar, error: null } : { data: null, error: null }) }),
  }),
} as unknown as SupabaseClient;
const generate = vi.mocked(generateJson);

const SCENE_ANSWER = {
  scene: 'Seen from above, a loaf of bread has just come out of the oven and cools on a windowsill, a cloth beside it.',
  title_en: 'Fresh from the oven on the windowsill',
  title_de: 'Frisch aus dem Ofen auf der Fensterbank',
};

/** The model's answer choosing the first candidate of each, as the offer for a seed sends them. */
function choosingFirst(offer: { moments: string[]; places: string[] }) {
  return { ...SCENE_ANSWER, moment: offer.moments[0], place: offer.places[0] };
}

beforeEach(() => {
  generate.mockReset();
  scenesSoFar = 0;
});

const parts = (direction: string) => direction.split('; ');
const texts = (entries: readonly { text: string }[]) => entries.map((e) => e.text);
const SEEDS = Array.from({ length: 60 }, (_, i) => `recipe-${i}:${i % 4}`);

describe('dishKinds', () => {
  it('reads the kind of dish from its tags', () => {
    expect([...dishKinds(['Baking', 'Dessert'])].sort()).toEqual(['baked', 'oven']);
    expect([...dishKinds(['Casserole'])].sort()).toEqual(['hot', 'oven']);
    for (const tag of ['Soup', 'Pasta', 'One-Pot', 'Grilling', 'Comfort Food']) expect([...dishKinds([tag])], tag).toEqual(['hot']);
    expect([...dishKinds(['Salad'])]).toEqual(['cold']);
    expect([...dishKinds(['Dessert'])]).toEqual(['cold']);
    expect([...dishKinds(['Breakfast', 'Baking'])].sort()).toEqual(['baked', 'breakfast', 'oven']);
    expect([...dishKinds(['Vegan', 'Asian'])]).toEqual([]);
    expect([...dishKinds(null)]).toEqual([]);
  });
});

describe('pickCandidates', () => {
  it('is stable for a seed, with one viewpoint and three different moments and places', () => {
    const a = pickCandidates('x', new Set(['hot']));
    expect(pickCandidates('x', new Set(['hot']))).toEqual(a);
    expect(VIEWPOINTS).toContain(a.viewpoint);
    expect(new Set(a.moments).size).toBe(3);
    expect(new Set(a.places).size).toBe(3);
  });

  it('offers a noodle dish nothing from the oven, and cookies nothing by the stove', () => {
    for (const seed of SEEDS) {
      const noodles = pickCandidates(seed, dishKinds(['Pasta', 'Asian']));
      expect(noodles.moments, seed).not.toContain('fresh from the oven');
      expect(noodles.moments, seed).not.toContain('cooling after baking');
      expect(noodles.places, seed).not.toContain('on a marble pastry slab');
      const cookies = pickCandidates(seed, dishKinds(['Baking', 'Dessert']));
      expect(cookies.places, seed).not.toContain('on a kitchen counter next to the stove');
      expect(cookies.moments, seed).not.toContain('just finished and still steaming');
    }
  });

  it('offers only what suits every dish when the tags say nothing about it', () => {
    const universal = (entries: typeof MOMENTS | typeof PLACES) => entries.filter((e) => !e.fits).map((e) => e.text);
    for (const seed of SEEDS) {
      const offer = pickCandidates(seed, new Set());
      for (const m of offer.moments) expect(universal(MOMENTS), seed).toContain(m);
      for (const p of offer.places) expect(universal(PLACES), seed).toContain(p);
    }
  });

  it('offers what suits the dish, sometimes something only it is offered', () => {
    const offered = new Set(SEEDS.flatMap((seed) => {
      const o = pickCandidates(seed, dishKinds(['Baking']));
      return [...o.moments, ...o.places];
    }));
    expect(offered).toContain('fresh from the oven');
    expect(offered).toContain('on a wire cooling rack on the counter');
  });

  it('never offers the viewpoint, moment or place of the scene before, for any kind of dish', () => {
    const kinds: DishKind[][] = [[], ['baked', 'oven'], ['hot'], ['hot', 'oven'], ['cold'], ['breakfast'], ['baked', 'oven', 'breakfast']];
    for (const k of kinds) {
      for (const seed of SEEDS) {
        const first = pickCandidates(seed, new Set(k));
        const before = `${first.viewpoint}; ${first.moments[0]}; ${first.places[0]}`;
        const next = pickCandidates(seed, new Set(k), before);
        expect(next.viewpoint, `${k} ${seed}`).not.toBe(first.viewpoint);
        expect(next.moments, `${k} ${seed}`).not.toContain(first.moments[0]);
        expect(next.places, `${k} ${seed}`).not.toContain(first.places[0]);
        expect(new Set(next.moments).size).toBe(3);
        expect(new Set(next.places).size).toBe(3);
      }
    }
  });

  it('draws on lists of the promised size, every entry for a kind of dish the tags can give', () => {
    expect(VIEWPOINTS.length).toBeGreaterThanOrEqual(6);
    expect(MOMENTS.filter((e) => !e.fits).length).toBeGreaterThanOrEqual(4);
    expect(PLACES.filter((e) => !e.fits).length).toBeGreaterThanOrEqual(4);
    const known = new Set(['baked', 'oven', 'hot', 'cold', 'breakfast']);
    for (const e of [...MOMENTS, ...PLACES]) for (const k of e.fits ?? []) expect(known, e.text).toContain(k);
    expect(new Set(texts(MOMENTS)).size).toBe(MOMENTS.length);
    expect(new Set(texts(PLACES)).size).toBe(PLACES.length);
  });
});

describe('writeScene', () => {
  it('sends the dish, the viewpoint and the candidates, asks as task scene and keeps what was chosen', async () => {
    const offer = pickCandidates('r1:0', dishKinds(['Baking']));
    generate.mockResolvedValue({ ...SCENE_ANSWER, moment: offer.moments[1], place: offer.places[2] });
    const out = await writeScene(supabase, {
      recipeId: 'r1', title: 'Sourdough', dishLook: 'a round loaf with a dark crust', ingredients: ['a bag of flour'], tags: ['Baking'], userId: 'u1',
    });
    const [, model, prompt, log, options] = generate.mock.calls[0];
    expect(model).toBe('claude-sonnet-5-5');
    expect(prompt).toContain('Sourdough');
    expect(prompt).toContain('a round loaf with a dark crust');
    expect(prompt).toContain('a bag of flour');
    expect(prompt).toContain(offer.viewpoint);
    for (const c of [...offer.moments, ...offer.places]) expect(prompt).toContain(c);
    expect(log).toMatchObject({ endpoint: 'scene', userId: 'u1' });
    expect(options).toMatchObject({ thinking: false });
    expect(out).toEqual({ ...SCENE_ANSWER, direction: `${offer.viewpoint}; ${offer.moments[1]}; ${offer.places[2]}` });
  });

  it('takes the first candidate when the answer names something it was not offered', async () => {
    const offer = pickCandidates('r1:0', dishKinds(['Pasta']));
    generate.mockResolvedValue({ ...SCENE_ANSWER, moment: 'fresh from the oven', place: 'on the moon' });
    const out = await writeScene(supabase, { recipeId: 'r1', title: 'T', dishLook: 'd', ingredients: null, tags: ['Pasta'], userId: null });
    expect(out.direction).toBe(`${offer.viewpoint}; ${offer.moments[0]}; ${offer.places[0]}`);
  });

  it('steps away from the direction to avoid', async () => {
    const first = pickCandidates('r1:0', new Set());
    const avoid = `${first.viewpoint}; ${first.moments[0]}; ${first.places[0]}`;
    const offer = pickCandidates('r1:0', new Set(), avoid);
    generate.mockResolvedValue(choosingFirst(offer));
    const out = await writeScene(supabase, { recipeId: 'r1', title: 'T', dishLook: 'd', ingredients: null, avoid, userId: null });
    parts(out.direction).forEach((part, i) => expect(part).not.toBe(parts(avoid)[i]));
    expect(generate.mock.calls[0][2]).not.toContain(first.moments[0]);
  });

  it('seeds each scene by the recipe and how many scenes it has', async () => {
    scenesSoFar = 2;
    const offer = pickCandidates('r1:2', new Set());
    generate.mockResolvedValue(choosingFirst(offer));
    const out = await writeScene(supabase, { recipeId: 'r1', title: 'T', dishLook: 'd', ingredients: null, userId: null });
    expect(out.direction).toBe(`${offer.viewpoint}; ${offer.moments[0]}; ${offer.places[0]}`);
  });

  it('gives four successive scenes of a recipe four directions, each changing all three parts of the one before', async () => {
    for (const recipeId of ['r1', 'recipe-a', '7c9e6679-7425-40de-944b-e07fc1f90ae7', '0b8f4d52-3a51-4f2e-9a3c-61d2c4e8b7f0']) {
      const directions: string[] = [];
      for (let n = 0; n < 4; n++) {
        // Each New scene follows the one before, which is then one more scene of the recipe.
        scenesSoFar = n;
        generate.mockResolvedValueOnce(choosingFirst(pickCandidates(`${recipeId}:${n}`, dishKinds(['Soup']), directions.at(-1) ?? null)));
        const out = await writeScene(supabase, { recipeId, title: 'T', dishLook: 'd', ingredients: null, tags: ['Soup'], avoid: directions.at(-1) ?? null, userId: null });
        directions.push(out.direction);
      }
      expect(new Set(directions).size, recipeId).toBe(4);
      for (let n = 1; n < directions.length; n++) {
        const [before, now] = [parts(directions[n - 1]), parts(directions[n])];
        before.forEach((part, i) => expect(now[i], `${recipeId}, scene ${n}, part ${i}`).not.toBe(part));
      }
    }
  });

  it('refuses a title of two lines or a scene that is too long', async () => {
    expect(sceneResultSchema.safeParse({ ...SCENE_ANSWER, title_en: 'One\nTwo' }).success).toBe(false);
    expect(sceneResultSchema.safeParse({ ...SCENE_ANSWER, title_de: 'x'.repeat(61) }).success).toBe(false);
    expect(sceneResultSchema.safeParse({ ...SCENE_ANSWER, scene: 'x'.repeat(601) }).success).toBe(false);
    expect(sceneResultSchema.safeParse(SCENE_ANSWER).success).toBe(true);
  });

  it('refuses an answer the schema refuses', async () => {
    generate.mockResolvedValue({ ...SCENE_ANSWER, title_en: 'One\nTwo' });
    await expect(writeScene(supabase, { recipeId: 'r1', title: 'T', dishLook: 'd', ingredients: null, userId: null })).rejects.toThrow();
  });
});

describe('writeSurprise', () => {
  it('asks as task surprise with reasoning on and returns the text', async () => {
    generate.mockResolvedValue({ picture: 'A tiny bread town under a stormy sky.' });
    const text = await writeSurprise(supabase, { recipeId: 'r1', title: 'Sourdough', dishLook: 'a round loaf', direction: 'from below; at dawn; in a lighthouse', userId: null });
    const [, model, prompt, log, options] = generate.mock.calls[0];
    expect(model).toBe('claude-opus-5-5');
    expect(prompt).toContain('from below; at dawn; in a lighthouse');
    expect(prompt).toContain('Sourdough');
    expect(prompt).toContain('Do not name or imitate a named artist');
    expect(prompt).toContain('No text, letters or numbers in the picture');
    expect(log).toMatchObject({ endpoint: 'surprise', userId: null });
    expect(options).toMatchObject({ thinking: true });
    expect(text).toBe('A tiny bread town under a stormy sky.');
  });

  it('refuses an empty or over-long text', () => {
    expect(surpriseResultSchema.safeParse({ picture: '' }).success).toBe(false);
    expect(surpriseResultSchema.safeParse({ picture: 'x'.repeat(1201) }).success).toBe(false);
  });
});

describe('the prompt list', () => {
  it('shows both prompts, labelled, without an artist name', () => {
    const catalog = promptCatalog({ gemini_model: 'claude-sonnet-5-5', task_models: {}, temperature_unit: 'C' });
    for (const id of ['scene', 'surprise']) {
      const entry = catalog.find((p) => p.id === id);
      expect(entry, id).toBeDefined();
      expect(PROMPT_LABELS[id], id).toBeDefined();
      expect(entry!.text).not.toMatch(/Warhol|Thiebaud|Oldenburg|Heda|Manet|C[ée]zanne|Gris|Picasso|Monet/);
    }
    expect(catalog.find((p) => p.id === 'scene')!.runs[0]).toMatchObject({ task: 'scene', reasoning: 'lowered' });
    expect(catalog.find((p) => p.id === 'surprise')!.runs[0]).toMatchObject({ task: 'surprise', reasoning: 'on' });
  });
});
