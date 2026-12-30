/* eslint-disable @typescript-eslint/no-explicit-any */
import { searchWords } from '@/lib/searchWords';
import { create } from 'zustand';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabase';
import { apiFetch } from '@/lib/api';
import { COOKED_LATELY_DAYS, COOKED_NEVER, COOKED_NOT_LATELY, PAGE_SIZE } from '@/lib/constants';
import { localDay } from '@/lib/cookedAgo';
import { VAULT_SELECT, MEAL_PLAN_SELECT, MEAL_PLAN_SELECT_PLAIN, readWithPainting } from '../../shared/paintingFields';
import { getLanguage, t, tn, translateMessage } from '@/i18n';
import { basketIngredients, upcomingMeals } from '@/lib/shoppingMeals';
import { addCoverToGallery } from '@/hooks/useRecipeImages';
import type { RealtimeChannel } from '@supabase/supabase-js';
import type { Recipe, MealPlan, MealPlanChanges, ShoppingItem, PantryItem } from '@/types';

export type RecipePayload = Omit<Recipe, 'id' | 'created_at' | 'tags' | 'is_favourite' | 'nutrition' | 'rating' | 'notes' | 'user_id'>;

interface RecipeState {
  // Recipes
  recipes: Recipe[];
  loading: boolean;
  /** The last load of the list failed; the vault says so instead of looking empty. */
  loadError: boolean;
  /** Counts list loads, so a slow older answer cannot replace a newer one. */
  fetchSeq: number;
  processingIds: Set<string>;
  page: number;
  hasMore: boolean;
  
  // Cache filters for loadMore
  currentSearchQuery: string;
  currentTagFilter: string | readonly string[] | null;
  currentCollectionId: string | null;
  currentMemberships: any[];
  currentSortBy: string;
  /** Narrows the vault to one linked person, or null for everyone visible. */
  currentOwnerFilter: string | null;
  /**
   * Recipes the iPhone Shortcut saved that the person has not opened yet
   * (useRecipeImports). The NEW_FROM_IPHONE chip filters the vault to these.
   */
  newImportIds: string[];
  setNewImportIds: (ids: string[]) => void;
  /**
   * Recipes the person shows in another style than their own: the rows of
   * their `recipe_picture_choices` with a `style` that is not `own`. Kept
   * equal at all times (not only while Settings is open): App syncs it on
   * sign-in and whenever the person's style changes, and the places that
   * write a recipe's style ask for it to be read again. The OTHER_STYLE
   * filter narrows the vault to these.
   */
  otherStyleIds: string[];
  /** The style rows as read, and whether they have been. */
  styleChoices: { recipe_id: string; style: string }[];
  styleChoicesReady: boolean;
  /** Who they were read for, and the style they are compared with. */
  styleUser: string | null;
  styleOwn: string | null;
  /** Compare against `own` for this person, reading the rows again. Nobody: forget them. */
  syncPictureStyle: (userId: string | null, own: string) => Promise<void>;
  /** Read the rows again, after a style was written or cleared. */
  reloadStyleChoices: () => Promise<void>;

  // Polling intervals tracker (in-memory, outside React lifecycle)
  pollingIntervals: Map<string, ReturnType<typeof setInterval>>;
  /** Realtime subscriptions waiting for a recipe's AI pass to land. */
  realtimeChannels: Map<string, RealtimeChannel>;

  // Recipes Actions
  fetchRecipes: (
    searchQuery?: string,
    /** Filter chips in use: tags (combined, all must match) and row properties. */
    tagFilter?: string | readonly string[] | null,
    collectionId?: string | null,
    memberships?: any[],
    sortBy?: string,
    ownerFilter?: string | null,
    /**
     * quiet: a refresh of what is already shown (pull to refresh). The list
     * stays on screen instead of the loading placeholders, and a failure is
     * returned rather than put in place of the list.
     */
    options?: { quiet?: boolean }
  ) => Promise<boolean>;
  loadMore: () => Promise<void>;
  /** Resolves to the saved recipe's id, so callers can attach gallery images. */
  saveRecipe: (payload: RecipePayload, userId: string | null, editingId?: string) => Promise<string | undefined>;
  deleteRecipe: (id: string) => Promise<void>;
  toggleFavourite: (recipe: Recipe) => Promise<void>;
  updateRecipe: (id: string, changes: Partial<Recipe>) => Promise<void>;
  /**
   * Changes a recipe in the list only, writing nothing: for fields the
   * database computes per reader, such as the painting a person sees after
   * choosing another picture (`usePictureView`).
   */
  mergeRecipe: (id: string, changes: Partial<Recipe>) => void;
  startPolling: (recipeId: string) => void;
  stopAllPolling: () => void;

  // Meal Plans
  mealPlans: MealPlan[];
  fetchMealPlans: () => Promise<void>;
  addMealPlan: (date: string | null, mealType: string | null, recipeId: string, userId: string | null) => Promise<void>;
  removeMealPlan: (id: string) => Promise<void>;
  /** Portions, or whether the meal goes on the shopping list. False when it could not be saved. */
  updateMealPlan: (id: string, changes: MealPlanChanges) => Promise<boolean>;

  // Shopping / Pantry
  shoppingList: ShoppingItem[];
  pantryItems: PantryItem[];
  isGeneratingShopping: boolean;
  fetchShoppingList: (userId: string | null) => Promise<void>;
  fetchPantryItems: (userId: string | null) => Promise<void>;
  /** Builds the list from the ticked upcoming meals. True when a new list was written. */
  generateShoppingList: (mealPlans: MealPlan[], userId: string | null) => Promise<boolean>;
  /** An item the person types in themselves; "Generate" leaves it alone. */
  addShoppingItem: (item: string, userId: string | null) => Promise<void>;
  /** A generated item the pantry held, put on the list to buy after all. */
  buyAfterAll: (id: string) => Promise<void>;
  toggleShoppingItem: (id: string, checked: boolean) => Promise<void>;
  deleteShoppingItem: (id: string) => Promise<void>;
  clearShoppingList: (userId: string | null) => Promise<void>;
  moveItemToPantry: (item: ShoppingItem, userId: string | null) => Promise<void>;
  moveItemToShopping: (item: PantryItem, userId: string | null) => Promise<void>;
  deletePantryItem: (id: string) => Promise<void>;
  addToPantry: (item: string, userId: string | null, category?: string | null) => Promise<void>;
}

/**
 * Recipes the user has adopted from a linked account keep a pointer to the
 * original. The original is then hidden from their vault so the same dish is not
 * listed twice — once as theirs, once as the other person's.
 *
 * Applied as a query filter rather than after fetching, because the vault
 * paginates server-side and post-filtering would return short pages.
 */
/**
 * Applies a filter chip to a recipes query.
 *
 * Shared by fetchRecipes and loadMore, which ran separate copies of this and
 * so had to be edited in lockstep: a chip added to one but not the other
 * filters the first page and then loads an unfiltered second page.
 *
 * Most chips are tags; the ones that are not are properties of the row.
 * Several can be on at once (one per tag group, chosen in the vault), and
 * they combine: every tag must be on the recipe (`contains`), and every row
 * property must hold.
 */
type RecipeQuery = ReturnType<ReturnType<typeof supabase.from>['select']>;

/** One aisle of the shopping answer (`/api/shopping`). */
type ShoppingGroup = { category: string; items: string[] };

/**
 * Not a tag: the recipes the iPhone Shortcut saved and nobody has opened yet.
 * Offered by the "new recipes from your iPhone" banner.
 */
export const NEW_FROM_IPHONE = '\ud83c\udd95 New from iPhone';

/**
 * Not a tag either: the recipes the person shows in another style than their
 * own (a style chosen for that recipe only). Offered by Settings' "n recipes
 * show another style" line; never listed in the Filters sheet.
 */
export const OTHER_STYLE = '\ud83c\udfa8 Other style';

function otherStyleIdsOf(rows: { recipe_id: string; style: string }[], own: string | null, ready: boolean): string[] {
  return ready ? rows.filter((r) => r.style !== own).map((r) => r.recipe_id) : [];
}

/** Matches no row: `in` with an empty list is not valid PostgREST. */
const NO_RECIPE = '00000000-0000-0000-0000-000000000000';

function applyTagFilter<T extends RecipeQuery>(query: T, filters: string | readonly string[], newImportIds: string[] = [], otherStyleIds: string[] = [], withCooked = true): T {
  let q = query;
  const tags: string[] = [];
  for (const filter of typeof filters === 'string' ? [filters] : filters) {
    // The cooked keys read the reader's last_cooked (0097); before the
    // migration job they are left out rather than failing the list.
    if (filter === COOKED_NEVER) { if (withCooked) q = q.is('last_cooked', null) as T; continue; }
    if (filter === COOKED_NOT_LATELY) {
      if (withCooked) q = q.or(`last_cooked.is.null,last_cooked.lt.${localDay(-COOKED_LATELY_DAYS)}`) as T;
      continue;
    }
    if (filter === NEW_FROM_IPHONE) q = q.in('id', newImportIds.length ? newImportIds : [NO_RECIPE]) as T;
    else if (filter === OTHER_STYLE) q = q.in('id', otherStyleIds.length ? otherStyleIds : [NO_RECIPE]) as T;
    else if (filter === '\u2b50 Favourites') q = q.eq('is_favourite', true) as T;
    else if (filter === '\ud83d\udd17 Shared') q = q.not('public_share_token', 'is', null) as T;
    else tags.push(filter);
  }
  return (tags.length ? q.contains('tags', tags) : q) as T;
}

/**
 * The search field, applied in one place for the first page and the next
 * (like the filters above). Each typed word must appear somewhere in the
 * recipe's `search_text`; see src/lib/searchWords.ts and migration 0076.
 */
function applySearch<T extends RecipeQuery>(query: T, input: string): T {
  let q = query;
  for (const word of searchWords(input)) q = q.ilike('search_text', `%${word}%`) as T;
  return q;
}

/** The chosen order, for the first page and the next alike. */
/** The id last: rows with the same rating or date would otherwise change places between two pages, and one could be on neither. */
function applySort<T extends RecipeQuery>(query: T, sortBy: string, withCooked = true): T {
  return sortedBy(query, sortBy, withCooked).order('id') as T;
}

function sortedBy<T extends RecipeQuery>(query: T, sortBy: string, withCooked: boolean): T {
  switch (sortBy) {
    case 'oldest': return query.order('created_at', { ascending: true }) as T;
    case 'a-z': return query.order('title', { ascending: true }) as T;
    case 'z-a': return query.order('title', { ascending: false }) as T;
    case 'rating': return query.order('rating', { ascending: false, nullsFirst: false }) as T;
    case 'favourites': return query.order('is_favourite', { ascending: false }).order('created_at', { ascending: false }) as T;
    case 'cooked':
      if (withCooked) return query.order('last_cooked', { ascending: false, nullsFirst: false }).order('created_at', { ascending: false }) as T;
      return query.order('created_at', { ascending: false }) as T;
    default: return query.order('created_at', { ascending: false }) as T;
  }
}

/** Whether any filter chip is in use. */
function hasFilters(filters: string | readonly string[] | null | undefined): filters is string | readonly string[] {
  return typeof filters === 'string' ? filters.length > 0 : !!filters && filters.length > 0;
}

/**
 * Originals the signed-in person has adopted a copy of, to leave out of the
 * list beside their copy. Only their own copies count: RLS also returns a
 * linked account's recipes, and without the owner filter a partner who
 * adopted one of *your* recipes made your original vanish from your own vault.
 */
export async function getAdoptedOriginalIds(): Promise<string[]> {
  try {
    // From the stored session: no request, and no user means nothing adopted.
    const { data: { session } } = await supabase.auth.getSession();
    const userId = session?.user?.id;
    if (!userId) return [];
    const { data } = await supabase
      .from('recipes')
      .select('copied_from_recipe_id')
      .eq('user_id', userId)
      .not('copied_from_recipe_id', 'is', null);
    return (data ?? [])
      .map((r) => r.copied_from_recipe_id as string | null)
      .filter((id): id is string => !!id);
  } catch {
    // Failing open only means an original may appear beside its copy, which is
    // untidy rather than wrong — unlike visibility, where failing closed matters.
    return [];
  }
}

/**
 * One recipe changed everywhere the store holds it: in the list, and in the
 * planned dishes, which carry a copy of their own. Those used to keep the old
 * text, and a recipe opened from the planner, edited and saved wrote it back
 * over the newer one.
 */
function recipeChanged(state: Pick<RecipeState, 'recipes' | 'mealPlans'>, id: string, change: (r: Recipe) => Recipe): Pick<RecipeState, 'recipes' | 'mealPlans'> {
  return {
    recipes: state.recipes.map((r) => (r.id === id ? change(r) : r)),
    mealPlans: state.mealPlans.map((m) => (m.recipe?.id === id ? { ...m, recipe: change(m.recipe) } : m)),
  };
}

/**
 * The minutes after a deploy before migration 0088 has run: the column is not
 * there yet and PostgREST refuses the whole write. The recipe is saved
 * without its unit rather than not at all.
 */
/** A row from a source that cannot know the viewer (Realtime, the poll) without the viewer's computed fields. */
function withoutViewerFields(row: Partial<Recipe>): Partial<Recipe> {
  const rest = { ...row };
  delete rest.painting;
  delete rest.painting_over_photo;
  delete rest.cover_photo;
  delete rest.last_cooked;
  delete rest.cooked_count;
  return rest;
}

function missingYieldUnitColumn(error: { code?: string; message?: string } | null): boolean {
  return !!error && (error.code === 'PGRST204' || error.code === '42703') && (error.message ?? '').includes('yield_unit');
}

function withoutYieldUnit<T extends { yield_unit?: unknown }>(row: T): Omit<T, 'yield_unit'> {
  const rest: Partial<T> = { ...row };
  delete rest.yield_unit;
  return rest as Omit<T, 'yield_unit'>;
}

export const useRecipeStore = create<RecipeState>((set, get) => ({
  recipes: [],
  loading: true,
  loadError: false,
  fetchSeq: 0,
  processingIds: new Set<string>(),
  page: 0,
  hasMore: false,
  currentSearchQuery: '',
  currentTagFilter: null,
  currentCollectionId: null,
  currentMemberships: [],
  currentSortBy: 'newest',
  currentOwnerFilter: null,
  newImportIds: [],
  setNewImportIds: (ids) => set({ newImportIds: ids }),
  otherStyleIds: [],
  styleChoices: [],
  styleChoicesReady: false,
  styleUser: null,
  styleOwn: null,
  syncPictureStyle: async (userId, own) => {
    if (!userId) {
      set({ styleUser: null, styleOwn: own, styleChoices: [], styleChoicesReady: false, otherStyleIds: [] });
      return;
    }
    // A new own style compares the rows already read at once; they are read again after.
    set((state) => ({
      styleUser: userId,
      styleOwn: own,
      ...(state.styleUser === userId ? { otherStyleIds: otherStyleIdsOf(state.styleChoices, own, state.styleChoicesReady) } : { styleChoices: [], styleChoicesReady: false, otherStyleIds: [] }),
    }));
    await get().reloadStyleChoices();
  },
  reloadStyleChoices: async () => {
    const { styleUser: userId } = get();
    if (!userId) return;
    let data: unknown = null;
    let error: unknown = null;
    try {
      ({ data, error } = await supabase
        .from('recipe_picture_choices')
        .select('recipe_id, style')
        .eq('user_id', userId)
        .not('style', 'is', null));
    } catch (err) {
      // Never fails a choice that was already saved.
      error = err;
    }
    // Someone else signed in meanwhile: this answer is not theirs.
    if (get().styleUser !== userId) return;
    // A read that failed shows no recipes, rather than wrong ones.
    const rows = error ? [] : ((data ?? []) as { recipe_id: string; style: string }[]);
    set((state) => ({ styleChoices: rows, styleChoicesReady: true, otherStyleIds: otherStyleIdsOf(rows, state.styleOwn, true) }));
  },
  pollingIntervals: new Map(),
  realtimeChannels: new Map(),

  // Meal Plans
  mealPlans: [],

  // Shopping
  shoppingList: [],
  pantryItems: [],
  isGeneratingShopping: false,

  fetchRecipes: async (
    searchQuery = '',
    tagFilter = null,
    collectionId = null,
    memberships = [],
    sortBy = 'newest',
    ownerFilter = null,
    options = {}
  ) => {
    const quiet = !!options.quiet;
    const seq = get().fetchSeq + 1;
    set({
      fetchSeq: seq,
      ...(quiet ? {} : { loading: true }),
      page: 0,
      currentSearchQuery: searchQuery,
      currentTagFilter: tagFilter,
      currentCollectionId: collectionId,
      currentMemberships: memberships,
      currentSortBy: sortBy,
      currentOwnerFilter: ownerFilter,
    });

    const adoptedIds = await getAdoptedOriginalIds();
    const build = (columns: string, withCooked: boolean) => {
      // `columns` is VAULT_SELECT or a part of it; typed as '*' so rows stay loosely typed.
      let query = supabase.from('recipes').select(columns as '*');
      // Linked accounts' recipes arrive via RLS; the chip narrows to one owner.
      if (ownerFilter) query = query.eq('user_id', ownerFilter);

      if (adoptedIds.length > 0) query = query.not('id', 'in', `(${adoptedIds.join(',')})`);

      query = applySearch(query, searchQuery);

      if (hasFilters(tagFilter)) {
        query = applyTagFilter(query, tagFilter, get().newImportIds, get().otherStyleIds, withCooked);
      }

      if (collectionId) {
        const ids = memberships.filter((m) => m.collection_id === collectionId).map((m) => m.recipe_id);
        query = query.in('id', ids);
      }

      query = applySort(query, sortBy, withCooked);
      return query.range(0, PAGE_SIZE - 1);
    };

    const { data, error } = await readWithPainting(build, VAULT_SELECT);
    // A newer search or filter was started while this one was on its way: its
    // answer is the one to show, whichever arrives last.
    if (get().fetchSeq !== seq) return true;
    if (data) {
      set({
        recipes: data as Recipe[],
        hasMore: data.length === PAGE_SIZE,
        loadError: false,
      });
    } else if (quiet) {
      console.warn('Refreshing recipes failed:', error?.message);
      set({ loading: false });
      return false;
    } else {
      // Say so. The list used to keep whatever it showed before, so a search
      // the database refused looked like a search that found the old result.
      console.warn('Loading recipes failed:', error?.message);
      // The recipes already loaded are kept (the planner and the open recipe
      // read them); the vault shows the failure in place of the list.
      set({ loadError: true });
    }
    set({ loading: false });
    return !!data;
  },

  loadMore: async () => {
    const { page, recipes, fetchSeq, currentSearchQuery, currentTagFilter, currentCollectionId, currentMemberships, currentSortBy, currentOwnerFilter } = get();
    const nextPage = page + 1;
    // Where the list ends, when recipes were deleted from it since: by the page
    // number alone, as many further down would be skipped.
    const from = Math.min(nextPage * PAGE_SIZE, recipes.length);
    const adoptedIds = await getAdoptedOriginalIds();
    const build = (columns: string, withCooked: boolean) => {
      // `columns` is VAULT_SELECT or a part of it; typed as '*' so rows stay loosely typed.
      let query = supabase.from('recipes').select(columns as '*');
      // Linked accounts' recipes arrive via RLS; the chip narrows to one owner.
      if (currentOwnerFilter) query = query.eq("user_id", currentOwnerFilter);

      if (adoptedIds.length > 0) query = query.not('id', 'in', `(${adoptedIds.join(',')})`);

      query = applySearch(query, currentSearchQuery);
      if (hasFilters(currentTagFilter)) {
        query = applyTagFilter(query, currentTagFilter, get().newImportIds, get().otherStyleIds, withCooked);
      }
      if (currentCollectionId) {
        const ids = currentMemberships.filter((m) => m.collection_id === currentCollectionId).map((m) => m.recipe_id);
        query = query.in('id', ids);
      }

      query = applySort(query, currentSortBy, withCooked);
      return query.range(from, from + PAGE_SIZE - 1);
    };

    const { data } = await readWithPainting(build, VAULT_SELECT);
    // Another search or filter was started while this page was on its way: it
    // belongs to a list that is no longer shown.
    if (get().fetchSeq !== fetchSeq) return;
    if (data) {
      // Added to the list as it is now, which may have changed meanwhile.
      const shown = get().recipes;
      const known = new Set(shown.map((r) => r.id));
      set({
        recipes: [...shown, ...(data as Recipe[]).filter((r) => !known.has(r.id))],
        hasMore: data.length === PAGE_SIZE,
        page: nextPage,
      });
    }
  },

  startPolling: (recipeId: string) => {
    const { pollingIntervals, processingIds } = get();
    if (pollingIntervals.has(recipeId)) return;

    const nextProcessing = new Set(processingIds);
    nextProcessing.add(recipeId);
    set({ processingIds: nextProcessing });

    const started = Date.now();

    /** Tags and nutrition both present is what "the AI pass finished" means. */
    const isDone = (row: Partial<Recipe> | null | undefined) =>
      !!row && Array.isArray(row.tags) && row.tags.length > 0 && row.nutrition != null;

    /** Tears down both channels and clears the spinner. Safe to call twice. */
    const finish = (incoming: Partial<Recipe> | null, timedOut: boolean) => {
      // A realtime row has no computed fields; never let one overwrite the
      // viewer's painting (a stray key would).
      const row = incoming ? withoutViewerFields(incoming) : null;
      if (!get().pollingIntervals.has(recipeId) && !get().realtimeChannels.has(recipeId)) return;

      const intervals = new Map(get().pollingIntervals);
      const handle = intervals.get(recipeId);
      if (handle) clearInterval(handle);
      intervals.delete(recipeId);

      const channels = new Map(get().realtimeChannels);
      const channel = channels.get(recipeId);
      if (channel) {
        channels.delete(recipeId);
        try { supabase.removeChannel(channel); } catch { /* already gone */ }
      }

      const nextProcessingIds = new Set(get().processingIds);
      nextProcessingIds.delete(recipeId);

      set({ pollingIntervals: intervals, realtimeChannels: channels, processingIds: nextProcessingIds });

      if (timedOut) {
        toast.warning(t('Auto-tagging took too long — you can edit tags manually.'), { duration: 5000 });
      }
      if (row) {
        set((state) => recipeChanged(state, recipeId, (r) => ({ ...r, ...row })));
      }
    };

    // Realtime is the fast path: the row arrives the moment the AI pass writes
    // it, rather than up to one poll interval later.
    //
    // It is deliberately NOT the only path. postgres_changes fires only for
    // tables in the supabase_realtime publication (migration 0059), and a
    // subscription to an unpublished table connects, reports SUBSCRIBED, and
    // then stays silent — indistinguishable from "still processing" until the
    // timeout. The poll below is the net under that, and under a dropped
    // socket, a blocked websocket, or an event lost in transit. Dropping it
    // would trade a 2s delay for a 30s hang.
    try {
      const channel = supabase
        .channel(`recipe-processing:${recipeId}`)
        .on(
          'postgres_changes',
          { event: 'UPDATE', schema: 'public', table: 'recipes', filter: `id=eq.${recipeId}` },
          (payload: { new?: Partial<Recipe> }) => {
            const row = payload?.new;
            if (isDone(row)) finish(row ?? null, false);
          },
        )
        .subscribe();

      const channels = new Map(get().realtimeChannels);
      channels.set(recipeId, channel);
      set({ realtimeChannels: channels });
    } catch {
      // No Realtime in this environment, or a client without it. The poll
      // still covers us, so this is not worth surfacing to the cook.
    }

    // The net. Slower than it was (2s -> 5s) because it is no longer the
    // primary signal: six requests across the 30s budget instead of fifteen.
    const interval = setInterval(async () => {
      const { data } = await supabase
        .from('recipes')
        .select('id, tags, nutrition')
        .eq('id', recipeId)
        .single();

      const done = isDone(data);
      const timedOut = Date.now() - started > 30000;

      if (done || timedOut) finish(data ?? null, timedOut && !done);
    }, 5000);

    const currentIntervals = new Map(get().pollingIntervals);
    currentIntervals.set(recipeId, interval);
    set({ pollingIntervals: currentIntervals });
  },

  stopAllPolling: () => {
    const { pollingIntervals, realtimeChannels } = get();
    pollingIntervals.forEach((interval) => clearInterval(interval));
    realtimeChannels.forEach((channel) => {
      try { supabase.removeChannel(channel); } catch { /* already gone */ }
    });
    set({
      pollingIntervals: new Map(),
      realtimeChannels: new Map(),
      processingIds: new Set(),
    });
  },

  saveRecipe: async (payload, userId, editingId) => {
    if (editingId) {
      let { error } = await supabase.from('recipes').update(payload).eq('id', editingId);
      if (missingYieldUnitColumn(error)) ({ error } = await supabase.from('recipes').update(withoutYieldUnit(payload)).eq('id', editingId));
      if (error) throw error;
      set((state) => recipeChanged(state, editingId, (r) => ({ ...r, ...payload })));
      // A new picture chosen in the editor (the form says so by
      // cover_shows_dish) is what its owner sees from then on, also when they
      // had chosen the painting: what "Use as cover" writes (coverChoice()).
      if (payload.cover_shows_dish === true && userId) {
        const { data: chosen, error: choiceError } = await supabase.from('recipe_picture_choices')
          .upsert({ user_id: userId, recipe_id: editingId, painting_over_photo: false, photo_url: null }, { onConflict: 'user_id,recipe_id' })
          .select('recipe_id');
        if (choiceError || !chosen?.length) console.warn('The cover choice was not saved:', choiceError?.message);
        else set((state) => recipeChanged(state, editingId, (r) => ({ ...r, painting_over_photo: false, cover_photo: null })));
      }
      return editingId;
    } else {
      const withOriginal = { ...payload, original_servings: payload.original_servings ?? payload.servings };
      const insertPayload = userId ? { ...withOriginal, user_id: userId } : withOriginal;
      let { data: newRow, error } = await supabase
        .from('recipes')
        .insert([insertPayload])
        .select('*')
        .single();
      if (missingYieldUnitColumn(error)) {
        ({ data: newRow, error } = await supabase.from('recipes').insert([withoutYieldUnit(insertPayload)]).select('*').single());
      }
      if (error) throw error;

      if (newRow?.id) {
        set({
          recipes: [newRow as Recipe, ...get().recipes]
        });
        get().startPolling(newRow.id);

        // Auto-find cover image when none was provided
        if (!payload.image_url) {
          const savedId = newRow.id;
          apiFetch('/api/find-image', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ title: payload.title, description: payload.description }),
          })
            .then((r) => r.json())
            .then(async ({ imageUrl }: { imageUrl: string }) => {
              if (!imageUrl) return;
              set((state) => recipeChanged(state, savedId, (r) => ({ ...r, image_url: imageUrl })));
              const { error: coverError } = await supabase.from('recipes').update({ image_url: imageUrl }).eq('id', savedId);
              if (coverError) throw coverError;
              // Every cover is one of the recipe's photos (0096).
              const owner = userId ?? (newRow.user_id as string | null);
              if (owner) await addCoverToGallery(savedId, owner, imageUrl, 'stock');
            })
            .catch(console.warn);
        }

        apiFetch('/api/tag', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            recipeId: newRow.id,
            title: payload.title,
            description: payload.description,
            ingredients: payload.ingredients,
            instructions: payload.instructions,
          }),
        }).catch(console.warn);

        apiFetch('/api/nutrition', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            recipeId: newRow.id,
            title: payload.title,
            ingredients: payload.ingredients,
            servings: payload.servings,
            yield_unit: payload.yield_unit ?? undefined,
          }),
        }).catch(console.warn);
      }

      return newRow?.id as string | undefined;
    }
  },

  deleteRecipe: async (id) => {
    // Through the server, which also removes the recipe's pictures that
    // nothing else shows. Deleting the row from here left every file in the
    // bucket, and the browser may not remove the ones the server stored.
    const res = await apiFetch('/api/account?action=delete-recipe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ recipeId: id }),
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({})) as { error?: string };
      throw new Error(body.error || 'Could not delete the recipe.');
    }
    // Its plan entries went with it in the database.
    set((state) => ({
      recipes: state.recipes.filter((r) => r.id !== id),
      mealPlans: state.mealPlans.filter((m) => m.recipe_id !== id),
    }));
  },

  toggleFavourite: async (recipe) => {
    const { error } = await supabase
      .from('recipes')
      .update({ is_favourite: !recipe.is_favourite })
      .eq('id', recipe.id);
    if (error) throw error;
    set((state) => recipeChanged(state, recipe.id, (r) => ({ ...r, is_favourite: !recipe.is_favourite })));
  },

  updateRecipe: async (id, changes) => {
    // .select() matters: an update the RLS policy forbids matches zero rows and
    // comes back with no error at all, so without asking for the affected rows
    // this reported success and the optimistic set() below painted a change that
    // was never written. Rating a linked account's recipe did exactly that — it
    // looked saved until the next reload.
    const { data, error } = await supabase.from('recipes').update(changes).eq('id', id).select('id');
    if (error) throw error;
    if (!data || data.length === 0) {
      throw new Error(t('That recipe belongs to someone else, so the change was not saved.'));
    }
    get().mergeRecipe(id, changes);
  },

  mergeRecipe: (id, changes) => {
    set((state) => recipeChanged(state, id, (r) => ({ ...r, ...changes })));
  },

  // Meal Plans implementation
  fetchMealPlans: async () => {
    // The embedded recipe carries the viewer's painting too; the two strings
    // are written out because the helper cannot strip fields inside parentheses.
    const { data } = await readWithPainting(
      (columns) => supabase
        .from('meal_plan')
        .select(columns)
        // A dish without a day (null) comes last.
        .order('date', { ascending: true, nullsFirst: false }),
      MEAL_PLAN_SELECT,
      MEAL_PLAN_SELECT_PLAIN,
    );
    if (data) {
      set({ mealPlans: data as unknown as MealPlan[] });
    }
  },

  addMealPlan: async (date, mealType, recipeId, userId) => {
    const payload = userId
      ? { date, meal_type: mealType, recipe_id: recipeId, user_id: userId }
      : { date, meal_type: mealType, recipe_id: recipeId };
    const { error } = await supabase.from('meal_plan').insert(payload);
    if (error) throw error;
    // Fast local refetch to keep visual lists fresh
    await get().fetchMealPlans();
  },

  updateMealPlan: async (id, changes) => {
    const before = get().mealPlans;
    set({ mealPlans: before.map((m) => (m.id === id ? { ...m, ...changes } : m)) });
    // The affected row is asked for back: an update RLS refuses (a linked
    // account's plan entry) matches no row and reports no error.
    const { data, error } = await supabase.from('meal_plan').update(changes).eq('id', id).select('id');
    if (error || !data?.length) {
      set({ mealPlans: before });
      toast.error(t('The change to the plan could not be saved.'));
      return false;
    }
    return true;
  },

  removeMealPlan: async (id) => {
    const { error } = await supabase.from('meal_plan').delete().eq('id', id);
    if (error) throw error;
    set({
      mealPlans: get().mealPlans.filter((m) => m.id !== id)
    });
  },

  // Shopping List / Pantry implementation
  fetchShoppingList: async (userId) => {
    if (!userId) {
      set({ shoppingList: [] });
      return;
    }
    const { data } = await supabase
      .from('shopping_list')
      .select('*')
      .eq('user_id', userId)
      .order('category', { ascending: true });
    if (data) {
      set({ shoppingList: data as ShoppingItem[] });
    }
  },

  fetchPantryItems: async (userId) => {
    if (!userId) {
      set({ pantryItems: [] });
      return;
    }
    const { data } = await supabase
      .from('pantry_items')
      .select('*')
      .eq('user_id', userId)
      .order('category', { ascending: true });
    if (data) {
      set({ pantryItems: data as PantryItem[] });
    }
  },

  generateShoppingList: async (mealPlans, userId) => {
    // The meals shown as the basket on the shopping page: today through the
    // next seven days, those still ticked, each at its own portions
    // (src/lib/shoppingMeals.ts). What is shown there is what is sent here.
    const upcoming = upcomingMeals(mealPlans);
    const rawIngredients = basketIngredients(upcoming);
    if (upcoming.length === 0) {
      toast.error(t('No meals planned for the next 7 days!'));
      return false;
    }
    if (rawIngredients.length === 0) {
      toast.error(t('No meal is ticked for the list.'));
      return false;
    }
    set({ isGeneratingShopping: true });
    const toastId = toast.loading(t('Building your shopping list with AI...'));
    try {
      const res = await apiFetch('/api/shopping', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // The pantry by name: what it covers comes back apart (migration 0081).
        body: JSON.stringify({ ingredients: rawIngredients, pantry: get().pantryItems.map((p) => p.item), language: getLanguage() }),
      });
      const data = await res.json() as { list?: ShoppingGroup[]; in_pantry?: ShoppingGroup[]; error?: string };
      if (!res.ok) throw new Error(data.error);

      // Only what an earlier Generate made (migration 0077). Items the person
      // added themselves stay; this used to delete the whole list.
      const { error: deleteError } = await supabase
        .from('shopping_list')
        .delete()
        .eq('user_id', userId)
        .eq('from_plan', true);
      if (deleteError) throw deleteError;

      const rows = (groups: ShoppingGroup[] | undefined, inPantry: boolean) => (groups ?? []).flatMap((group) =>
        group.items.map((item) => ({
          category: group.category,
          item,
          is_checked: false,
          from_plan: true,
          in_pantry: inPantry,
          ...(userId ? { user_id: userId } : {}),
        })),
      );
      const inserts = [...rows(data.list, false), ...rows(data.in_pantry, true)];
      if (inserts.length > 0) {
        let { error: insertError } = await supabase.from('shopping_list').insert(inserts);
        // The minutes after a deploy, before the migration job has added the
        // column: the rows go in without it, the pantry's as ordinary items.
        if (insertError && /in_pantry/.test(insertError.message ?? '')) {
          ({ error: insertError } = await supabase.from('shopping_list').insert(inserts.map((row) => {
            const plain: Partial<typeof row> = { ...row };
            delete plain.in_pantry;
            return plain;
          })));
        }
        if (insertError) throw insertError;
      }

      await get().fetchShoppingList(userId);
      const kept = get().shoppingList.filter((i) => !i.from_plan).length;
      const atHome = get().shoppingList.filter((i) => i.in_pantry).length;
      toast.success(
        kept > 0
          ? tn(kept, 'Shopping list generated. Your own item was kept.', 'Shopping list generated. Your own {n} items were kept.')
          : t('Shopping list generated!'),
        {
          id: toastId,
          description: atHome > 0 ? tn(atHome, '{n} item is already in your pantry.', '{n} items are already in your pantry.') : undefined,
        },
      );
      return true;
    } catch (err: unknown) {
      const message = err instanceof Error ? translateMessage(err.message) : t('Failed to generate list');
      toast.error(message, { id: toastId });
      return false;
    } finally {
      set({ isGeneratingShopping: false });
    }
  },

  addShoppingItem: async (item, userId) => {
    if (!userId) return;
    const { data, error } = await supabase
      .from('shopping_list')
      .insert({ user_id: userId, item, category: null, is_checked: false, from_plan: false })
      .select()
      .single();
    if (error) {
      toast.error(t('Failed to add the item.'));
      return;
    }
    if (data) set({ shoppingList: [...get().shoppingList, data as ShoppingItem] });
  },

  buyAfterAll: async (id) => {
    const { data, error } = await supabase.from('shopping_list').update({ in_pantry: false }).eq('id', id).select('id');
    // An update RLS refuses matches nothing and reports no error.
    if (error || !data?.length) {
      toast.error(t('Failed to update shopping item.'));
      return;
    }
    set({ shoppingList: get().shoppingList.map((i) => (i.id === id ? { ...i, in_pantry: false } : i)) });
  },

  toggleShoppingItem: async (id, checked) => {
    const { error } = await supabase.from('shopping_list').update({ is_checked: checked }).eq('id', id);
    if (error) {
      toast.error(t('Failed to update shopping item.'));
      throw error;
    }
    set({
      shoppingList: get().shoppingList.map((i) => (i.id === id ? { ...i, is_checked: checked } : i))
    });
  },

  deleteShoppingItem: async (id) => {
    const { error } = await supabase.from('shopping_list').delete().eq('id', id);
    if (error) {
      toast.error(t('Failed to delete shopping item.'));
      throw error;
    }
    set({
      shoppingList: get().shoppingList.filter((i) => i.id !== id)
    });
  },

  clearShoppingList: async (userId) => {
    if (!userId) return;
    const { error } = await supabase.from('shopping_list').delete().eq('user_id', userId);
    if (error) {
      toast.error(t('Failed to clear shopping list.'));
      throw error;
    }
    set({ shoppingList: [] });
  },

  moveItemToPantry: async (item, userId) => {
    if (!userId) return;
    const { data, error } = await supabase
      .from('pantry_items')
      .insert({ user_id: userId, item: item.item, category: item.category })
      .select()
      .single();
    if (error) {
      toast.error(t('Failed to add to pantry.'));
      return;
    }
    const { error: deleteError } = await supabase.from('shopping_list').delete().eq('id', item.id);
    if (deleteError) {
      toast.error(t('Added to pantry, but failed to remove from shopping list.'));
      return;
    }
    set({
      shoppingList: get().shoppingList.filter((i) => i.id !== item.id),
      pantryItems: data ? [...get().pantryItems, data as PantryItem] : get().pantryItems
    });
  },

  moveItemToShopping: async (item, userId) => {
    if (!userId) return;
    const { data, error } = await supabase
      .from('shopping_list')
      .insert({ user_id: userId, item: item.item, category: item.category, is_checked: false })
      .select()
      .single();
    if (error) {
      toast.error(t('Failed to move to shopping list.'));
      return;
    }
    const { error: deleteError } = await supabase.from('pantry_items').delete().eq('id', item.id);
    if (deleteError) {
      toast.error(t('Added to shopping list, but failed to remove from pantry.'));
      return;
    }
    set({
      pantryItems: get().pantryItems.filter((i) => i.id !== item.id)
    });
    if (data) {
      set({
        shoppingList: [...get().shoppingList, data as ShoppingItem]
      });
    }
  },

  deletePantryItem: async (id) => {
    const { error } = await supabase.from('pantry_items').delete().eq('id', id);
    if (error) {
      toast.error(t('Failed to delete pantry item.'));
      throw error;
    }
    set({
      pantryItems: get().pantryItems.filter((i) => i.id !== id)
    });
  },

  addToPantry: async (item, userId, category = null) => {
    if (!userId) return;
    const { data, error } = await supabase
      .from('pantry_items')
      .insert({ user_id: userId, item, category })
      .select()
      .single();
    if (error) {
      toast.error(t('Failed to add to pantry.'));
      return;
    }
    if (data) {
      set({
        pantryItems: [...get().pantryItems, data as PantryItem]
      });
    }
  },
}));
