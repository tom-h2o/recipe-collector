import { useState, useCallback } from 'react';
import { supabase } from '@/lib/supabase';
import { recipePicture, type PictureFields } from '../../shared/recipePicture';
import { PAINTING_FIELDS, readWithPainting } from '../../shared/paintingFields';
import type { KnownRecipes } from '@/lib/collectionCovers';
import type { Collection, RecipeCollection } from '@/types';

const PICTURE_COLUMNS = `id, image_url, sketch_url, cover_shows_dish, ${PAINTING_FIELDS}`;

/** Ids per request when reading the collections' recipes, to keep the address short. */
const IDS_PER_REQUEST = 100;

/**
 * The pictures of every recipe in a collection, read on their own rather than
 * taken from the list: the list holds 24 recipes at a time, so a collection of
 * older recipes would show a folder instead of its photos. Also tells which
 * recipes still exist (see `KnownRecipes`). Any failure gives null, and the
 * covers fall back to the recipes loaded in the list.
 */
async function readRecipePictures(recipeIds: string[]): Promise<KnownRecipes> {
  const ids = [...new Set(recipeIds)];
  if (ids.length === 0) return new Map();
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += IDS_PER_REQUEST) chunks.push(ids.slice(i, i + IDS_PER_REQUEST));
  try {
    const answers = await Promise.all(chunks.map((chunk) => readWithPainting(
      (columns) => supabase.from('recipes').select(columns).in('id', chunk),
      PICTURE_COLUMNS,
    )));
    const known = new Map<string, string | null>();
    for (const { data, error } of answers) {
      if (error || !data) return null;
      for (const row of data as unknown as (PictureFields & { id: string })[]) {
        known.set(row.id, recipePicture(row)?.url ?? null);
      }
    }
    return known;
  } catch {
    return null;
  }
}

export function useCollections(userId?: string | null) {
  const [collections, setCollections] = useState<Collection[]>([]);
  // Newest first, so a collection's cover shows what was added last.
  const [memberships, setMemberships] = useState<RecipeCollection[]>([]);
  const [knownRecipes, setKnownRecipes] = useState<KnownRecipes>(null);

  const fetchCollections = useCallback(async () => {
    if (!userId) return;
    const { data: cols } = await supabase
      .from('collections')
      .select('*')
      .order('created_at', { ascending: true });
    const { data: mems } = await supabase
      .from('recipe_collections')
      .select('collection_id, recipe_id')
      .order('added_at', { ascending: false });
    if (cols) setCollections(cols as Collection[]);
    if (mems) {
      setMemberships(mems as RecipeCollection[]);
      setKnownRecipes(await readRecipePictures((mems as RecipeCollection[]).map((m) => m.recipe_id)));
    }
  }, [userId]);

  const createCollection = useCallback(async (name: string) => {
    if (!userId) return;
    const { data, error } = await supabase
      .from('collections')
      .insert({ name: name.trim(), user_id: userId })
      .select()
      .single();
    if (error) throw error;
    setCollections((prev) => [...prev, data as Collection]);
    // Handed back so a recipe can be put into it straight away.
    return data as Collection;
  }, [userId]);

  const deleteCollection = useCallback(async (id: string) => {
    const { error } = await supabase.from('collections').delete().eq('id', id);
    if (error) throw error;
    setCollections((prev) => prev.filter((c) => c.id !== id));
    setMemberships((prev) => prev.filter((m) => m.collection_id !== id));
  }, []);

  const renameCollection = useCallback(async (id: string, name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const { error } = await supabase.from('collections').update({ name: trimmed }).eq('id', id);
    if (error) throw error;
    setCollections((prev) => prev.map((c) => (c.id === id ? { ...c, name: trimmed } : c)));
  }, []);

  /** `picture`: the recipe's picture, so the cover shows it before the next load. */
  const addToCollection = useCallback(async (collectionId: string, recipeId: string, picture?: string | null) => {
    const { error } = await supabase
      .from('recipe_collections')
      .insert({ collection_id: collectionId, recipe_id: recipeId });
    if (error) throw error;
    setMemberships((prev) => [{ collection_id: collectionId, recipe_id: recipeId }, ...prev]);
    if (picture !== undefined) {
      setKnownRecipes((prev) => (prev ? new Map(prev).set(recipeId, picture) : prev));
    }
  }, []);

  const removeFromCollection = useCallback(async (collectionId: string, recipeId: string) => {
    const { error } = await supabase
      .from('recipe_collections')
      .delete()
      .eq('collection_id', collectionId)
      .eq('recipe_id', recipeId);
    if (error) throw error;
    setMemberships((prev) =>
      prev.filter((m) => !(m.collection_id === collectionId && m.recipe_id === recipeId)),
    );
  }, []);

  /** A deleted recipe leaves its collections at once, not only after the next load. */
  const forgetRecipe = useCallback((recipeId: string) => {
    setMemberships((prev) => prev.filter((m) => m.recipe_id !== recipeId));
  }, []);

  return {
    collections,
    memberships,
    knownRecipes,
    fetchCollections,
    createCollection,
    deleteCollection,
    renameCollection,
    addToCollection,
    removeFromCollection,
    forgetRecipe,
  };
}
