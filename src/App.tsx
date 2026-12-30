import { lazy, Suspense, useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { recipePicture } from '../shared/recipePicture';
import { VAULT_SELECT, readWithPainting } from '../shared/paintingFields';
import { toast } from 'sonner';
import { AppToaster } from '@/components/AppToaster';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';

import { useRecipes } from '@/hooks/useRecipes';
import { useMealPlans } from '@/hooks/useMealPlans';
import { useShoppingList } from '@/hooks/useShoppingList';
import { useChangelog } from '@/hooks/useChangelog';
import { WhatsNew } from '@/components/WhatsNew';
import { hasSeenFirstSteps, markFirstStepsSeen } from '@/lib/firstSteps';
import { useAccountLinks } from '@/hooks/useAccountLinks';
import { useSettings } from '@/hooks/useSettings';
import { useAuth } from '@/hooks/useAuth';
import { useIsAdmin } from '@/hooks/useIsAdmin';
import { useRecipeShares } from '@/hooks/useRecipeShares';
import { useCollections } from '@/hooks/useCollections';
import { collectionSummaries, EMPTY_SUMMARY } from '@/lib/collectionCovers';

import { AuthGate } from '@/components/AuthGate';
import { Layout } from '@/components/Layout';
import { ErrorBoundary } from '@/components/ErrorBoundary';

import { supabase } from '@/lib/supabase';
import { useTranslationCache } from '@/hooks/useTranslationCache';
import { useReaderLanguages } from '@/hooks/useReaderLanguages';
import { isNewRecipeKey } from '@/lib/newRecipeKey';
import { useRecipeImports } from '@/hooks/useRecipeImports';
import { ImportBanner } from '@/components/ImportBanner';
import { NEW_FROM_IPHONE, OTHER_STYLE, useRecipeStore } from '@/store/recipeStore';
import type { ActiveView, AppSettings, Collection, Recipe } from '@/types';
import type { RecipePayload } from '@/store/recipeStore';
import type { SortOption } from '@/lib/constants';
import { Snowfall } from '@/components/Snowfall';
import { tn, useT, translateMessage } from '@/i18n';
import { rich } from '@/i18n/rich';

const RecipeVault = lazy(() => import('@/components/RecipeVault').then((m) => ({ default: m.RecipeVault })));
const RecipeDetail = lazy(() => import('@/components/RecipeDetail').then((m) => ({ default: m.RecipeDetail })));
const RecipeForm = lazy(() => import('@/components/RecipeForm').then((m) => ({ default: m.RecipeForm })));
const MealPlanner = lazy(() => import('@/components/MealPlanner').then((m) => ({ default: m.MealPlanner })));
const ShoppingList = lazy(() => import('@/components/ShoppingList').then((m) => ({ default: m.ShoppingList })));
const SettingsPanel = lazy(() => import('@/components/SettingsPanel').then((m) => ({ default: m.SettingsPanel })));
const FirstSteps = lazy(() => import('@/components/FirstSteps').then((m) => ({ default: m.FirstSteps })));
const SuggestModal = lazy(() => import('@/components/SuggestModal').then((m) => ({ default: m.SuggestModal })));
const PublicRecipe = lazy(() => import('@/components/PublicRecipe').then((m) => ({ default: m.PublicRecipe })));
const AboutPage = lazy(() => import('@/components/AboutPage').then((m) => ({ default: m.AboutPage })));
import { ThemeSync } from '@/components/ThemeSync';
const SendRecipeModal = lazy(() => import('@/components/SendRecipeModal').then((m) => ({ default: m.SendRecipeModal })));
const RecipeInbox = lazy(() => import('@/components/RecipeInbox').then((m) => ({ default: m.RecipeInbox })));
const AdminPanel = lazy(() => import('@/components/AdminPanel').then((m) => ({ default: m.AdminPanel })));

function ViewFallback() {
  const t = useT();
  return <div className="p-6 text-sm text-zinc-500 dark:text-zinc-400">{t('Loading...')}</div>;
}

export default function App() {
  const t = useT();
  const { user, signOut } = useAuth();
  const isAdmin = useIsAdmin(user?.id);
  const { recipes: storedRecipes, loading, processingIds, hasMore, fetchRecipes, loadMore, saveRecipe, deleteRecipe, toggleFavourite, updateRecipe } = useRecipes(user?.id);
  const { mealPlans: storedPlans, fetchMealPlans, addMealPlan, removeMealPlan, updateMealPlan } = useMealPlans(user?.id);
  const { shoppingList, pantryItems, isGeneratingShopping, fetchShoppingList, fetchPantryItems, generateShoppingList, addItem, toggleItem, buyAfterAll, deleteItem, clearAll, moveItemToPantry, moveItemToShopping, deletePantryItem, addToPantry } = useShoppingList(user?.id);
  const { settings, isSavingSettings, fetchSettings, saveSettings } = useSettings(user?.id);
  const {
    connected: connectedPeople, pendingIncoming: linkInvites,
    fetchLinks, accept: acceptLink, disconnect: declineLink,
  } = useAccountLinks(user?.id, user?.email);
  const { inboxShares, inboxCount, contacts, fetchInbox, fetchContacts, renameContact, hideContact, sendShare, sendCollection, acceptShare, rejectShare } = useRecipeShares(user?.id, user?.email);
  // A connected account's recipes in the language this person reads them in,
  // which is theirs to choose and not saved with the recipe.
  const { asRead, setLanguage: setReaderLanguage } = useReaderLanguages(user?.id ?? null);
  const recipes = useMemo(() => storedRecipes.map(asRead), [storedRecipes, asRead]);
  const mealPlans = useMemo(() => storedPlans.map((m) => (m.recipe ? { ...m, recipe: asRead(m.recipe) } : m)), [storedPlans, asRead]);
  const { translationsCache, translationsLoading, cacheTranslation, forgetTranslation } = useTranslationCache(recipes);
  const { collections, memberships, knownRecipes, fetchCollections, createCollection, deleteCollection, renameCollection, addToCollection, removeFromCollection, forgetRecipe } = useCollections(user?.id);

  const [activeCollectionId, setActiveCollectionId] = useState<string | null>(null);

  // Vault owner chip: null shows everyone visible, otherwise one person

  const [activeOwnerId, setActiveOwnerId] = useState<string | null>(null);
  const changelog = useChangelog();
  const [activeView, setActiveView] = useState<ActiveView>('vault');
  const [publicRecipe, setPublicRecipe] = useState<Recipe | null>(null);
  // A share link that does not resolve must say so. Falling through to the
  // login screen (what happened before) reads as "you need an account", which
  // is exactly the wrong message for a revoked or mistyped link.
  const [publicLinkMissing, setPublicLinkMissing] = useState(false);
  // Read once from the entry URL: it decides whether this render belongs to a
  // guest following a share link, before any fetch has resolved.
  const isPublicSharePath = typeof window !== 'undefined' && window.location.pathname.startsWith('/r/');
  const shareTokenFromPath = isPublicSharePath
    ? decodeURIComponent(window.location.pathname.slice('/r/'.length)).trim()
    : '';
  // /about is public too: someone deciding whether to sign up must be able to
  // read it without signing up first.
  const isAboutPath = typeof window !== 'undefined' && /^\/about\/?$/.test(window.location.pathname);

  const [selectedRecipe, setSelectedRecipe] = useState<Recipe | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingRecipe, setEditingRecipe] = useState<Recipe | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Recipe | null>(null);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isSuggestOpen, setIsSuggestOpen] = useState(false);
  const [isFirstStepsOpen, setIsFirstStepsOpen] = useState(false);
  const [sendTarget, setSendTarget] = useState<Recipe | null>(null);
  // The open collection being sent to someone (migration 0089).
  const [sendCollectionTarget, setSendCollectionTarget] = useState<Collection | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  // Filter chips in use; they combine (src/lib/tags.ts: one per tag group).
  const [activeFilters, setActiveFilters] = useState<string[]>([]);
  const [sortBy, setSortBy] = useState<SortOption>('newest');

  const searchTimeoutRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    const path = window.location.pathname;
    if (isAboutPath) {
      // Nothing to load: the page is static copy.
    } else if (path.startsWith('/r/')) {
      // Public share link. Read through the security definer RPC, which is the
      // only thing an anonymous visitor may call: `anon` has no select grant on
      // recipes at all, and the RPC returns a deliberately narrowed column set
      // (no notes, no user_id, no rating). See migration 0061.
      // An empty token needs no round trip; the render path below treats it as
      // a dead link, which keeps this effect free of synchronous setState.
      if (shareTokenFromPath) {
        supabase.rpc('get_shared_recipe', { p_token: shareTokenFromPath }).then(({ data, error }) => {
          const row = Array.isArray(data) ? data[0] : null;
          if (row && !error) {
            setPublicRecipe(row as Recipe);
            setActiveView('public_recipe');
          } else {
            setPublicLinkMissing(true);
          }
        });
      }
    } else if (path.startsWith('/recipe/')) {
      // Owner-facing permalink, kept for existing bookmarks. This one reads the
      // table directly, so it resolves only for someone the RLS policy allows.
      const id = path.split('/recipe/')[1];
      if (id) {
        readWithPainting((columns) => supabase.from('recipes').select(columns).eq('id', id).single(), VAULT_SELECT).then(({ data }) => {
          if (data) { setPublicRecipe(data as unknown as Recipe); setActiveView('public_recipe'); }
        });
      }
    } else {
      // Deliberately no fetchRecipes() here. The debounced effect below runs on
      // mount too and issues exactly the same query; doing both meant the vault
      // loaded twice before anyone had typed anything.
      fetchMealPlans();
      fetchShoppingList();
      fetchPantryItems();
      fetchSettings();
      fetchInbox();
      fetchContacts();
      fetchCollections();
    }
  }, [isAboutPath, shareTokenFromPath, fetchRecipes, fetchMealPlans, fetchShoppingList, fetchPantryItems, fetchSettings, fetchInbox, fetchContacts, fetchCollections]);

  // Scroll to top whenever the active view changes
  useEffect(() => { window.scrollTo({ top: 0, behavior: 'instant' }); }, [activeView]);

  useEffect(() => { fetchLinks(); }, [fetchLinks]);

  // Debounce search query changes (300ms) before fetching from server.
  // Every value read inside must be listed: activeOwnerId was passed to
  // fetchRecipes but left out of the deps, so picking a person re-rendered the
  // chips without ever refetching and the vault kept showing everyone.
  // `memberships` only affects the query when a collection chip is active —
  // it is what narrows the result to that collection's recipe ids. As a raw
  // dependency it is a new array on every load, so the vault refetched each
  // time collections arrived, with nothing about the result changing. The key
  // is empty unless a collection is selected, so those runs stop happening.
  // Count and cover of each collection, for the shelf and the recipe's sheet.
  const summaries = useMemo(() => collectionSummaries(memberships, knownRecipes, recipes), [memberships, knownRecipes, recipes]);
  const summaryOf = useCallback((id: string) => summaries.get(id) ?? EMPTY_SUMMARY, [summaries]);
  const membershipKey = activeCollectionId
    ? memberships
        .filter((m) => m.collection_id === activeCollectionId)
        .map((m) => m.recipe_id)
        .sort()
        .join(',')
    : '';
  // Updated in an effect, not during render: the fetch effect below is declared
  // after this one and so runs after it, which is what keeps the ref current.
  const membershipsRef = useRef(memberships);
  useEffect(() => { membershipsRef.current = memberships; }, [memberships]);

  // What the iPhone Shortcut sent and nobody has opened yet. A recipe that
  // finishes being read while the app is open bumps vaultRefresh, so it
  // appears without a reload.
  const [vaultRefresh, setVaultRefresh] = useState(0);
  const recipeImports = useRecipeImports(user?.id, (saved) => {
    setVaultRefresh((n) => n + 1);
    // Saved before its tags and nutrition: shown as still being worked on, and
    // filled in when they arrive, like a recipe added here.
    for (const id of saved) useRecipeStore.getState().startPolling(id);
  });
  const newImportKey = [...recipeImports.newRecipeIds].sort().join(',');
  useEffect(() => {
    useRecipeStore.getState().setNewImportIds(newImportKey ? newImportKey.split(',') : []);
  }, [newImportKey]);
  // Once the last new recipe has been opened the filter has nothing to show.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!newImportKey && activeFilters.includes(NEW_FROM_IPHONE)) setActiveFilters((f) => f.filter((k) => k !== NEW_FROM_IPHONE));
  }, [newImportKey, activeFilters]);
  const newImportsShown = activeFilters.includes(NEW_FROM_IPHONE) ? newImportKey : '';
  // The same for recipes shown in another style: once none is left (Settings
  // cleared them) the filter has nothing to show.
  const otherStyleKey = useRecipeStore((s) => s.otherStyleIds.join(','));
  const otherStyleShown = activeFilters.includes(OTHER_STYLE) ? otherStyleKey : '';
  // Which recipes show another style than the person's own is kept current
  // here, not in Settings: on sign-in and whenever their style changes (a
  // save), so the filter and Settings' line read the same list. Under Random
  // this is 'random': a recipe with a style of its own does not follow Random,
  // so it counts as shown in another style.
  const ownPictureStyle = settings.sketch_style ?? settings.default_sketch_style ?? 'cezanne';
  useEffect(() => {
    void useRecipeStore.getState().syncPictureStyle(user?.id ?? null, ownPictureStyle);
  }, [user?.id, ownPictureStyle]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!otherStyleKey && activeFilters.includes(OTHER_STYLE)) setActiveFilters((f) => f.filter((k) => k !== OTHER_STYLE));
  }, [otherStyleKey, activeFilters]);
  const openRecipe = (recipe: Recipe) => {
    // As the list holds it now: what the planner, the shopping list or Suggest
    // hands over is a copy from when it was read.
    const current = useRecipeStore.getState().recipes.find((r) => r.id === recipe.id);
    setSelectedRecipe(current ? { ...recipe, ...current } : recipe);
    void recipeImports.markSeen(recipe.id);
  };

  const userId = user?.id ?? null;
  useEffect(() => {
    // A guest on a share link has no vault to search, and the query would come
    // back empty under RLS anyway — so skip the round trip entirely.
    if (isPublicSharePath || isAboutPath) return;
    // Nobody signed in: nothing to load, and nothing of the last person's to
    // keep. This effect runs when the app mounts, which is before sign-in, and
    // it used to load then and never again: under RLS that answer is empty, so
    // after signing in the vault said it was empty until a filter or the
    // search happened to refetch. The person's id is a dependency now, so the
    // list loads when they sign in and reloads if someone else does.
    if (!userId) {
      useRecipeStore.setState({ recipes: [], hasMore: false, loading: true, loadError: false });
      return;
    }
    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    searchTimeoutRef.current = setTimeout(() => {
      fetchRecipes(searchQuery, activeFilters, activeCollectionId, membershipsRef.current, sortBy, activeOwnerId);
    }, 300);
    return () => { if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current); };
    // newImportKey: the New-from-photos filter reads the ids from the store,
    // so a change to them must refetch while that filter is on.
  }, [isPublicSharePath, isAboutPath, userId, searchQuery, activeFilters, activeCollectionId, membershipKey, sortBy, activeOwnerId, fetchRecipes, vaultRefresh, newImportsShown, otherStyleShown]);

  // Pull to refresh on the recipe list (PullToRefresh): the same query as the
  // list shows, without the loading placeholders, plus what feeds the banner,
  // the Inbox badge and the collection chips. A failed list load is said in a
  // toast; the list on screen stays.
  const { refresh: refreshImports } = recipeImports;
  // The list again as it is, without the placeholders: every card's painting
  // is computed per reader, so a change of style shows only once it is read.
  const rereadList = useCallback(() => {
    void fetchRecipes(searchQuery, activeFilters, activeCollectionId, membershipsRef.current, sortBy, activeOwnerId, { quiet: true });
  }, [fetchRecipes, searchQuery, activeFilters, activeCollectionId, sortBy, activeOwnerId]);
  // Saving Settings; a new style of pictures changes every card's painting.
  const handleSaveSettings = useCallback(async (updated: AppSettings) => {
    const before = settings.sketch_style ?? null;
    const saved = await saveSettings(updated);
    if (saved && (updated.sketch_style ?? null) !== before) rereadList();
  }, [settings.sketch_style, saveSettings, rereadList]);
  const refreshVault = useCallback(async () => {
    const [listLoaded] = await Promise.all([
      fetchRecipes(searchQuery, activeFilters, activeCollectionId, membershipsRef.current, sortBy, activeOwnerId, { quiet: true }),
      Promise.resolve(refreshImports()).catch(() => undefined),
      Promise.resolve(fetchInbox()).catch(() => undefined),
      Promise.resolve(fetchCollections()).catch(() => undefined),
    ]);
    if (!listLoaded) toast.error(t('The recipes could not be refreshed. Check the connection and try again.'));
  }, [fetchRecipes, searchQuery, activeFilters, activeCollectionId, sortBy, activeOwnerId, refreshImports, fetchInbox, fetchCollections, t]);

  // "First steps" opens by itself once, for someone whose vault has loaded
  // and is empty: a newly invited person. Anyone with recipes finds it under
  // their account. Marked as seen when shown, like the release notes.
  const loadError = useRecipeStore((s) => s.loadError);
  const vaultIsEmpty = !!userId && !loading && !loadError && recipes.length === 0
    && !searchQuery && activeFilters.length === 0 && !activeCollectionId;
  useEffect(() => {
    if (!userId || !vaultIsEmpty || isPublicSharePath || isAboutPath) return;
    if (hasSeenFirstSteps(userId)) return;
    markFirstStepsSeen(userId);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setIsFirstStepsOpen(true);
  }, [userId, vaultIsEmpty, isPublicSharePath, isAboutPath]);

  function openForm(recipe?: Recipe) {
    setEditingRecipe(recipe ?? null);
    setIsFormOpen(true);
  }

  // Editing the open recipe: the form is nested inside the recipe (as the send
  // form is), so cancelling or saving comes back to the recipe. It used to
  // close the recipe first and leave the person in the list afterwards.
  const editingOpenRecipe = isFormOpen && !!editingRecipe && editingRecipe.id === selectedRecipe?.id;
  // After a save the recipe is drawn afresh (its gallery and text from the
  // store), once the form has closed.
  const [detailVersion, setDetailVersion] = useState(0);
  const savedInForm = useRef(false);
  async function saveFromForm(payload: RecipePayload, editingId?: string) {
    const id = await saveRecipe(payload, editingId);
    if (editingId) {
      setSelectedRecipe((prev) => (prev?.id === editingId ? { ...prev, ...payload } : prev));
      savedInForm.current = true;
    }
    return id;
  }
  function closeForm() {
    setIsFormOpen(false);
    setEditingRecipe(null);
    if (savedInForm.current) {
      savedInForm.current = false;
      setDetailVersion((v) => v + 1);
    }
  }

  // Keyboard shortcut: 'n' opens new recipe form
  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (isNewRecipeKey(e)) openForm();
    }
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, []);

  // Returns whether the write landed. Most callers ignore it, but minting a
  // share link must not copy a URL to the clipboard unless the token was
  // actually saved — handing out a dead link is the bug this feature fixes.
  async function handleUpdateRecipe(id: string, changes: Partial<Recipe>): Promise<boolean> {
    try {
      await updateRecipe(id, changes);
    } catch (err) {
      // Surfaced rather than swallowed: the store now rejects a write that RLS
      // refused, and the open drawer must not keep showing the change either.
      toast.error(err instanceof Error ? translateMessage(err.message) : t('Could not save that change.'));
      return false;
    }
    setSelectedRecipe((prev) => prev?.id === id ? { ...prev, ...changes } : prev);
    return true;
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    try {
      await deleteRecipe(deleteTarget.id);
      forgetRecipe(deleteTarget.id);
      setDeleteTarget(null);
      setSelectedRecipe(null);
    } catch (err) {
      // Nothing else says it: the confirmation stays open and the recipe too.
      toast.error(err instanceof Error ? translateMessage(err.message) : t('Could not delete the recipe.'));
    }
  }

  async function handleAcceptShare(share: Parameters<typeof acceptShare>[0]) {
    const accepted = await acceptShare(share);
    if (!accepted) return;
    // Refresh vault so the new recipes appear, under the search and filters
    // that are on: it used to load everything while they still looked active.
    rereadList();
    if (accepted.kind !== 'collection') return;
    // The shelf must know the new collection before it can be opened.
    await fetchCollections();
    const parts = [
      accepted.copied > 0 ? tn(accepted.copied, '{n} new recipe', '{n} new recipes') : null,
      accepted.alreadyHad > 0 ? tn(accepted.alreadyHad, '{n} you had already', '{n} you had already') : null,
    ].filter(Boolean);
    toast.success(t('"{name}" is now one of your collections.', { name: accepted.collectionName }), {
      description: parts.join(' · ') || undefined,
      action: {
        label: t('Show'),
        onClick: () => {
          // Nothing else narrowing the list, or the collection could look empty.
          setSearchQuery('');
          setActiveFilters([]);
          setActiveOwnerId(null);
          setActiveCollectionId(accepted.collectionId);
          setActiveView('vault');
        },
      },
    });
  }

  if (activeView === 'public_recipe' && publicRecipe) {
    return (
      <>
        <ThemeSync />
        <div className="min-h-screen bg-sk-surface dark:bg-zinc-950 px-3 py-4 sm:p-10 pt-[calc(1rem+var(--safe-top))] font-sans print:p-0 print:bg-white text-sk-on-surface dark:text-foreground">
          <Suspense fallback={<ViewFallback />}>
            <PublicRecipe recipe={publicRecipe} shareToken={shareTokenFromPath || null} />
          </Suspense>
        </div>
      </>
    );
  }

  if (isAboutPath) {
    return (
      <>
        <ThemeSync />
        <Suspense fallback={<ViewFallback />}>
          <AboutPage />
        </Suspense>
      </>
    );
  }

  // Everything below renders behind AuthGate. A visitor following a share link
  // has no account, so a share URL must resolve to its own page (or its own
  // error) before we ever reach that gate.
  if (isPublicSharePath) {
    if (publicLinkMissing || !shareTokenFromPath) {
      return (
        <div className="min-h-screen bg-zinc-50 dark:bg-zinc-950 font-sans text-zinc-900 dark:text-zinc-50 flex items-center justify-center p-6">
          <ThemeSync />
          <div className="max-w-md text-center space-y-4">
            <h1 className="text-3xl font-black">{t("This link isn't available")}</h1>
            <p className="text-zinc-600 dark:text-zinc-400">
              {t('The recipe may have been unshared by its owner, or the link may be incomplete. Ask whoever sent it for a fresh link.')}
            </p>
          </div>
        </div>
      );
    }
    return (
      <div className="min-h-screen bg-zinc-50 dark:bg-zinc-950 font-sans text-zinc-900 dark:text-zinc-50">
        <ViewFallback />
      </div>
    );
  }

  return (
    <AuthGate>
      <div className="min-h-screen bg-zinc-50 dark:bg-zinc-950 font-sans print:p-0 print:bg-white text-zinc-900 dark:text-zinc-50">
        <AppToaster />

        <Layout
          activeView={activeView}
          user={user}
          isAdmin={isAdmin}
          onOpenWhatsNew={changelog.open}
          hasUnreadReleases={changelog.hasUnread}
          inboxCount={inboxCount + linkInvites.length}
          onSetView={setActiveView}
          onOpenSettings={() => setIsSettingsOpen(true)}
          onOpenFirstSteps={() => setIsFirstStepsOpen(true)}
          onOpenSuggest={() => setIsSuggestOpen(true)}
          onAddRecipe={() => openForm()}
          onSignOut={signOut}
        >
          <Suspense fallback={<ViewFallback />}>
          {activeView === 'vault' && <Snowfall />}
          {activeView === 'vault' && (
            <RecipeVault
              recipes={recipes}
              loading={loading}
              processingIds={processingIds}
              searchQuery={searchQuery}
              activeFilters={activeFilters}
              hasMore={hasMore}
              linkedPeople={connectedPeople}
              activeOwnerId={activeOwnerId}
              currentUserId={user?.id ?? null}
              onOwnerChange={setActiveOwnerId}
              recipeLanguages={Object.fromEntries(recipes.map((r) => [r.id, r.preferred_language ?? '']))}
              translationsCache={translationsCache}
              translationsLoading={translationsLoading}
              collections={collections}
              activeCollectionId={activeCollectionId}
              sortBy={sortBy}
              onSortChange={setSortBy}
              onSearchChange={setSearchQuery}
              onFiltersChange={setActiveFilters}
              onCollectionChange={setActiveCollectionId}
              onCreateCollection={async (name) => { await createCollection(name); }}
              onDeleteCollection={async (id) => {
                await deleteCollection(id);
                // The open collection is gone: back to all recipes, not an empty list.
                if (activeCollectionId === id) setActiveCollectionId(null);
              }}
              summaryOf={summaryOf}
              onSendCollection={setSendCollectionTarget}
              onRenameCollection={renameCollection}
              onLoadMore={loadMore}
              onOpenRecipe={openRecipe}
              onToggleFavourite={(r, e) => { e.stopPropagation(); toggleFavourite(r); }}
              newRecipeIds={recipeImports.newRecipeIds}
              onRefresh={refreshVault}
              banner={(
                <ImportBanner
                  newCount={recipeImports.newRecipeIds.size}
                  processing={recipeImports.processing}
                  failed={recipeImports.failed}
                  showingNew={activeFilters.includes(NEW_FROM_IPHONE)}
                  // Just those: other filters could hide the very recipes asked for.
                  onShowNew={() => setActiveFilters([NEW_FROM_IPHONE])}
                  onDismiss={(id) => { void recipeImports.dismiss(id); }}
                />
              )}
            />
          )}

          {activeView === 'planner' && (
            <MealPlanner
              mealPlans={mealPlans}
              translationsCache={translationsCache}
              onAddMealPlan={addMealPlan}
              onRemoveMealPlan={removeMealPlan}
              onUpdateMealPlan={updateMealPlan}
              userId={user?.id ?? null}
              onRefreshMealPlans={fetchMealPlans}
              onOpenRecipe={openRecipe}
            />
          )}

          {activeView === 'shopping' && (
            <ShoppingList
              shoppingList={shoppingList}
              pantryItems={pantryItems}
              isGenerating={isGeneratingShopping}
              mealPlans={mealPlans}
              userId={user?.id ?? null}
              onGenerate={generateShoppingList}
              onUpdateMeal={updateMealPlan}
              onOpenRecipe={openRecipe}
              onAddItem={addItem}
              onToggleItem={toggleItem}
              onDeleteItem={deleteItem}
              onClearAll={clearAll}
              onMoveItemToPantry={moveItemToPantry}
              onMoveItemToShopping={moveItemToShopping}
              onBuyAfterAll={buyAfterAll}
              onDeletePantryItem={deletePantryItem}
              onAddToPantry={addToPantry}
            />
          )}

          {activeView === 'inbox' && (
            <RecipeInbox
              shares={inboxShares}
              linkInvites={linkInvites}
              onAccept={handleAcceptShare}
              onReject={rejectShare}
              onAcceptLink={async (id) => { await acceptLink(id); rereadList(); }}
              onDeclineLink={declineLink}
            />
          )}

          {activeView === 'admin' && <AdminPanel />}
          </Suspense>
        </Layout>

        <Suspense fallback={null}>
        {selectedRecipe && (
          <ErrorBoundary key={selectedRecipe.id}>
          <RecipeDetail
            key={`${selectedRecipe.id}:${detailVersion}`}
            recipe={asRead(selectedRecipe)}
            userId={user?.id}
            ownerLabel={connectedPeople.find((p) => p.userId === selectedRecipe?.user_id)?.label ?? null}
            linkedPeople={connectedPeople}
            preferredLanguage={asRead(selectedRecipe).preferred_language ?? null}
            temperatureUnit={settings.temperature_unit}
            unitSystem={settings.unit_system === 'original' ? 'original' : 'metric'}
            translationsCache={translationsCache}
            // Saved with one's own recipe; a connected account's belongs to
            // its owner, so there the choice is this reader's own.
            onLanguageChange={(lang) => {
              if (selectedRecipe.user_id && userId && selectedRecipe.user_id !== userId) setReaderLanguage(selectedRecipe.id, lang);
              else handleUpdateRecipe(selectedRecipe.id, { preferred_language: lang });
            }}
            onTranslationCached={cacheTranslation}
            onTranslationRemoved={forgetTranslation}
            onClose={() => { setSendTarget(null); setSelectedRecipe(null); }}
            onEdit={(r) => openForm(r)}
            onDelete={setDeleteTarget}
            // The recipe stays open behind the send form. It used to be closed
            // first, which was a workaround: the form was a plain overlay and
            // could not take a click or an Escape while the drawer was up.
            onSend={(r) => setSendTarget(r)}
            nestedDialogs={(sendTarget || editingOpenRecipe) && (
              <Suspense fallback={null}>
                {sendTarget && (
                  <SendRecipeModal
                    subject={{ kind: 'recipe', title: sendTarget.title }}
                    contacts={contacts}
                    isOpen={true}
                    onClose={() => setSendTarget(null)}
                    onSend={(email) => sendShare(sendTarget, email)}
                    nested
                    onRenameContact={renameContact}
                    onHideContact={hideContact}
                  />
                )}
                {editingOpenRecipe && (
                  <RecipeForm
                    isOpen
                    editingRecipe={editingRecipe}
                    onClose={closeForm}
                    onSave={saveFromForm}
                    userId={user?.id}
                  />
                )}
              </Suspense>
            )}
            onUpdateRecipe={handleUpdateRecipe}
            onAddMealPlan={addMealPlan}
            collections={collections}
            recipeCollectionIds={memberships.filter((m) => m.recipe_id === selectedRecipe.id).map((m) => m.collection_id)}
            onAddToCollection={(colId) => addToCollection(colId, selectedRecipe.id, recipePicture(selectedRecipe)?.url ?? null)}
            onRemoveFromCollection={(colId) => removeFromCollection(colId, selectedRecipe.id)}
            onCreateCollection={async (name) => {
              const created = await createCollection(name);
              if (created) await addToCollection(created.id, selectedRecipe.id, recipePicture(selectedRecipe)?.url ?? null);
            }}
            collectionInfo={summaryOf}
            onShowRecipe={(id) => {
              // Read when tapped, not when the drawing began: the recipe has
              // its drawing by now, which a captured list would not show.
              const r = useRecipeStore.getState().recipes.find((x) => x.id === id);
              if (r) openRecipe(r);
            }}
          />
          </ErrorBoundary>
        )}

        {sendCollectionTarget && (
          <SendRecipeModal
            subject={{ kind: 'collection', title: sendCollectionTarget.name, count: summaryOf(sendCollectionTarget.id).count }}
            contacts={contacts}
            isOpen={true}
            onClose={() => setSendCollectionTarget(null)}
            onSend={(email) => sendCollection(sendCollectionTarget, email)}
            onRenameContact={renameContact}
            onHideContact={hideContact}
          />
        )}

        {isFormOpen && !editingOpenRecipe && (
          <RecipeForm
            isOpen={isFormOpen}
            editingRecipe={editingRecipe}
            onClose={closeForm}
            onSave={saveFromForm}
            userId={user?.id}
          />
        )}

        <WhatsNew
          isOpen={changelog.isOpen}
          releases={changelog.isOpen && changelog.unread.length > 0 ? changelog.unread : changelog.releases}
          unreadCount={changelog.unread.length}
          onClose={changelog.close}
        />

        {isSettingsOpen && (
          <SettingsPanel
            isOpen={isSettingsOpen}
            settings={settings}
            isSaving={isSavingSettings}
            onClose={() => setIsSettingsOpen(false)}
            onSave={handleSaveSettings}
            onShowOtherStyle={() => { setIsSettingsOpen(false); setActiveFilters([OTHER_STYLE]); }}
            onPicturesChanged={rereadList}
            isAdmin={isAdmin}
            userEmail={user?.email}
            userId={user?.id}
          />
        )}

        {isFirstStepsOpen && (
          <FirstSteps
            isOpen={isFirstStepsOpen}
            onClose={() => setIsFirstStepsOpen(false)}
            onAddRecipe={() => openForm()}
            onOpenSettings={() => setIsSettingsOpen(true)}
          />
        )}

        {isSuggestOpen && (
          <SuggestModal
            isOpen={isSuggestOpen}
            onClose={() => setIsSuggestOpen(false)}
            onSelectRecipe={openRecipe}
            translationsCache={translationsCache}
          />
        )}

        <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
          <AlertDialogContent className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl">
            <AlertDialogHeader>
              <AlertDialogTitle>{t('Delete Recipe?')}</AlertDialogTitle>
              <AlertDialogDescription>
                {rich(t, 'Are you sure you want to delete <b>"{title}"</b>? This action cannot be undone.', { b: (s) => <strong>{s}</strong> }, { title: deleteTarget?.title ?? '' })}
              </AlertDialogDescription>
            </AlertDialogHeader>
            {/* Two full-size buttons side by side: the default 32 px ones were
                too small to hit with confidence on a phone, for a step that
                cannot be undone. */}
            <AlertDialogFooter className="grid grid-cols-2 gap-3">
              <AlertDialogCancel className="h-11 rounded-full text-base font-semibold">{t('Cancel')}</AlertDialogCancel>
              <AlertDialogAction onClick={handleDelete} className="h-11 rounded-full text-base font-semibold bg-red-500 hover:bg-red-600 text-white">{t('Delete')}</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
        </Suspense>
      </div>
    </AuthGate>
  );
}
