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
import { DIRECTIONS, pickDirection, writeScene, writeSurprise } from './scenes';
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

beforeEach(() => {
  generate.mockReset();
  scenesSoFar = 0;
});

const parts = (direction: string) => direction.split('; ');

describe('pickDirection', () => {
  it('is stable and has three parts', () => {
    const a = pickDirection('x');
    expect(pickDirection('x')).toBe(a);
    expect(a.split('; ')).toHaveLength(3);
  });

  it('never returns the direction to avoid', () => {
    const first = pickDirection('x');
    expect(pickDirection('x', first)).not.toBe(first);
    for (const seed of ['a', 'b', 'c', 'd']) {
      const d = pickDirection(seed);
      expect(pickDirection(seed, d)).not.toBe(d);
    }
  });

  it('changes the viewpoint, the moment and the place of the direction it avoids', () => {
    for (const seed of ['a', 'b', 'c', 'd', 'r1:0', 'r1:1']) {
      const before = parts(pickDirection(seed));
      // The same seed again, so every part starts where it would repeat.
      const after = parts(pickDirection(seed, before.join('; ')));
      before.forEach((part, i) => expect(after[i], `${seed}, part ${i}`).not.toBe(part));
    }
  });

  it('draws on lists of the promised size', () => {
    expect(DIRECTIONS.viewpoint.length).toBeGreaterThanOrEqual(6);
    expect(DIRECTIONS.moment.length).toBeGreaterThanOrEqual(6);
    expect(DIRECTIONS.place.length).toBeGreaterThanOrEqual(8);
  });
});

describe('writeScene', () => {
  it('sends the dish and the direction, asks as task scene and returns the answer', async () => {
    generate.mockResolvedValue(SCENE_ANSWER);
    const out = await writeScene(supabase, {
      recipeId: 'r1', title: 'Sourdough', dishLook: 'a round loaf with a dark crust', ingredients: ['a bag of flour'], userId: 'u1',
    });
    const [, model, prompt, log, options] = generate.mock.calls[0];
    expect(model).toBe('claude-sonnet-5-5');
    expect(prompt).toContain('Sourdough');
    expect(prompt).toContain('a round loaf with a dark crust');
    expect(prompt).toContain('a bag of flour');
    expect(prompt).toContain(pickDirection('r1:0'));
    expect(log).toMatchObject({ endpoint: 'scene', userId: 'u1' });
    expect(options).toMatchObject({ thinking: false });
    expect(out).toEqual({ ...SCENE_ANSWER, direction: pickDirection('r1:0') });
  });

  it('steps away from the direction to avoid', async () => {
    generate.mockResolvedValue(SCENE_ANSWER);
    const avoid = pickDirection('r1:0');
    const out = await writeScene(supabase, { recipeId: 'r1', title: 'T', dishLook: 'd', ingredients: null, avoid, userId: null });
    expect(out.direction).not.toBe(avoid);
    expect(generate.mock.calls[0][2]).not.toContain(avoid);
  });

  it('seeds each scene by the recipe and how many scenes it has', async () => {
    generate.mockResolvedValue(SCENE_ANSWER);
    scenesSoFar = 2;
    const out = await writeScene(supabase, { recipeId: 'r1', title: 'T', dishLook: 'd', ingredients: null, userId: null });
    expect(out.direction).toBe(pickDirection('r1:2'));
  });

  it('gives four successive scenes of a recipe four directions, each changing all three parts of the one before', async () => {
    generate.mockResolvedValue(SCENE_ANSWER);
    for (const recipeId of ['r1', 'recipe-a', '7c9e6679-7425-40de-944b-e07fc1f90ae7', '0b8f4d52-3a51-4f2e-9a3c-61d2c4e8b7f0']) {
      const directions: string[] = [];
      for (let n = 0; n < 4; n++) {
        // Each New scene follows the one before, which is then one more scene of the recipe.
        scenesSoFar = n;
        const out = await writeScene(supabase, { recipeId, title: 'T', dishLook: 'd', ingredients: null, avoid: directions.at(-1) ?? null, userId: null });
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
