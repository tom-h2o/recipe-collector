import type { SupabaseClient } from '@supabase/supabase-js';
import { generateJson, getGeminiClient } from './gemini.js';
import { getSettings, modelFor, resolveApiKey, thinkingFor } from './supabase.js';
import { sceneResponseSchema, surpriseResponseSchema } from './responseSchemas.js';
import { sceneResultSchema, surpriseResultSchema } from './schemas.js';
import { scenePrompt, surprisePrompt } from './prompts.js';

/**
 * Where and how a dish is seen: a viewpoint, a moment and a place, picked
 * from lists by a hash of a seed (so the same recipe gets the same first
 * direction, and a new scene steps away from the last one). The model writes
 * the scene from it; the lists only keep it from making the same picture
 * every time. Places are kitchen-plausible, and the prompt tells the model to
 * pick the one that suits the dish.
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

/** FNV-1a with a finaliser: the same text gives the same number everywhere. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

const COMBINATIONS = DIRECTIONS.viewpoint.length * DIRECTIONS.moment.length * DIRECTIONS.place.length;

function directionAt(index: number): string {
  const { viewpoint, moment, place } = DIRECTIONS;
  const i = ((index % COMBINATIONS) + COMBINATIONS) % COMBINATIONS;
  return [
    viewpoint[i % viewpoint.length],
    moment[Math.floor(i / viewpoint.length) % moment.length],
    place[Math.floor(i / (viewpoint.length * moment.length)) % place.length],
  ].join('; ');
}

/** "<viewpoint>; <moment>; <place>" for a seed; never equal to `avoid`. */
export function pickDirection(seed: string, avoid?: string | null): string {
  // Each list is picked by its own hash, then the combination is walked on if it is the one to avoid.
  const { viewpoint, moment, place } = DIRECTIONS;
  const v = hash(`${seed}:viewpoint`) % viewpoint.length;
  const m = hash(`${seed}:moment`) % moment.length;
  const p = hash(`${seed}:place`) % place.length;
  let index = v + viewpoint.length * (m + moment.length * p);
  for (let tries = 0; tries < COMBINATIONS; tries++) {
    const direction = directionAt(index);
    if (direction !== avoid) return direction;
    index += 1;
  }
  return directionAt(index);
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
  // A new scene of the same recipe differs from the last: the seed carries what is avoided.
  const direction = pickDirection(input.recipeId, input.avoid);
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
