import type { SupabaseClient } from '@supabase/supabase-js';
import { generateJson, getGeminiClient } from './gemini.js';
import { getSettings, modelFor, resolveApiKey, thinkingFor } from './supabase.js';
import { sceneResponseSchema, surpriseResponseSchema } from './responseSchemas.js';
import { sceneResultSchema, surpriseResultSchema } from './schemas.js';
import { scenePrompt, surprisePrompt } from './prompts.js';
import { hash } from '../../shared/sketchPrompt.js';

/** What kind of dish an entry suits; read from the recipe's tags by dishKinds(). */
export type DishKind = 'baked' | 'oven' | 'hot' | 'cold' | 'breakfast';

/** A moment or a place, and the kinds of dish it suits: none named suits every dish. */
export interface DirectionEntry { text: string; fits?: readonly DishKind[] }

/**
 * Where and how a dish is seen: a viewpoint, a moment and a place. The
 * viewpoint suits any dish and is drawn by a hash of the seed. Moments and
 * places say which kinds of dish they suit, and the scene call is offered
 * three of each that suit this dish and chooses one (pickCandidates). They
 * used to be drawn one each without looking at the dish, and the model bent
 * the draw to fit: noodles "fresh from the oven", cookies next to the stove.
 * The lists only keep the model from making the same picture every time.
 * Entries' texts are stored in recipe_scenes.direction, which the next scene
 * reads to step away from them: change a text only with that in mind.
 */
export const VIEWPOINTS: readonly string[] = [
  'seen from straight above',
  'seen from a low angle, at the height of the table',
  'seen from the front, a little above',
  'seen from a corner, at an angle',
  'seen close up, filling most of the picture',
  'seen from a little way back, with room around it',
];

export const MOMENTS: readonly DirectionEntry[] = [
  { text: 'just finished and still steaming', fits: ['hot'] },
  { text: 'fresh from the oven', fits: ['oven'] },
  { text: 'cooling after baking', fits: ['baked'] },
  { text: 'chilled, just out of the fridge', fits: ['cold'] },
  { text: 'ready to be served' },
  { text: 'half eaten, a portion already taken' },
  { text: 'in the middle of preparing, ingredients still out' },
  { text: 'after the meal, the table in a pleasant mess' },
  { text: 'set out early in the morning', fits: ['breakfast', 'baked'] },
  { text: 'laid out for guests' },
];

export const PLACES: readonly DirectionEntry[] = [
  { text: 'on a windowsill with daylight coming in' },
  { text: 'on a kitchen counter next to the stove', fits: ['hot'] },
  { text: 'on a wooden table in a farmhouse kitchen' },
  { text: 'on a table in a garden under a tree' },
  { text: 'on a picnic blanket in the grass', fits: ['baked', 'cold'] },
  { text: 'on a balcony table in the evening' },
  { text: 'on a marble pastry slab', fits: ['baked'] },
  { text: 'on a bench by an open window' },
  { text: 'on a long table set for a family meal' },
  { text: 'on a stone ledge in a courtyard', fits: ['baked', 'cold'] },
  { text: 'on a wire cooling rack on the counter', fits: ['baked'] },
  { text: 'on a table set for afternoon coffee', fits: ['baked'] },
];

/** How many moments and places the scene call chooses from. */
export const CANDIDATES = 3;

const HOT_TAGS = ['Soup', 'Pasta', 'One-Pot', 'Grilling', 'Comfort Food', 'Casserole'];

/** The kinds of dish a recipe is, from its tags; none when the tags say nothing about it. */
export function dishKinds(tags: readonly string[] | null | undefined): Set<DishKind> {
  const has = (tag: string) => (tags ?? []).includes(tag);
  const kinds = new Set<DishKind>();
  if (has('Baking')) { kinds.add('baked'); kinds.add('oven'); }
  if (has('Casserole')) kinds.add('oven');
  if (HOT_TAGS.some(has)) kinds.add('hot');
  if (has('Salad') || (has('Dessert') && !has('Baking'))) kinds.add('cold');
  if (has('Breakfast')) kinds.add('breakfast');
  return kinds;
}

export interface SceneCandidates { viewpoint: string; moments: string[]; places: string[] }

/** Up to `count` of the texts, ordered by a hash of the seed, leaving out the one to avoid. */
function drawn(seed: string, part: string, list: readonly string[], avoid: string | undefined, count: number): string[] {
  return list
    .filter((t) => t !== avoid)
    .map((t) => ({ t, h: hash(`${seed}:${part}:${t}`) }))
    .sort((a, b) => a.h - b.h || (a.t < b.t ? -1 : 1))
    .slice(0, count)
    .map((x) => x.t);
}

/**
 * The viewpoint of a new scene, and three moments and three places that suit
 * the dish for the scene call to choose from. `avoid` is the direction of the
 * scene this one follows ("viewpoint; moment; place"): none of its parts is
 * offered again. The same seed, kinds and `avoid` always give the same offer.
 */
export function pickCandidates(seed: string, kinds: ReadonlySet<DishKind>, avoid?: string | null): SceneCandidates {
  const [avoidViewpoint, avoidMoment, avoidPlace] = (avoid ?? '').split('; ');
  const suits = (e: DirectionEntry) => !e.fits || e.fits.some((k) => kinds.has(k));
  const start = hash(`${seed}:viewpoint`) % VIEWPOINTS.length;
  let viewpoint = VIEWPOINTS[start];
  if (viewpoint === avoidViewpoint) viewpoint = VIEWPOINTS[(start + 1) % VIEWPOINTS.length];
  return {
    viewpoint,
    moments: drawn(seed, 'moment', MOMENTS.filter(suits).map((e) => e.text), avoidMoment, CANDIDATES),
    places: drawn(seed, 'place', PLACES.filter(suits).map((e) => e.text), avoidPlace, CANDIDATES),
  };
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
  /** The recipe's tags: what kind of dish it is, for the moments and places offered. */
  tags?: string[] | null;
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
  const offer = pickCandidates(`${input.recipeId}:${await sceneCount(supabase, input.recipeId)}`, dishKinds(input.tags), input.avoid);
  const beside = (input.ingredients ?? []).map((i) => i.trim()).filter(Boolean);
  const answer = await generateJson(
    client,
    modelFor(settings, 'scene'),
    scenePrompt(input.title, input.dishLook, beside.length ? beside.join('; ') : 'none', offer.viewpoint, offer.moments, offer.places),
    { supabase, endpoint: 'scene', userId: input.userId },
    { responseSchema: sceneResponseSchema, thinking: thinkingFor('scene') },
  );
  const { moment, place, ...written } = sceneResultSchema.parse(answer);
  // A choice it was not offered is not refused: the scene is written, and the
  // first candidate is what the next scene steps away from.
  const chosen = (pick: string | undefined, offered: string[]) => (pick && offered.includes(pick.trim()) ? pick.trim() : offered[0]);
  return { ...written, direction: `${offer.viewpoint}; ${chosen(moment, offer.moments)}; ${chosen(place, offer.places)}` };
}

export interface SurpriseInput {
  recipeId: string;
  title: string;
  dishLook: string;
  direction: string;
  userId: string | null;
}

/** One text call: the free picture text of a Creative picture, without its fixed ending (`surpriseTail()`). */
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
