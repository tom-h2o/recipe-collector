import type { SupabaseClient } from '@supabase/supabase-js';
import { generateJson, getGeminiClient } from './gemini.js';
import { getSettings, modelFor, resolveApiKey, thinkingFor } from './supabase.js';
import { sceneResponseSchema, surpriseResponseSchema } from './responseSchemas.js';
import { sceneResultSchema, surpriseResultSchema } from './schemas.js';
import { scenePrompt, surprisePrompt } from './prompts.js';
import { hash } from '../../shared/sketchPrompt.js';

/**
 * Where and how a dish is seen: a viewpoint, a moment and a place, picked
 * from lists by a hash of a seed. The seed is the recipe and how many scenes
 * it has (writeScene), so each new scene of a recipe starts somewhere else,
 * and each part steps away from that part of the scene it follows. The model
 * writes the scene from it; the lists only keep it from making the same
 * picture every time. Places are kitchen-plausible, and the prompt tells the
 * model to pick the one that suits the dish.
 */
export const DIRECTIONS = {
  viewpoint: [
    'seen from straight above',
    'seen from a low angle, at the height of the table',
    'seen from the front, a little above',
    'seen from a corner, at an angle',
    'seen close up, filling most of the picture',
    'seen from a little way back, with room around it',
  ],
  moment: [
    'just finished and still steaming',
    'fresh from the oven',
    'ready to be served',
    'half eaten, a piece already taken',
    'in the middle of preparing, ingredients still out',
    'after the meal, the table in a pleasant mess',
    'set out early in the morning',
    'laid out for guests',
  ],
  place: [
    'on a windowsill with daylight coming in',
    'on a kitchen counter next to the stove',
    'on a wooden table in a farmhouse kitchen',
    'on a table in a garden under a tree',
    'on a picnic blanket in the grass',
    'on a balcony table in the evening',
    'on a marble pastry slab',
    'on a bench by an open window',
    'on a long table set for a family meal',
    'on a stone ledge in a courtyard',
  ],
} as const;

const PARTS = ['viewpoint', 'moment', 'place'] as const;

/**
 * "<viewpoint>; <moment>; <place>" for a seed. Each part is picked by its own
 * hash of the seed and stepped on while it is that part of `avoid`, so the
 * direction shares no viewpoint, moment or place with the one it follows.
 * The same seed and `avoid` always give the same direction.
 */
export function pickDirection(seed: string, avoid?: string | null): string {
  const avoided = (avoid ?? '').split('; ');
  return PARTS.map((part, i) => {
    const list: readonly string[] = DIRECTIONS[part];
    const start = hash(`${seed}:${part}`) % list.length;
    for (let step = 0; step < list.length; step++) {
      const item = list[(start + step) % list.length];
      if (item !== avoided[i]) return item;
    }
    return list[start];
  }).join('; ');
}

/** How many scenes a recipe has, earlier drawings included: part of the seed of its next direction. */
async function sceneCount(supabase: SupabaseClient, recipeId: string): Promise<number> {
  const { count, error } = await supabase.from('recipe_scenes').select('id', { count: 'exact', head: true }).eq('recipe_id', recipeId);
  if (error) throw error;
  return count ?? 0;
}

export interface SceneInput {
  recipeId: string;
  title: string;
  dishLook: string;
  ingredients: string[] | null;
  /** The direction of the scene this one follows; the new one differs. */
  avoid?: string | null;
  userId: string | null;
}

export interface WrittenScene {
  scene: string;
  title_en: string;
  title_de: string;
  /** The direction it was written from, kept so the next scene can avoid it. */
  direction: string;
}

/**
 * One text call: the scene of a picture (what is seen, from where, where, what
 * lies beside it) and a title in both languages. Takes nothing from anyone's
 * allowance; the person's tap that asks for it does. Throws when the answer is
 * not one the schema accepts.
 */
export async function writeScene(supabase: SupabaseClient, input: SceneInput): Promise<WrittenScene> {
  const settings = await getSettings(supabase, input.userId);
  const client = getGeminiClient(resolveApiKey(settings));
  // Seeded per scene, not per recipe: with the recipe alone, New scene went back
  // and forth between the same two directions.
  const direction = pickDirection(`${input.recipeId}:${await sceneCount(supabase, input.recipeId)}`, input.avoid);
  const beside = (input.ingredients ?? []).map((i) => i.trim()).filter(Boolean);
  const answer = await generateJson(
    client,
    modelFor(settings, 'scene'),
    scenePrompt(input.title, input.dishLook, beside.length ? beside.join('; ') : 'none', direction),
    { supabase, endpoint: 'scene', userId: input.userId },
    { responseSchema: sceneResponseSchema, thinking: thinkingFor('scene') },
  );
  return { ...sceneResultSchema.parse(answer), direction };
}

export interface SurpriseInput {
  recipeId: string;
  title: string;
  dishLook: string;
  direction: string;
  userId: string | null;
}

/** One text call: the free picture text of a Surprise me picture, without its fixed ending (`surpriseTail()`). */
export async function writeSurprise(supabase: SupabaseClient, input: SurpriseInput): Promise<string> {
  const settings = await getSettings(supabase, input.userId);
  const client = getGeminiClient(resolveApiKey(settings));
  const answer = await generateJson(
    client,
    modelFor(settings, 'surprise'),
    surprisePrompt(input.title, input.dishLook, input.direction),
    { supabase, endpoint: 'surprise', userId: input.userId },
    { responseSchema: surpriseResponseSchema, thinking: thinkingFor('surprise') },
  );
  return surpriseResultSchema.parse(answer).picture;
}
