import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { isOwnPhotoUrl } from '../../shared/photoUrl.js';
import { copyGallery, copyPictures } from './pictureCopies.js';
import { recipePicture } from '../../shared/recipePicture.js';
import { PAINTING_FIELDS, missingPaintingFields } from '../../shared/paintingFields.js';

/**
 * Sending a whole collection (migration 0089): what goes into the share when
 * it is sent, and what the recipient gets when they accept it.
 *
 * Like a single recipe, a collection arrives as a copy: the recipient owns
 * the copies and the new collection, and later changes on either side stay
 * there. Only recipes the sender owns travel; a recipe of a connected account
 * that the sender put in their collection is not theirs to give away.
 */

/** The most recipes one collection share carries, so accepting stays quick. */
export const MAX_COLLECTION_SHARE = 100;

/** Pictures on the inbox cover, as on the shelf (src/lib/collectionCovers.ts). */
const COVER_PICTURES = 4;

/** `.in()` puts every id in the address; past a hundred it gets long. */
const CHUNK = 100;

type Row = Record<string, unknown>;

function chunks<T>(items: T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += CHUNK) out.push(items.slice(i, i + CHUNK));
  return out;
}

/** Rows of `table` whose `column` is one of `values`, and with `owner` as user_id if given. */
async function readIn(
  supabase: SupabaseClient,
  table: string,
  columns: string,
  column: string,
  values: string[],
  owner?: string,
): Promise<Row[]> {
  const rows: Row[] = [];
  for (const part of chunks(values)) {
    const query = supabase.from(table).select(columns).in(column, part);
    const { data, error } = await (owner ? query.eq('user_id', owner) : query);
    if (error) throw error;
    rows.push(...((data ?? []) as unknown as Row[]));
  }
  return rows;
}

/** Rows a request returns at most (PostgREST's max_rows): read past it page by page. */
const PAGE = 1000;

/**
 * Titles of every recipe `owner` has. Titles are matched here rather than in
 * the query: `.in('title', …)` writes them into the address, where a quote in
 * a title breaks the list.
 */
async function titlesOf(supabase: SupabaseClient, owner: string): Promise<Row[]> {
  const rows: Row[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from('recipes')
      .select('id, title')
      .eq('user_id', owner)
      .order('id')
      .range(from, from + PAGE - 1);
    if (error) throw error;
    const page = (data ?? []) as unknown as Row[];
    rows.push(...page);
    if (page.length < PAGE) return rows;
  }
}

interface Membership { recipe_id: string; added_at: string | null }

/** A collection's recipes, newest added first, as the shelf shows them. */
async function membershipsOf(supabase: SupabaseClient, collectionId: string): Promise<Membership[]> {
  const { data, error } = await supabase
    .from('recipe_collections')
    .select('recipe_id, added_at')
    .eq('collection_id', collectionId)
    .order('added_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as Membership[];
}

/** `owner`'s recipes among the collection's, in the collection's order, at most MAX_COLLECTION_SHARE. */
async function ownRecipesIn(supabase: SupabaseClient, memberships: Membership[], owner: string, columns: string): Promise<Row[]> {
  const ids = memberships.map((m) => m.recipe_id);
  const found = await readIn(supabase, 'recipes', columns, 'id', ids, owner);
  const byId = new Map(found.map((r) => [r.id as string, r]));
  return ids.flatMap((id): Row[] => { const row = byId.get(id); return row ? [row] : []; }).slice(0, MAX_COLLECTION_SHARE);
}

export type PreparedShare =
  | { kind: 'ok'; name: string; count: number; pictures: string[] }
  | { kind: 'not-found' }
  | { kind: 'not-owner' }
  | { kind: 'empty' }
  | { kind: 'too-large'; count: number };

/**
 * What a collection share is made of when it is sent: the name and number of
 * the sender's own recipes for the inbox, and up to four of their pictures
 * for its cover. Only our own photos: a picture in the inbox loads before the
 * recipient has chosen anything, and any other address could be a tracking
 * pixel (the rule for a single recipe, in api/share.ts).
 */
export async function prepareCollectionShare(
  supabase: SupabaseClient,
  senderId: string,
  collectionId: string,
  supabaseUrl: string | undefined,
): Promise<PreparedShare> {
  const { data: collection, error } = await supabase
    .from('collections')
    .select('id, name, user_id')
    .eq('id', collectionId)
    .maybeSingle();
  if (error) throw error;
  if (!collection) return { kind: 'not-found' };
  if (collection.user_id !== senderId) return { kind: 'not-owner' };

  const memberships = await membershipsOf(supabase, collectionId);
  const ids = memberships.map((m) => m.recipe_id);
  // With the service key the painting fields answer for the sender, whose recipes these are.
  let found: Row[];
  try {
    found = await readIn(supabase, 'recipes', `id, image_url, sketch_url, cover_shows_dish, ${PAINTING_FIELDS}`, 'id', ids, senderId);
  } catch (error) {
    if (!missingPaintingFields(error as { message?: string })) throw error;
    found = await readIn(supabase, 'recipes', 'id, image_url, sketch_url, cover_shows_dish', 'id', ids, senderId);
  }
  if (found.length === 0) return { kind: 'empty' };
  if (found.length > MAX_COLLECTION_SHARE) return { kind: 'too-large', count: found.length };

  const byId = new Map(found.map((r) => [r.id as string, r]));
  const pictures: string[] = [];
  for (const id of ids) {
    const url = recipePicture(byId.get(id) as Parameters<typeof recipePicture>[0])?.url;
    if (url && isOwnPhotoUrl(url, supabaseUrl) && !pictures.includes(url)) pictures.push(url);
    if (pictures.length === COVER_PICTURES) break;
  }
  return { kind: 'ok', name: collection.name as string, count: found.length, pictures };
}

/**
 * The columns a copy takes from its original, for `userId`. The newer ones
 * only when the original has them, so a copy made in the minutes before a
 * migration has run does not fail on a column that is not there yet.
 */
export function copyOfRecipe(original: Row, userId: string, id?: string): Row {
  return {
    ...(id ? { id } : {}),
    title: original.title,
    description: original.description,
    ingredients: original.ingredients,
    instructions: original.instructions,
    image_url: original.image_url,
    servings: original.servings,
    original_servings: original.original_servings,
    prep_time_mins: original.prep_time_mins,
    cook_time_mins: original.cook_time_mins,
    tags: original.tags,
    nutrition: original.nutrition,
    source_url: original.source_url,
    source_name: original.source_name,
    original_language: original.original_language,
    // The copy opens in the language the sender reads the recipe in: its
    // translation is copied too. From then on it is the recipient's own choice.
    preferred_language: original.preferred_language ?? null,
    user_id: userId,
    ...(typeof original.yield_unit === 'string' ? { yield_unit: original.yield_unit } : {}),
    ...(typeof original.search_keywords === 'string' ? { search_keywords: original.search_keywords } : {}),
    ...(Array.isArray(original.ask_questions) ? { ask_questions: original.ask_questions } : {}),
    ...(typeof original.dish_look === 'string' ? { dish_look: original.dish_look } : {}),
    ...(Array.isArray(original.sketch_ingredients) ? { sketch_ingredients: original.sketch_ingredients } : {}),
    ...(typeof original.sketch_url === 'string' ? { sketch_url: original.sketch_url } : {}),
    ...(typeof original.cover_shows_dish === 'boolean' ? { cover_shows_dish: original.cover_shows_dish } : {}),
  };
}

/** A recipe's translations, copied onto its copy. */
export function copiesOfTranslations(translations: Row[], copyIdOf: (originalId: string) => string | undefined): Row[] {
  return translations.flatMap((t) => {
    const recipeId = copyIdOf(t.recipe_id as string);
    return recipeId
      ? [{ recipe_id: recipeId, language_code: t.language_code, title: t.title, description: t.description, instructions: t.instructions, ingredients: t.ingredients }]
      : [];
  });
}

/**
 * Whether the recipient already has this recipe, from an earlier share: the
 * same title and the same source, or, with no source, the same method word
 * for word. Deliberately narrow, so two different recipes that happen to
 * share a name are both kept.
 */
export function isSameRecipe(original: Row, existing: Row): boolean {
  if (original.title !== existing.title) return false;
  const source = typeof original.source_url === 'string' ? original.source_url.trim() : '';
  const theirs = typeof existing.source_url === 'string' ? existing.source_url.trim() : '';
  if (source) return source === theirs;
  return !theirs && original.instructions === existing.instructions;
}

/**
 * The name the new collection gets: the sender's, unless the recipient has a
 * collection called that already, then with whom it came from.
 */
export function collectionNameFor(name: string, taken: string[], sender: string, language: string): string {
  const used = new Set(taken.map((n) => n.trim().toLowerCase()));
  if (!used.has(name.trim().toLowerCase())) return name;
  const from = `${name} (${language === 'de' ? 'von' : 'from'} ${sender})`;
  if (!used.has(from.toLowerCase())) return from;
  for (let n = 2; ; n++) {
    const numbered = `${from} ${n}`;
    if (!used.has(numbered.toLowerCase())) return numbered;
  }
}

/** How the sender is named in a collection name: their name, else their address before the @. */
export async function senderName(supabase: SupabaseClient, senderId: string, senderEmail: string): Promise<string> {
  try {
    const { data } = await supabase.auth.admin.getUserById(senderId);
    const name = data?.user?.user_metadata?.full_name;
    if (typeof name === 'string' && name.trim()) return name.trim().split(/\s+/)[0];
  } catch {
    // The address will do.
  }
  return senderEmail.split('@')[0];
}

export type AcceptedCollection =
  | { kind: 'gone' }
  | { kind: 'ok'; collectionId: string; collectionName: string; copied: number; alreadyHad: number; skipped: number };

/**
 * Accepting a collection share: the sender's recipes that are still in the
 * collection are copied (with their translations) unless the recipient has
 * them already, and a collection of the same name holds them, in the
 * sender's order. Throws on any failed write; the caller gives the share
 * back, and accepting again finds the copies already made and does not
 * make them twice.
 */
export async function acceptCollectionShare(
  supabase: SupabaseClient,
  share: { collection_id: string; sender_id: string; sender_email: string },
  recipientId: string,
  language: string,
): Promise<AcceptedCollection> {
  // The service key reads any collection: only one the sender still owns.
  const { data: collection, error } = await supabase
    .from('collections')
    .select('id, name')
    .eq('id', share.collection_id)
    .eq('user_id', share.sender_id)
    .maybeSingle();
  if (error) throw error;
  if (!collection) return { kind: 'gone' };

  const memberships = await membershipsOf(supabase, share.collection_id);
  const originals = await ownRecipesIn(supabase, memberships, share.sender_id, '*');
  const addedAt = new Map(memberships.map((m) => [m.recipe_id, m.added_at]));

  // The recipient's recipes that could be one of these: same title first,
  // then source and method for those few.
  const titles = new Set(originals.map((o) => o.title as string));
  const candidates = (await titlesOf(supabase, recipientId)).filter((r) => titles.has(r.title as string));
  const mine = candidates.length > 0
    ? await readIn(supabase, 'recipes', 'id, title, source_url, instructions', 'id', candidates.map((r) => r.id as string), recipientId)
    : [];

  const recipeIdFor = new Map<string, string>();
  const toCopy: Row[] = [];
  let alreadyHad = 0;
  for (const original of originals) {
    const existing = mine.find((m) => isSameRecipe(original, m));
    if (existing) {
      recipeIdFor.set(original.id as string, existing.id as string);
      alreadyHad++;
    } else {
      const id = randomUUID();
      recipeIdFor.set(original.id as string, id);
      toCopy.push(copyOfRecipe(original, recipientId, id));
    }
  }

  if (toCopy.length > 0) {
    const { error: copyErr } = await supabase.from('recipes').insert(toCopy);
    if (copyErr) throw copyErr;
    const copiedFrom = originals.filter((o) => toCopy.some((c) => c.id === recipeIdFor.get(o.id as string))).map((o) => o.id as string);
    const translations = await readIn(supabase, 'recipe_translations', '*', 'recipe_id', copiedFrom);
    const rows = copiesOfTranslations(translations, (id) => recipeIdFor.get(id));
    // A translation that fails to copy can be made again; the recipe is there.
    if (rows.length > 0) await supabase.from('recipe_translations').insert(rows);
    // Scenes, pictures and gallery for the recipes copied, none for one only linked.
    for (const fromRecipeId of copiedFrom) {
      await copyPictures(supabase, { fromRecipeId, toRecipeId: recipeIdFor.get(fromRecipeId)!, ownerOfCopy: recipientId, originalOwner: share.sender_id });
      await copyGallery(supabase, { fromRecipeId, toRecipeId: recipeIdFor.get(fromRecipeId)!, ownerOfCopy: recipientId });
    }
  }

  const { data: taken, error: takenErr } = await supabase.from('collections').select('name').eq('user_id', recipientId);
  if (takenErr) throw takenErr;
  const name = collectionNameFor(
    collection.name as string,
    (taken ?? []).map((c) => c.name as string),
    await senderName(supabase, share.sender_id, share.sender_email),
    language,
  );
  const { data: created, error: createErr } = await supabase
    .from('collections')
    .insert({ user_id: recipientId, name })
    .select('id')
    .single();
  if (createErr || !created) throw createErr ?? new Error('Failed to create the collection.');

  // Two of the sender's recipes can be one of the recipient's (they had it
  // already), and a recipe is in a collection once.
  const links = new Map<string, Row>();
  for (const o of originals) {
    const recipeId = recipeIdFor.get(o.id as string)!;
    if (links.has(recipeId)) continue;
    const at = addedAt.get(o.id as string);
    // The sender's order: the shelf shows the newest added first.
    links.set(recipeId, { collection_id: created.id, recipe_id: recipeId, ...(at ? { added_at: at } : {}) });
  }
  if (links.size > 0) {
    const { error: linkErr } = await supabase.from('recipe_collections').insert([...links.values()]);
    if (linkErr) {
      // An empty collection would be left behind, and accepting again would
      // make a second one beside it.
      await supabase.from('collections').delete().eq('id', created.id);
      throw linkErr;
    }
  }

  return {
    kind: 'ok',
    collectionId: created.id as string,
    collectionName: name,
    copied: toCopy.length,
    alreadyHad,
    skipped: memberships.length - originals.length,
  };
}
