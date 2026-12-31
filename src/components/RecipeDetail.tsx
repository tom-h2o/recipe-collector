import { useState, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { TagIcon, addChipClass, tagClass, tagLabel } from '@/lib/tags';
import { cookButtonLabel } from '@/lib/cookLabel';
import { PenLine, Minus, Plus, Star, Share2, Printer, Flame, Pencil, Trash2, CalendarPlus, Globe, ImageIcon, X, Sparkles, Loader2, Languages, Send, MoreHorizontal, Tag, Salad, FolderOpen, Link2Off, Check, MessageCircleQuestion, ChevronRight, ClipboardCopy } from 'lucide-react';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { parseIngredients } from '@/lib/recipeUtils';
import { carryAmount, localAmount, shownAmount, type UnitSystem } from '@/lib/amounts';
import { withGroupFrom } from '@/lib/ingredientGroups';
import { apiFetch } from '@/lib/api';
import { supabase } from '@/lib/supabase';
import { convertTemperaturesInText } from '@/lib/temperatureUtils';
import { MEAL_TYPES, DEFAULT_MEAL_TYPE, LANGUAGES, TAG_GROUPS } from '@/lib/constants';
import type { Recipe, RecipeImage, RecipeTranslation, Collection, LinkedPerson } from '@/types';
import { CookMode } from '@/components/CookMode';
import { AskRecipeSheet } from '@/components/AskRecipeSheet';
import { CollectionsSheet } from '@/components/CollectionsSheet';
import { EMPTY_SUMMARY, type CollectionSummary } from '@/lib/collectionCovers';
import { Button } from '@/components/ui/button';
import { RecipeGallery } from '@/components/RecipeGallery';
import { useRecipeRatings } from '@/hooks/useRecipeRatings';
import { useRecipeTranslations } from '@/hooks/useRecipeTranslations';
import { AnchoredMenu } from '@/components/AnchoredMenu';
import { usePrintTitle } from '@/hooks/usePrintTitle';
import { RecipePrintSheet } from '@/components/RecipePrintSheet';
import { useRecipeImages } from '@/hooks/useRecipeImages';
import { useDrawingOn } from '@/hooks/useDrawingOn';
import { pictureViewOpen, usePictureView } from '@/hooks/usePictureView';
import { PictureCollageTile } from '@/components/pictures/PictureCollageTile';
import { PictureOverview } from '@/components/pictures/PictureOverview';
import { StyleLabel } from '@/components/pictures/StyleLabel';
import { peopleNames, recipeAsSeen } from '@/lib/pictureStyles';
import { coverChoice, ownerShowsOf } from '@/lib/coverChoice';
import { adoptRecipe } from '@/lib/adoptRecipe';
import { planDays } from '@/lib/planDays';
import { IngredientTable, NutritionTiles, RecipeColumns, RecipeHero, RecipeTimes, SectionLabel, SourceLink, StepList } from '@/components/recipe/RecipeParts';
import { useT, tn, dateLocale, translateMessage, getLanguage } from '@/i18n';
import { yieldWord } from '@/lib/yieldUnits';
import { YieldIcon } from '@/components/recipe/YieldIcon';
import { firstAskQuestion } from '@/lib/askStarters';
import { cn } from '@/lib/utils';
import { isPhoneWidth, useContentSwipeToClose, useSwipeToClose } from '@/hooks/useSwipeToClose';
import { recipePicture } from '../../shared/recipePicture';
import { recipeForChat } from '@/lib/recipeForChat';
import { useCookedHistory } from '@/hooks/useCookedHistory';
import { UNDO_MS } from '@/hooks/usePendingDelete';
import { CookedLine, CookedTodayButton } from '@/components/CookedLine';
import { CookedHistorySheet } from '@/components/CookedHistorySheet';
import { TranslationForm } from '@/components/TranslationForm';
import { translationText } from '@/lib/translationText';

interface Props {
  recipe: Recipe | null;
  preferredLanguage: string | null;
  temperatureUnit?: 'C' | 'F';
  /** Metric: cups, ounces and pounds as grams or millilitres with "≈" (src/lib/amounts.ts). */
  unitSystem?: UnitSystem;
  translationsCache?: Record<string, RecipeTranslation>;
  onLanguageChange: (lang: string | null) => void;
  onTranslationCached: (recipeId: string, langCode: string, t: RecipeTranslation) => void;
  /** The counterpart: a translation was deleted and must not be served from memory again. */
  onTranslationRemoved?: (recipeId: string, langCode: string) => void;
  onClose: () => void;
  onEdit: (r: Recipe) => void;
  onDelete: (r: Recipe) => void;
  onSend?: (r: Recipe) => void;
  /**
   * Dialogs that open on top of this one, such as the send-to-a-friend form.
   * They are rendered inside this dialog's own tree on purpose: two modal
   * dialogs side by side each treat the other as "outside", so each hides the
   * other from assistive technology and Escape closes the wrong one. Nested,
   * the upper one is on top, and closing it leaves the recipe open.
   */
  nestedDialogs?: ReactNode;
  /** Resolves to whether the write landed; false means RLS refused it and a toast was already shown. */
  onUpdateRecipe: (id: string, changes: Partial<Recipe>) => Promise<boolean>;
  userId?: string | null;
  /** Nickname of the linked person who owns this recipe, when it is not the viewer's. */
  ownerLabel?: string | null;
  /** Connected accounts, used to name whoever else has rated this recipe. */
  linkedPeople?: LinkedPerson[];
  /** Date and meal both null: planned without a day yet. */
  onAddMealPlan?: (date: string | null, mealType: string | null, recipeId: string) => Promise<void>;
  collections?: Collection[];
  recipeCollectionIds?: string[];
  onAddToCollection?: (collectionId: string) => Promise<void>;
  onRemoveFromCollection?: (collectionId: string) => Promise<void>;
  /** Makes a collection with this name and puts this recipe into it. */
  onCreateCollection?: (name: string) => Promise<void>;
  /** A collection's cover pictures and size, for the collections sheet. */
  collectionInfo?: (id: string) => CollectionSummary;
  /** Opens a recipe again: the drawing finished after it was closed. */
  onShowRecipe?: (id: string) => void;
}

/** One look for every row in the options menu, so they read as one list. */
const MENU_ITEM =
  'flex items-center gap-2.5 w-full px-3 py-2 rounded-xl text-sm font-medium font-sans text-left transition-colors disabled:opacity-50 ' +
  'text-sk-on-surface-variant dark:text-muted-foreground hover:bg-sk-surface-low dark:hover:bg-muted hover:text-sk-primary dark:hover:text-primary';

/** For the two that take something away. */
const MENU_ITEM_DANGER =
  'flex items-center gap-2.5 w-full px-3 py-2 rounded-xl text-sm font-medium font-sans text-left transition-colors disabled:opacity-50 ' +
  'text-sk-on-surface-variant dark:text-muted-foreground hover:bg-destructive/10 hover:text-destructive';

/** A recipe belonging to a linked account: readable, never writable. */
function isLinkedRecipe(recipe: Recipe | null, userId?: string | null): boolean {
  return !!recipe && !!userId && !!recipe.user_id && recipe.user_id !== userId;
}

/** The add-to-plan form's choice for a dish without a day yet. */
const NO_DAY = 'no-day';

export function RecipeDetail({ recipe, preferredLanguage, temperatureUnit = 'C', unitSystem = 'metric', translationsCache, onLanguageChange, onTranslationCached, onTranslationRemoved, onClose, onEdit, onDelete, onSend, nestedDialogs, onUpdateRecipe, userId, ownerLabel, linkedPeople = [], onAddMealPlan, collections, recipeCollectionIds, onAddToCollection, onRemoveFromCollection, onCreateCollection, collectionInfo, onShowRecipe }: Props) {
  const t = useT();
  // On a phone the recipe is a full page that closes when pulled down from its
  // top, like the app's sheets. handleClose is defined further down, after the
  // early return, so the hook reaches it through a ref.
  const closeRef = useRef<() => void>(() => {});
  const contentSwipe = useContentSwipeToClose(() => closeRef.current(), isPhoneWidth);
  const handleSwipe = useSwipeToClose(() => closeRef.current(), isPhoneWidth);
  const baseServings0 = recipe?.original_servings || recipe?.servings || 1;
  const [scaledServings, setScaledServings] = useState(baseServings0);
  const [collectionsOpen, setCollectionsOpen] = useState(false);
  const [aiIngredients, setAiIngredients] = useState<{ amount: string; name: string; details: string }[] | null>(null);
  const [isAiScaling, setIsAiScaling] = useState(false);
  const aiScaleRequest = useRef<AbortController | null>(null);
  const [isCookMode, setIsCookMode] = useState(false);
  // Cooked history (migration 0097): the reader's own days, never the owner's.
  const cooked = useCookedHistory(recipe?.id ?? '', { last: recipe?.last_cooked ?? null, count: recipe?.cooked_count ?? 0 });
  const [cookedSheetOpen, setCookedSheetOpen] = useState(false);
  // The translation editor, open over the recipe (0099).
  const [editingTranslation, setEditingTranslation] = useState(false);
  /** "Cooked today", from the line, after the last step or after cook mode. */
  const markCooked = async () => {
    if (cooked.cookedToday) {
      toast.success(t('Already marked as cooked today.'));
      return;
    }
    try {
      const outcome = await cooked.markToday();
      if (outcome === 'added') {
        toast.success(t('Marked as cooked today'), {
          duration: UNDO_MS,
          action: { label: t('Undo'), onClick: () => { void cooked.undoMark().catch(() => toast.error(t('That did not work. Try again.'))); } },
        });
      } else {
        toast.success(t('Already marked as cooked today.'));
      }
    } catch {
      toast.error(t('That did not work. Try again.'));
    }
  };
  /** Cook mode closed: after its last step, and with today not marked, offer it once. */
  const closeCookMode = (reachedEnd: boolean) => {
    setIsCookMode(false);
    if (reachedEnd && !cooked.cookedToday) {
      toast(t('Mark as cooked today?'), { duration: 8000, action: { label: t('Cooked today'), onClick: () => { void markCooked(); } } });
    }
  };
  const { images, busy: galleryBusy, fetchImages, addImages, deleteImage } = useRecipeImages(recipe?.id ?? null, userId ?? null);
  const { myRating, otherRatings, busy: ratingBusy, setRating } = useRecipeRatings(recipe?.id ?? null, userId ?? null);
  // Which languages already exist in the cache, so the picker can say which
  // ones are free to open and which would cost another Gemini call.
  const { languages: cachedLanguages, removing: removingLanguage, remove: removeTranslation, update: updateTranslation, refresh: refreshTranslations } =
    useRecipeTranslations(recipe?.id ?? null, !isLinkedRecipe(recipe, userId));

  useEffect(() => { fetchImages(); }, [fetchImages]);

  // A recipe from a linked account is read-only: RLS refuses writes, so the
  // owner-only controls are disabled rather than left to fail on click.
  const isLinked = isLinkedRecipe(recipe, userId);
  const [adopting, setAdopting] = useState(false);

  // ---- Public share link -------------------------------------------------
  // The link is keyed on a random token, not on recipe.id, so sharing is
  // opt-in and revocable. Setting the token back to null takes the link down.
  const [shareBusy, setShareBusy] = useState(false);
  const shareToken = recipe?.public_share_token ?? null;
  const shareUrl = shareToken ? `${window.location.origin}/r/${shareToken}` : null;

  async function copyToClipboard(url: string, created: boolean) {
    try {
      await navigator.clipboard.writeText(url);
      toast.success(created ? t('Public link created and copied') : t('Public link copied'));
    } catch {
      // Clipboard access can be refused (insecure context, denied permission).
      // The link still exists, so say so rather than implying a failure.
      toast.success(created ? t('Public link created') : t('Public link ready'), {
        description: url,
      });
    }
  }

  async function handleCreateShareLink() {
    if (!recipe || shareBusy) return;
    setShareBusy(true);
    try {
      const token = crypto.randomUUID();
      // Copy only after the token is actually stored. Copying first is how the
      // old button came to hand out links that led to a login screen.
      const saved = await onUpdateRecipe(recipe.id, { public_share_token: token });
      if (!saved) return;
      await copyToClipboard(`${window.location.origin}/r/${token}`, true);
    } finally {
      setShareBusy(false);
      setShowMoreOptions(false);
    }
  }

  async function handleStopSharing() {
    if (!recipe || shareBusy) return;
    setShareBusy(true);
    try {
      const saved = await onUpdateRecipe(recipe.id, { public_share_token: null });
      if (saved) toast.success(t('Link turned off. Anyone holding it now sees nothing.'));
    } finally {
      setShareBusy(false);
      setShowMoreOptions(false);
    }
  }

  async function handleAdopt() {
    if (!recipe || !userId) return;
    setAdopting(true);
    try {
      await adoptRecipe(recipe as unknown as Record<string, unknown>, userId);
      toast.success(t('Saved to your recipes'));
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? translateMessage(err.message) : t('Could not save the recipe.'));
    } finally {
      setAdopting(false);
    }
  }

  /**
   * Deletes a photo from the gallery. Paintings are not photos (migration
   * 0093): they are deleted, by the owner, from the overview.
   */
  function handleDeleteImage(image: RecipeImage) {
    void deleteImage(image);
  }

  /** Points the recipe at a different picture. The previous one stays in the gallery. */
  async function setCoverImage(image: { url: string }) {
    if (!recipe) return;
    const patch = coverChoice({ kind: 'photo', url: image.url }, {
      isOwner: !isLinked,
      ownerCover: recipe.image_url ?? null,
      ownerShows: ownerShowsOf(recipe, pictures.view),
    });
    // The choice first: it is refused while a New scene or a Repaint is under
    // way, and then the recipe's cover must not move either.
    if (!(await pictures.chooseCover(patch))) {
      toast.error(t('Could not save your choice.'));
      return;
    }
    // The owner's choice is the recipe's cover, shown whatever it is (migration 0085);
    // a reader's is a row of their own, and never touches the recipe.
    if (!isLinked && !(await onUpdateRecipe(recipe.id, { image_url: image.url, cover_shows_dish: true }))) return;
    toast.success(t('Recipe image updated'));
  }
  const [showLangPicker, setShowLangPicker] = useState(false);
  const cachedTranslation = recipe && preferredLanguage
    ? translationsCache?.[`${recipe.id}:${preferredLanguage}`] ?? null
    : null;
  const [translation, setTranslation] = useState<RecipeTranslation | null>(cachedTranslation);

  // Names the saved PDF after the recipe, in whichever language is shown.
  usePrintTitle((typeof translation?.title === 'string' ? translation.title : null) || recipe?.title);
  /**
   * The language a translation is being made for, if any. While it is set the
   * recipe goes on showing what it showed before: the display language only
   * changes once a translation exists.
   */
  const [pendingLanguage, setPendingLanguage] = useState<string | null>(null);
  const translateRequest = useRef<AbortController | null>(null);
  const [showAddPlan, setShowAddPlan] = useState(false);
  const [planMeal, setPlanMeal] = useState<string>(DEFAULT_MEAL_TYPE);
  const [isAddingToPlan, setIsAddingToPlan] = useState(false);
  const [showMoreOptions, setShowMoreOptions] = useState(false);
  // "Ask about this recipe": the sheet, and the conversation inside it, which
  // lasts as long as the recipe stays open (the sheet is keyed by its id).
  const [showAsk, setShowAsk] = useState(false);
  const moreButtonRef = useRef<HTMLButtonElement>(null);
  const [showTagEditor, setShowTagEditor] = useState(false);
  const [notesValue, setNotesValue] = useState(recipe?.notes || '');
  const [isRegeneratingTags, setIsRegeneratingTags] = useState(false);
  // Whether this recipe is still open when a picture comes back.
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);
  const drawingOn = useDrawingOn();
  // Pictures of the dish in every style (migration 0093): what this person
  // sees, the overview of every style and scene, and the label on the picture.
  const pictures = usePictureView(recipe?.id ?? '', !!recipe);
  const [overviewOpen, setOverviewOpen] = useState(false);
  // A picture asked for from the menu: its failure is said under the photos,
  // where it would have appeared, while the overview is closed.
  const [createdFromMenu, setCreatedFromMenu] = useState(false);
  const names = useMemo(() => peopleNames(linkedPeople), [linkedPeople]);
  const [isRegeneratingNutrition, setIsRegeneratingNutrition] = useState(false);

  // Sync notes when a different recipe is opened
  useEffect(() => { setNotesValue(recipe?.notes || ''); }, [recipe?.id, recipe?.notes]);
  useEffect(() => { setShowAsk(false); }, [recipe?.id]);

  /**
   * Shows the stored translation for the recipe's display language.
   *
   * This never makes a translation. It used to: opening a recipe whose display
   * language had no stored translation started one by itself, on every open,
   * and locked the whole language picker until it came back. A recipe got into
   * that state whenever a translation failed or was deleted, because the
   * display language was saved *before* the translation existed. The result
   * was a recipe that spent an AI call each time it was opened and, while the
   * call ran, offered no way back to a language that worked.
   *
   * Now: a stored translation is shown; a display language with nothing behind
   * it is quietly put back to the original. Making a translation takes a
   * click (see handleTranslate).
   */
  useEffect(() => {
    if (!recipe || !preferredLanguage) { setTranslation(null); return; }
    const origLang = recipe.original_language ?? 'en';
    if (preferredLanguage === origLang) { setTranslation(null); return; }

    // In memory already: no flash of the original language.
    const cached = translationsCache?.[`${recipe.id}:${preferredLanguage}`];
    if (cached) { setTranslation(cached); return; }

    let cancelled = false;
    void supabase
      .from('recipe_translations')
      .select('*')
      .eq('recipe_id', recipe.id)
      .eq('language_code', preferredLanguage)
      .maybeSingle()
      .then(({ data, error }) => {
        if (cancelled) return;
        // Not read is not the same as not there: the choice stays.
        if (error) { setTranslation(null); return; }
        if (data) {
          setTranslation(data as RecipeTranslation);
          onTranslationCached(recipe.id, preferredLanguage, data as RecipeTranslation);
        } else {
          setTranslation(null);
          onLanguageChange(null);
        }
      });

    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recipe?.id, preferredLanguage]);

  // A translation still on its way when the drawer closes has nowhere to land.
  useEffect(() => () => { translateRequest.current?.abort(); }, []);

  const planDates = planDays(7).map(({ value, date }, i) => ({
    value,
    label: i === 0 ? t('Today') : i === 1 ? t('Tomorrow') : date.toLocaleDateString(dateLocale(), { weekday: 'short', month: 'short', day: 'numeric' }),
  }));
  const [planDate, setPlanDate] = useState(planDates[0].value);

  if (!recipe) return null;
  const inCollections = (collections ?? []).filter((c) => recipeCollectionIds?.includes(c.id));

  // The picture as this person sees it, following a choice in the overview at once.
  const view = pictures.view;
  const shownPicture = recipePicture(recipeAsSeen(recipe, view));
  const seenScene = pictures.scenes.find((s) => s.id === view?.scene_id) ?? null;
  // The gallery's way into the overview whenever the recipe has a scene, seen
  // or not: an owner does not see a scene a connected account painted until
  // they choose it there. The newest one with a picture stands in.
  const collageScene = seenScene ?? pictures.scenes.find((s) => s.pictures.length > 0) ?? pictures.scenes[0] ?? null;
  // Said on the picture whenever it is the painting: its style and variant, and
  // "for this recipe only" when the person chose the style for this recipe.
  const styleHere = shownPicture?.kind === 'sketch' && view?.style ? view.style : null;
  const styleOnlyHere = !!view?.recipe_style && view.style === view.recipe_style && view.recipe_style !== view.own_style;
  const painting = pictures.busy === 'new-scene' || pictures.busy === 'repaint';

  const baseServings = recipe.original_servings || recipe.servings || 1;
  const isScaled = scaledServings !== baseServings;
  const scale = scaledServings / baseServings;

  function changeServings(n: number) {
    setScaledServings(n);
    setAiIngredients(null); // math scaling until AI Scale is clicked again
    // An answer on its way is for the number that was; it must not land here.
    aiScaleRequest.current?.abort();
    aiScaleRequest.current = null;
    setIsAiScaling(false);
  }

  async function handleAiScale() {
    if (!recipe) return;
    const request = new AbortController();
    aiScaleRequest.current = request;
    setIsAiScaling(true);
    try {
      const res = await apiFetch('/api/scale', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recipeId: recipe.id,
          ingredients: parsed,
          currentServings: baseServings,
          targetServings: scaledServings,
        }),
        signal: request.signal,
      });
      if (!res.ok) throw new Error('Scale request failed');
      const data = await res.json() as { ingredients: { amount: string; name: string; details: string }[]; cached: boolean };
      if (request.signal.aborted) return;
      setAiIngredients(data.ingredients);
      if (!data.cached) toast.success(t('AI rounded the quantities — looking good!'));
    } catch {
      if (!request.signal.aborted) toast.error(t('AI scaling failed.'));
    } finally {
      if (!request.signal.aborted) setIsAiScaling(false);
    }
  }

  /**
   * Throws away one cached translation.
   *
   * If the reader is currently looking at that language there is nothing left
   * to render, so the recipe drops back to its original rather than sitting on
   * a translation that no longer exists.
   */
  async function handleRemoveTranslation(langCode: string, label: string) {
    if (!recipe) return;
    const wasShowing = preferredLanguage === langCode;
    const removed = await removeTranslation(langCode);
    if (!removed) {
      toast.error(t('Could not delete the {language} translation.', { language: label }));
      return;
    }
    // The copy in memory goes too, or picking the language again would show
    // the translation that was just deleted instead of making a new one.
    onTranslationRemoved?.(recipe.id, langCode);
    if (wasShowing) {
      setTranslation(null);
      onLanguageChange(null);
    }
    toast.success(t('{language} translation deleted. Choose the language again for a fresh one.', { language: label }));
  }

  /** Stops a translation that is being made, if there is one. */
  function cancelPendingTranslation() {
    translateRequest.current?.abort();
    translateRequest.current = null;
    setPendingLanguage(null);
  }

  /**
   * A language chip was chosen.
   *
   * Every chip stays usable while a translation is being made, and choosing
   * any of them abandons it. There must always be a way back to a language
   * that works: translating can take a minute or more, and the picker used to
   * be disabled for the whole of it.
   */
  function handleTranslate(langCode: string) {
    if (!recipe) return;
    const origLang = recipe.original_language ?? 'en';
    cancelPendingTranslation();

    // The original, or the language already on screen: back to the original.
    if (langCode === origLang || preferredLanguage === langCode) {
      setTranslation(null);
      if (preferredLanguage) onLanguageChange(null);
      return;
    }

    // Already translated: switching is free and immediate.
    if (translationsCache?.[`${recipe.id}:${langCode}`] || cachedLanguages.includes(langCode)) {
      onLanguageChange(langCode);
      return;
    }

    // Needs making. The display language is saved only when it succeeds, so a
    // failed or abandoned translation leaves the recipe as it was.
    const request = new AbortController();
    translateRequest.current = request;
    setPendingLanguage(langCode);

    apiFetch('/api/translate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: request.signal,
      // The server reads the text from the recipe itself (api/translate.ts).
      body: JSON.stringify({ recipeId: recipe.id, targetLanguage: langCode }),
    })
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        if (!res.ok) throw new Error(data?.error ?? 'Translation failed.');
        return data as RecipeTranslation & { cached: boolean; detectedSourceLanguage?: string };
      })
      .then((data) => {
        if (request.signal.aborted) return;
        onTranslationCached(recipe.id, langCode, data);
        // The picker's "already translated" ticks come from the table, so a
        // freshly created translation has to be picked up here too.
        refreshTranslations();
        onLanguageChange(langCode);
        if (!data.cached) toast.success(t('Recipe translated!'));
        // The owner's to write: a reader's attempt only brought an error message.
        if (data.detectedSourceLanguage && !recipe.original_language && !isLinked) {
          onUpdateRecipe(recipe.id, { original_language: data.detectedSourceLanguage });
        }
      })
      .catch((err: unknown) => {
        if (request.signal.aborted) return;
        toast.error(err instanceof Error ? translateMessage(err.message) : t('Translation failed.'));
      })
      .finally(() => {
        if (translateRequest.current === request) {
          translateRequest.current = null;
          setPendingLanguage(null);
        }
      });
  }

  async function handleRegenerateTags() {
    if (!recipe) return;
    setIsRegeneratingTags(true);
    try {
      const res = await apiFetch('/api/tag', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recipeId: recipe.id,
          title: recipe.title,
          description: recipe.description,
          ingredients: parseIngredients(recipe.ingredients),
          instructions: recipe.instructions,
        }),
      });
      if (!res.ok) throw new Error();
      const data = await res.json() as { tags: string[] };
      onUpdateRecipe(recipe.id, { tags: data.tags });
      toast.success(t('Tags updated!'));
    } catch {
      toast.error(t('Failed to regenerate tags.'));
    } finally {
      setIsRegeneratingTags(false);
    }
  }

  /**
   * "Create a picture" (migration 0093): the first scene of a recipe that has
   * none, in the person's own style, painted for everyone who sees it, so a
   * connected account may ask for it too. Later scenes and other styles are
   * the overview's. The progress is a tile where the picture will appear:
   * the sheet scrolls down to it.
   */
  async function handleCreatePicture() {
    if (!recipe) return;
    const made = recipe;
    setCreatedFromMenu(true);
    requestAnimationFrame(() => {
      document.getElementById('recipe-gallery')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
    // Set only when the request failed: nothing sent (another action was under way) says nothing.
    const failed: { message?: string | null } = {};
    const ok = await pictures.newScene({ onFailure: (message) => { failed.message = message; } });
    if (mountedRef.current) return;
    // Closed in the meantime: the one case worth a notification. Opened
    // again since, the collage says it; a failure is said either way, in
    // the server's words (a used-up allowance says so).
    if (ok && pictureViewOpen(made.id)) return;
    if (ok) {
      toast.success(t('The picture for “{title}” is ready.', { title: made.title }), {
        action: onShowRecipe ? { label: t('Show'), onClick: () => onShowRecipe(made.id) } : undefined,
      });
    } else if ('message' in failed) {
      toast.error(failed.message ?? t('The picture could not be created. The recipe stays as it was.'));
    }
  }

  function openOverview() {
    setCreatedFromMenu(false);
    setOverviewOpen(true);
  }

  async function handleRegenerateNutrition() {
    if (!recipe) return;
    setIsRegeneratingNutrition(true);
    try {
      const res = await apiFetch('/api/nutrition', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recipeId: recipe.id,
          title: recipe.title,
          ingredients: parseIngredients(recipe.ingredients),
          servings: recipe.servings,
        }),
      });
      if (!res.ok) throw new Error();
      const data = await res.json() as { nutrition: Recipe['nutrition'] };
      onUpdateRecipe(recipe.id, { nutrition: data.nutrition });
      toast.success(t('Nutrition updated!'));
    } catch {
      toast.error(t('Failed to regenerate nutrition.'));
    } finally {
      setIsRegeneratingNutrition(false);
    }
  }

  const parsed = parseIngredients(recipe.ingredients);

  /**
   * Exactly what the ingredient table renders — scaled, AI-scaled or translated.
   * Derived once so the printed sheet cannot drift from the screen: printing a
   * recipe scaled to 6 servings must not hand back the original quantities.
   */
  // The number is always the original's (amounts belong to the recipe, not
  // to a language): a translation supplies only the words around it.
  const shownLanguage = translation?.language_code ?? recipe.original_language ?? null;
  const displayIngredients = parsed.map((ing, i) => {
    const aiIng = aiIngredients?.[i];
    const translatedIng = translation?.ingredients?.[i];
    const rawDetails = typeof translatedIng?.details === 'string' ? translatedIng.details : ing.details;
    const name = typeof translatedIng?.name === 'string' ? translatedIng.name : ing.name;
    const shown = aiIng
      ? { amount: aiIng.amount }
      : shownAmount({
        original: ing.amount ?? '',
        translated: translation ? (typeof translatedIng?.amount === 'string' ? translatedIng.amount : null) : undefined,
        name: `${ing.name} ${name}`,
        details: `${ing.details ?? ''} ${rawDetails ?? ''}`,
        scale,
        to: shownLanguage,
        system: unitSystem,
        cupGrams: ing.cup_grams,
      });
    return {
      amount: shown.amount || '',
      ...('asWritten' in shown && shown.asWritten ? { asWritten: shown.asWritten } : {}),
      ...('estimated' in shown && shown.estimated ? { estimated: true } : {}),
      name,
      details: rawDetails ? convertTemperaturesInText(rawDetails, temperatureUnit) : (rawDetails ?? ''),
      group: withGroupFrom(translatedIng, ing),
    };
  });
  const rawInstructions = (typeof translation?.instructions === 'string' ? translation.instructions : recipe.instructions) ?? '';
  const displayInstructions = convertTemperaturesInText(rawInstructions, temperatureUnit) ?? '';
  const steps = displayInstructions.split(/\n+/).map((s) => s.trim()).filter(Boolean);

  async function handleAddToPlan() {
    if (!onAddMealPlan || !recipe) return;
    setIsAddingToPlan(true);
    try {
      if (planDate === NO_DAY) {
        await onAddMealPlan(null, null, recipe.id);
        toast.success(t('Added to the plan, without a day yet'));
      } else {
        await onAddMealPlan(planDate, planMeal, recipe.id);
        toast.success(t('Added to {meal} on {day}', { meal: t(planMeal), day: planDates.find((d) => d.value === planDate)?.label ?? '' }));
      }
      setShowAddPlan(false);
    } catch {
      toast.error(t('Failed to add to meal plan.'));
    } finally {
      setIsAddingToPlan(false);
    }
  }

  /**
   * ⋯ → Copy for an AI chat: the recipe as shown (scaled, translated, °C or
   * °F) as plain text, to paste into Claude or another assistant and talk
   * about while cooking. Reads only, so a connected account's recipe has it
   * too; nothing goes to the server.
   */
  async function handleCopyForChat() {
    if (!recipe) return;
    setShowMoreOptions(false);
    try {
      const text = recipeForChat({
        title: (typeof translation?.title === 'string' ? translation.title : null) || recipe.title,
        // As the screen shows it: a translation without one shows none.
        description: translation ? translation.description : recipe.description,
        servings: recipe.servings ? scaledServings : null,
        yieldUnit: recipe.yield_unit,
        prepMins: recipe.prep_time_mins,
        cookMins: recipe.cook_time_mins,
        tags: recipe.tags,
        ingredients: displayIngredients,
        instructions: displayInstructions,
        notes: notesValue,
        sourceName: recipe.source_name,
        sourceUrl: recipe.source_url,
      });
      // Missing over plain http, refused when the browser does not allow it.
      // Nothing is awaited before it, so Safari still counts the tap.
      await navigator.clipboard.writeText(text);
      toast.success(t('Copied. Paste it into your AI chat.'));
    } catch {
      toast.error(t('Could not copy. Your browser did not allow it.'));
    }
  }

  function handleClose() {
    if (recipe && notesValue !== (recipe.notes || '')) {
      onUpdateRecipe(recipe.id, { notes: notesValue });
    }
    onClose();
  }
  // Read only from a touch handler, never while rendering.
  closeRef.current = handleClose;

  return (
    <>
    {/* Only rendered to paper. Portalled to <body>, which is what lets the print
        rules hide the entire app with one selector. */}
    <RecipePrintSheet
      recipe={recipe}
      ingredients={displayIngredients}
      servings={scaledServings}
      title={typeof translation?.title === 'string' ? translation.title : undefined}
      description={typeof translation?.description === 'string' ? translation.description : undefined}
      instructions={displayInstructions}
    />

    <Dialog open={!!recipe} onOpenChange={(open) => !open && handleClose()}>
      <DialogContent
        showCloseButton={false}
        data-sheet
        className={cn(
          // Phone: a sheet over the list, from just below the status bar to
          // the bottom edge, rounded on top with a handle, like the app's
          // other sheets. It was a card 95 % wide with the list showing above
          // and below, then the whole screen edge to edge, which did not read
          // as something to pull down. It slides up from the bottom and closes
          // when pulled down by its handle (useSwipeToClose) or from the top
          // of its content (useContentSwipeToClose).
          'inset-x-0 top-[calc(var(--safe-top)+0.625rem)] bottom-0 translate-x-0 translate-y-0 w-full max-w-none h-auto rounded-t-3xl rounded-b-none ring-0 gap-0 shadow-xl',
          'duration-200 data-open:zoom-in-100 data-closed:zoom-out-100 data-open:slide-in-from-bottom-1/4 data-closed:slide-out-to-bottom-1/4',
          'overflow-hidden bg-white dark:bg-card border-0 p-0',
          // From sm: the centred card over the list, as before.
          'sm:inset-auto sm:top-[var(--dialog-top)] sm:left-1/2 sm:-translate-x-1/2 sm:-translate-y-1/2 sm:h-auto sm:max-w-[780px] sm:rounded-3xl sm:shadow-ambient sm:shadow-[0_24px_80px_rgba(47,49,46,0.12)]',
          'sm:duration-100 sm:data-open:slide-in-from-bottom-0 sm:data-closed:slide-out-to-bottom-0 sm:data-open:zoom-in-95 sm:data-closed:zoom-out-95',
        )}
      >
        {/* The handle, over the picture: white with a shadow so it reads on
            any photo. Its grab zone is wider than the bar, and pulling it
            closes the sheet whether or not the content is scrolled. */}
        <div
          {...handleSwipe}
          data-sheet-grab
          aria-hidden="true"
          className="sm:hidden absolute top-0 left-1/2 -translate-x-1/2 z-20 flex h-6 w-28 items-start justify-center touch-none cursor-grab print:hidden"
        >
          <div className="mt-2 h-1 w-10 rounded-full bg-white/85 shadow-[0_1px_3px_rgba(0,0,0,0.35)]" />
        </div>
        {/* Fixed close button — always visible, never scrolls away. */}
        <button
          onClick={handleClose}
          className="absolute top-3 right-[calc(var(--safe-right)+0.75rem)] z-20 grid size-9 place-items-center rounded-full glass glass-dark glass-disc text-white print:hidden"
          title={t('Close')}
        >
          <X className="size-[18px]" strokeWidth={2.25} aria-hidden="true" />
        </button>
        <div
          ref={contentSwipe}
          data-sheet-body
          className="overflow-y-auto overscroll-contain h-full sm:h-auto sm:max-h-[var(--dialog-max-h)] pb-[var(--safe-bottom)] pl-[var(--safe-left)] pr-[var(--safe-right)] sm:p-0"
        >
        <div className="flex flex-col">
          <RecipeHero
            imageUrl={shownPicture?.url}
            title={recipe.title}
            className="h-48 rounded-t-3xl"
            label={styleHere && <StyleLabel style={styleHere} variant={view?.variant ?? null} recipeOnly={styleOnlyHere} onOpen={openOverview} />}
          />
          <div className="p-4 sm:p-6 md:p-10 space-y-6 sm:space-y-8">
            <DialogHeader className="text-left space-y-2">
              <DialogTitle className="font-serif text-2xl sm:text-3xl md:text-[2.25rem] font-bold tracking-tight text-sk-on-surface dark:text-foreground leading-tight">
                {translation ? String(translation.title ?? recipe.title) : recipe.title}
              </DialogTitle>
              <CookedLine
                last={cooked.last}
                count={cooked.count}
                cookedToday={cooked.cookedToday}
                busy={cooked.busy}
                onOpenHistory={() => setCookedSheetOpen(true)}
                onMark={() => { void markCooked(); }}
              />
              {/*
                Ordered by how often each is reached for, not by how many fit.
                Cooking is why a recipe gets opened, so it is the one labelled
                button; translate, meal plan and send are a tap away; everything
                rarer — and everything destructive — is behind the menu.

                This bar carried nine equal icons, with Cook, Delete and Print
                indistinguishable from one another.
              */}
              <div className="flex items-center gap-2 flex-wrap pt-1 print:hidden">
                <button
                  onClick={() => setIsCookMode(true)}
                  className="inline-flex items-center gap-2 pl-4 pr-5 py-2.5 rounded-full bg-sk-primary hover:bg-sk-primary-container dark:bg-primary dark:hover:bg-primary/90 text-white dark:text-primary-foreground font-semibold font-sans text-sm transition-colors"
                >
                  <Flame className="w-4 h-4" /> {t(cookButtonLabel(recipe))}
                </button>

                <button
                  onClick={() => setShowLangPicker((v) => !v)}
                  className={`p-2.5 rounded-full transition-colors ${showLangPicker ? 'text-sk-primary bg-sk-primary-fixed/40 dark:bg-primary/20' : 'text-sk-outline hover:text-sk-primary hover:bg-sk-primary-fixed/30 dark:hover:bg-primary/15'}`}
                  title={t('Translate recipe')}
                ><Languages className="w-4 h-4" /></button>

                {onAddMealPlan && (
                  <button
                    onClick={() => setShowAddPlan((v) => !v)}
                    className={`p-2.5 rounded-full transition-colors ${showAddPlan ? 'text-sk-primary bg-sk-primary-fixed/40 dark:bg-primary/20' : 'text-sk-outline hover:text-sk-primary hover:bg-sk-primary-fixed/30 dark:hover:bg-primary/15'}`}
                    title={t('Add to meal plan')}
                  ><CalendarPlus className="w-4 h-4" /></button>
                )}

                {onSend && (
                  <button
                    onClick={() => onSend(recipe)}
                    className="p-2.5 rounded-full text-sk-outline hover:text-sk-primary hover:bg-sk-primary-fixed/30 dark:hover:bg-primary/15 transition-colors"
                    title={t('Send recipe to someone')}
                  ><Send className="w-4 h-4" /></button>
                )}

                <div className="relative ml-auto">
                  <button
                    ref={moreButtonRef}
                    onClick={() => setShowMoreOptions((v) => !v)}
                    className={`p-2.5 rounded-full transition-colors ${showMoreOptions ? 'text-sk-on-surface-variant bg-sk-surface-low dark:bg-muted' : 'text-sk-outline hover:text-sk-on-surface-variant hover:bg-sk-surface-low dark:hover:bg-muted'}`}
                    title={t('More options')}
                  ><MoreHorizontal className="w-4 h-4" /></button>
                  <AnchoredMenu
                    open={showMoreOptions}
                    onClose={() => setShowMoreOptions(false)}
                    anchorRef={moreButtonRef}
                    className="w-64 glass glass-menu rounded-2xl p-2 flex flex-col gap-0.5"
                  >
                      {recipe.source_url && (
                        <a
                          href={recipe.source_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => setShowMoreOptions(false)}
                          className={MENU_ITEM}
                        >
                          <Globe className="w-3.5 h-3.5 shrink-0" /> {t('View original')}
                        </a>
                      )}
                      {!recipe.source_url && recipe.image_url && (
                        <button
                          onClick={() => { document.getElementById('recipe-gallery')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); setShowMoreOptions(false); }}
                          className={MENU_ITEM}
                        >
                          <ImageIcon className="w-3.5 h-3.5 shrink-0" /> {t('View original photo')}
                        </button>
                      )}

                      {/* Owner-only from here: a linked account may read this
                          recipe but RLS refuses every write to it. */}
                      {!isLinked && (
                        <button
                          // The recipe stays open under the form (App nests it
                          // here), so cancelling or saving comes back to it.
                          // Editing takes the language on screen: a stored
                          // translation is corrected in its own editor, which
                          // offers the original from there.
                          onClick={() => { setShowMoreOptions(false); if (translation) setEditingTranslation(true); else onEdit(recipe); }}
                          className={MENU_ITEM}
                        >
                          <Pencil className="w-3.5 h-3.5 shrink-0" /> {translation ? t('Edit translation') : t('Edit recipe')}
                        </button>
                      )}

                      <button onClick={() => { window.print(); setShowMoreOptions(false); }} className={MENU_ITEM}>
                        <Printer className="w-3.5 h-3.5 shrink-0" /> {t('Print or save as PDF')}
                      </button>
                      <button onClick={handleCopyForChat} className={MENU_ITEM}>
                        <ClipboardCopy className="w-3.5 h-3.5 shrink-0" /> {t('Copy for an AI chat')}
                      </button>
                      {/* The first picture of the dish, for anyone who sees the
                          recipe, a connected account too: everything after it
                          (a new scene, another style) is in the overview. */}
                      {drawingOn && view && pictures.scenes.length === 0 && (
                        <button
                          onClick={() => { setShowMoreOptions(false); void handleCreatePicture(); }}
                          disabled={pictures.busy !== null}
                          className={MENU_ITEM}
                        >
                          {pictures.busy === 'new-scene' ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> : <PenLine className="w-3.5 h-3.5 shrink-0" />}
                          {pictures.busy === 'new-scene' ? t('Creating the picture…') : t('Create a picture')}
                        </button>
                      )}

                      {!isLinked && (
                        <>
                          <div className="h-px bg-sk-surface-container dark:bg-border my-1" />
                          {shareUrl ? (
                            <>
                              <button
                                onClick={() => { copyToClipboard(shareUrl, false); setShowMoreOptions(false); }}
                                className={MENU_ITEM}
                              >
                                <Share2 className="w-3.5 h-3.5 shrink-0" /> {t('Copy public link')}
                              </button>
                              <button onClick={handleStopSharing} disabled={shareBusy} className={MENU_ITEM_DANGER}>
                                <Link2Off className="w-3.5 h-3.5 shrink-0" /> {t('Stop sharing')}
                              </button>
                            </>
                          ) : (
                            <button onClick={handleCreateShareLink} disabled={shareBusy} className={MENU_ITEM}>
                              <Share2 className="w-3.5 h-3.5 shrink-0" /> {t('Create public link')}
                            </button>
                          )}

                          <div className="h-px bg-sk-surface-container dark:bg-border my-1" />
                          <button
                            onClick={() => { handleRegenerateTags(); setShowMoreOptions(false); }}
                            disabled={isRegeneratingTags || isRegeneratingNutrition}
                            className={MENU_ITEM}
                          >
                            {isRegeneratingTags ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> : <Tag className="w-3.5 h-3.5 shrink-0" />}
                            {isRegeneratingTags ? t('Regenerating…') : t('Regenerate tags')}
                          </button>
                          <button
                            onClick={() => { handleRegenerateNutrition(); setShowMoreOptions(false); }}
                            disabled={isRegeneratingTags || isRegeneratingNutrition}
                            className={MENU_ITEM}
                          >
                            {isRegeneratingNutrition ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> : <Salad className="w-3.5 h-3.5 shrink-0" />}
                            {isRegeneratingNutrition ? t('Regenerating…') : t('Regenerate nutrition')}
                          </button>

                          {/* Deleting a translation lives here, not on the
                              language chips. It is only wanted when one came
                              out badly, which should be rare, and a cross on
                              every translated language made the picker look
                              like a list of things to remove. One entry per
                              stored translation, so a row that is never shown
                              (one stored for the original language) can still
                              be removed. */}
                          {cachedLanguages.map((code) => {
                            const known = LANGUAGES.find((l) => l.code === code)?.name;
                            const label = known ? t(known) : code.toUpperCase();
                            return (
                              <button
                                key={code}
                                onClick={() => { handleRemoveTranslation(code, label); setShowMoreOptions(false); }}
                                disabled={removingLanguage !== null}
                                className={MENU_ITEM}
                              >
                                <Languages className="w-3.5 h-3.5 shrink-0" />
                                <span>{t('Delete {language} translation', { language: label })}</span>
                              </button>
                            );
                          })}

                          {/* Last, and set apart: the one that cannot be undone. */}
                          <div className="h-px bg-sk-surface-container dark:bg-border my-1" />
                          <button
                            onClick={() => { onDelete(recipe); setShowMoreOptions(false); }}
                            className={MENU_ITEM_DANGER}
                          >
                            <Trash2 className="w-3.5 h-3.5 shrink-0" /> {t('Delete recipe')}
                          </button>
                        </>
                      )}
                  </AnchoredMenu>
                </div>
              </div>

              {/* Collections: one row that says where the recipe is, and opens
                  the sheet to change it. */}
              {collections && (collections.length > 0 || onCreateCollection) && (
                <button
                  type="button"
                  onClick={() => setCollectionsOpen(true)}
                  className="w-full flex items-center gap-3 rounded-2xl bg-sk-surface-low dark:bg-muted px-3 py-2 text-left"
                >
                  <span className="w-9 h-9 shrink-0 rounded-full bg-white dark:bg-card flex items-center justify-center text-sk-primary dark:text-primary">
                    <FolderOpen className="w-4 h-4" aria-hidden="true" />
                  </span>
                  {inCollections.length > 0 ? (
                    <span className="flex-1 min-w-0">
                      <span className="block text-[11px] font-sans font-semibold uppercase tracking-wider text-sk-outline dark:text-muted-foreground">{t('In collections')}</span>
                      <span className="block text-sm font-sans font-semibold text-sk-on-surface dark:text-foreground truncate">{inCollections.map((c) => c.name).join(' · ')}</span>
                    </span>
                  ) : (
                    <span className="flex-1 min-w-0 text-sm font-sans font-semibold text-sk-on-surface dark:text-foreground">{t('Add to a collection')}</span>
                  )}
                  <ChevronRight className="w-4 h-4 shrink-0 text-sk-outline" aria-hidden="true" />
                </button>
              )}

              {/* Language picker — shown when translate button is active */}
              {showLangPicker && (
                <div className="flex items-center gap-2 flex-wrap py-1">
                  {LANGUAGES.map((lang) => {
                    const isOriginal = (recipe.original_language ?? 'en') === lang.code;
                    const isActive = preferredLanguage === lang.code || (!preferredLanguage && isOriginal);
                    // Already in recipe_translations: opening it is free. The
                    // tick follows the stored row, not the label, so the
                    // original language carries one too when a row exists for
                    // it. Deleting one is in the options menu.
                    const isCached = cachedLanguages.includes(lang.code);
                    return (
                      <span
                        key={lang.code}
                        className={`inline-flex items-center rounded-full text-xs font-semibold font-sans transition-colors ${
                          isActive
                            ? 'bg-sk-primary text-white dark:bg-primary dark:text-primary-foreground'
                            : 'bg-sk-surface-low dark:bg-muted text-sk-on-surface-variant dark:text-muted-foreground'
                        } ${removingLanguage === lang.code ? 'opacity-50' : ''}`}
                      >
                        <button
                          onClick={() => handleTranslate(lang.code)}
                          disabled={removingLanguage === lang.code}
                          aria-busy={pendingLanguage === lang.code}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full ${
                            isActive ? '' : 'hover:text-sk-primary dark:hover:text-primary'
                          } disabled:opacity-50 transition-colors`}
                          title={
                            isOriginal
                              ? t('Original language')
                              : pendingLanguage === lang.code
                                ? t('Translating to {language}… choose any language to stop', { language: t(lang.name) })
                                : isCached
                                  ? t('{language} — already translated, opens instantly', { language: t(lang.name) })
                                  : t('Translate to {language} (uses one AI call)', { language: t(lang.name) })
                          }
                        >
                          <span>{lang.flag}</span>
                          <span>{lang.label}</span>
                          {isOriginal && <span className="opacity-60 text-[10px] ml-0.5">{t('orig')}</span>}
                          {pendingLanguage === lang.code && (
                            <Loader2 className="w-3 h-3 ml-0.5 shrink-0 animate-spin" aria-label={t('Translating')} />
                          )}
                          {isCached && (
                            <Check
                              className={`w-3 h-3 ml-0.5 shrink-0 ${isActive ? 'text-white/90 dark:text-primary-foreground/90' : 'text-sk-primary dark:text-primary'}`}
                              aria-label={t('Already translated')}
                            />
                          )}
                        </button>
                      </span>
                    );
                  })}
                  {/* Where a faulty translation gets noticed is while reading
                      it, so the way to throw it away is offered here, and only
                      then. The options menu lists every stored translation,
                      including any that is never on screen. */}
                  {!isLinked && preferredLanguage && preferredLanguage !== (recipe.original_language ?? 'en') && cachedLanguages.includes(preferredLanguage) && (() => {
                    const shown = LANGUAGES.find((l) => l.code === preferredLanguage);
                    const name = shown ? t(shown.name) : preferredLanguage.toUpperCase();
                    return (
                      <button
                        onClick={() => handleRemoveTranslation(preferredLanguage, name)}
                        disabled={removingLanguage !== null}
                        className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-sans text-sk-outline dark:text-muted-foreground hover:text-destructive underline underline-offset-2 disabled:opacity-50 transition-colors"
                      >
                        {t('Delete this translation')}
                      </button>
                    );
                  })()}
                </div>
              )}

              <div className="flex items-center gap-3 flex-wrap pt-1">
                {recipe.servings && (
                  <div className="inline-flex items-center gap-2 bg-sk-primary-fixed/30 dark:bg-primary/15 rounded-full px-3 py-1.5">
                    <YieldIcon unit={recipe.yield_unit} className="w-4 h-4 text-sk-primary dark:text-primary" />
                    <button
                      onClick={() => changeServings(Math.max(1, scaledServings - 1))}
                      aria-label={t('Decrease servings')}
                      className="w-8 h-8 rounded-full bg-sk-primary-fixed/60 dark:bg-primary/25 text-sk-primary dark:text-primary hover:bg-sk-primary-fixed flex items-center justify-center font-bold transition-colors"
                    ><Minus className="w-3 h-3" /></button>
                    <span className="text-sm font-semibold font-sans text-sk-primary dark:text-primary min-w-[1.5rem] text-center">{scaledServings}</span>
                    <button
                      onClick={() => changeServings(scaledServings + 1)}
                      aria-label={t('Increase servings')}
                      className="w-8 h-8 rounded-full bg-sk-primary-fixed/60 dark:bg-primary/25 text-sk-primary dark:text-primary hover:bg-sk-primary-fixed flex items-center justify-center font-bold transition-colors"
                    ><Plus className="w-3 h-3" /></button>
                    <span className="text-xs font-sans font-semibold text-sk-primary dark:text-primary ml-1">
                      {yieldWord(scaledServings, recipe.yield_unit)}
                      {scaledServings !== baseServings && ` ${t('(original: {n})', { n: baseServings })}`}
                    </span>
                  </div>
                )}
                {isScaled && !aiIngredients && (
                  <button
                    onClick={handleAiScale}
                    disabled={isAiScaling}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-sk-secondary-container hover:bg-[#f0b48a] dark:bg-secondary dark:hover:bg-secondary/80 disabled:opacity-50 text-[#794e2e] dark:text-secondary-foreground text-xs font-bold font-sans rounded-full transition-colors"
                    title={t('Let AI round the quantities intelligently (no 1.5 eggs)')}
                  >
                    {isAiScaling ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                    {isAiScaling ? t('Scaling…') : t('AI Scale')}
                  </button>
                )}
                <RecipeTimes prep={recipe.prep_time_mins} cook={recipe.cook_time_mins} tags={recipe.tags} />
                <span className="text-sm font-sans text-sk-outline dark:text-muted-foreground">{tn(parsed.length, '{n} ingredients##one', '{n} ingredients')}</span>
                <SourceLink sourceUrl={recipe.source_url} sourceName={recipe.source_name} />
              </div>

              {(translation ? translation.description : recipe.description) && (
                <DialogDescription className="font-serif text-base font-normal text-sk-on-surface-variant dark:text-muted-foreground leading-relaxed pt-1 italic">
                  {translation ? translation.description : recipe.description}
                </DialogDescription>
              )}

              {/* Add to plan form */}
              {showAddPlan && onAddMealPlan && (
                <div className="mt-2 p-4 bg-sk-primary-fixed/20 rounded-2xl space-y-3">
                  <p className="text-sm font-semibold font-sans text-sk-primary dark:text-primary flex items-center gap-1.5"><CalendarPlus className="w-4 h-4" /> {t('Add to meal plan')}</p>
                  <div className="flex gap-2 flex-wrap">
                    <select
                      value={planDate}
                      onChange={(e) => setPlanDate(e.target.value)}
                      className="flex-1 min-w-[120px] text-sm font-sans rounded-xl border-0 bg-sk-surface-highest dark:bg-input text-sk-on-surface dark:text-foreground px-3 py-2 focus:outline-none focus:ring-2 focus:ring-sk-primary/25"
                    >
                      {planDates.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
                      {/* To cook soon, day still open: it goes on the shopping list all the same. */}
                      <option value={NO_DAY}>{t('No day yet')}</option>
                    </select>
                    <select
                      value={planMeal}
                      disabled={planDate === NO_DAY}
                      aria-label={t('Mealtime')}
                      onChange={(e) => setPlanMeal(e.target.value)}
                      className="flex-1 min-w-[100px] text-sm font-sans rounded-xl disabled:opacity-40 border-0 bg-sk-surface-highest dark:bg-input text-sk-on-surface dark:text-foreground px-3 py-2 focus:outline-none focus:ring-2 focus:ring-sk-primary/25"
                    >
                      {MEAL_TYPES.map((m) => <option key={m} value={m}>{t(m)}</option>)}
                    </select>
                    <button
                      onClick={handleAddToPlan}
                      disabled={isAddingToPlan}
                      className="px-4 py-2 bg-sk-primary hover:bg-sk-primary-container dark:bg-primary dark:hover:bg-primary/90 text-white dark:text-primary-foreground text-sm font-semibold font-sans rounded-full transition-colors disabled:opacity-50"
                    >
                      {isAddingToPlan ? t('Adding…') : t('Add')}
                    </button>
                  </div>
                </div>
              )}
            </DialogHeader>

            <RecipeColumns
              ingredients={<>
                <SectionLabel>{t('Ingredients')}</SectionLabel>
                <IngredientTable ingredients={displayIngredients} />
                {/*
                  Under the ingredients, where "I don't have this" comes up.
                  Not in the action bar above: it holds Cook and three icons on
                  purpose, and a sixth control is what recipeActions.spec.ts
                  keeps out.
                */}
                <button
                  type="button"
                  onClick={() => setShowAsk(true)}
                  className="mt-4 w-full flex items-center gap-3 rounded-2xl px-4 py-3 text-left bg-sk-primary-fixed/25 hover:bg-sk-primary-fixed/45 dark:bg-primary/10 dark:hover:bg-primary/20 transition-colors print:hidden"
                >
                  <MessageCircleQuestion className="w-5 h-5 shrink-0 text-sk-primary dark:text-primary" aria-hidden="true" />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold font-sans text-sk-primary dark:text-primary">{t('Ask about this recipe')}</span>
                    <span className="block text-xs font-sans text-sk-on-surface-variant dark:text-muted-foreground">{firstAskQuestion(recipe.ask_questions, getLanguage()) ?? t('The AI knows this recipe.')}</span>
                  </span>
                </button>
              </>}
              method={<>
                <SectionLabel>{t('Instructions')}</SectionLabel>
                <StepList steps={steps} />
                {steps.length > 0 && (
                  <p className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm font-sans text-sk-on-surface-variant dark:text-muted-foreground print:hidden" data-cooked-after-steps>
                    <span>{t('Done?')}</span>
                    {/* Same button, same state as under the title: done once today is marked. */}
                    <CookedTodayButton cookedToday={cooked.cookedToday} busy={cooked.busy} onMark={() => { void markCooked(); }} />
                  </p>
                )}
              </>}
              /* Per serving, so deliberately not multiplied by `scale`. */
              nutrition={recipe.nutrition && <NutritionTiles nutrition={recipe.nutrition} yieldUnit={recipe.yield_unit} />}
            />

            {/* Tags */}
            <div className="pt-6">
              <div className="h-px bg-gradient-to-r from-transparent via-sk-outline-variant/20 to-transparent mb-6" />
              <div className="flex items-center gap-2 mb-3">
                <span className="font-sans text-[10px] font-semibold uppercase tracking-widest text-sk-outline dark:text-muted-foreground">{t('Tags')}</span>
                <button
                  onClick={() => setShowTagEditor((v) => !v)}
                  className={`p-1 rounded-md transition-colors ${showTagEditor ? 'text-sk-primary bg-sk-primary-fixed/40 dark:bg-primary/20' : 'text-sk-outline hover:text-sk-primary hover:bg-sk-primary-fixed/30'}`}
                  title={t('Edit tags')}
                ><Pencil className="w-3 h-3" /></button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(recipe.tags || []).map((tag) => (
                    <span key={tag} className={tagClass(false, 'md')}>
                      <TagIcon tag={tag} className="w-3.5 h-3.5 shrink-0" />
                      {tagLabel(tag)}
                      {showTagEditor && (
                        <button
                          onClick={() => onUpdateRecipe(recipe.id, { tags: recipe.tags.filter((other) => other !== tag) })}
                          aria-label={t('Remove tag {tag}', { tag: tagLabel(tag) })}
                          className="-mr-1 ml-0.5 p-0.5 rounded hover:text-destructive transition-colors"
                        ><X className="w-3 h-3" /></button>
                      )}
                    </span>
                ))}
                {recipe.tags?.length === 0 && !showTagEditor && (
                  <span className="text-xs font-sans text-sk-outline dark:text-muted-foreground">{t('No tags yet — use ⋯ to regenerate')}</span>
                )}
              </div>
              {showTagEditor && (
                // Grouped like the vault's filter menus, so a tag is found where it is filtered.
                <div className="mt-3 space-y-2.5">
                  {TAG_GROUPS.map((group) => {
                    const missing = (group.tags as readonly string[]).filter((tag) => !(recipe.tags || []).includes(tag));
                    if (missing.length === 0) return null;
                    return (
                      <div key={group.id}>
                        <p className="font-sans text-[10px] font-semibold uppercase tracking-widest text-sk-outline dark:text-muted-foreground mb-1.5">{t(group.label)}</p>
                        <div className="flex flex-wrap gap-1.5">
                          {missing.map((tag) => (
                            <button
                              key={tag}
                              onClick={() => onUpdateRecipe(recipe.id, { tags: [...(recipe.tags || []), tag] })}
                              aria-label={t('Add tag {tag}', { tag: tagLabel(tag) })}
                              className={addChipClass('tag')}
                            >
                              <Plus className="w-3 h-3" aria-hidden="true" />{tagLabel(tag)}
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {isLinked && (
              <div className="mt-4 flex flex-wrap items-center gap-3 px-4 py-3 rounded-xl bg-sk-primary-fixed/30 dark:bg-primary/10">
                <p className="text-sm font-sans text-sk-on-surface dark:text-foreground flex-1 min-w-0">
                  {t('This recipe belongs to someone you are connected with. Save a copy to edit it, rate it or plan it.')}
                </p>
                <Button
                  onClick={handleAdopt}
                  disabled={adopting}
                  className="gap-1.5 bg-sk-primary hover:bg-sk-primary-container dark:bg-primary dark:hover:bg-primary/90 text-white dark:text-primary-foreground border-0 shrink-0"
                >
                  <Plus className="w-4 h-4" /> {adopting ? t('Saving…') : t('Save to my recipes')}
                </Button>
              </div>
            )}

            {/* Photos. A connected account's recipe shows its photos, if
                it has any, without the controls: the owner's to change. The
                pictures of the dish end the grid as one collage. */}
            {(!isLinked || images.length > 0 || collageScene || painting || (createdFromMenu && pictures.error)) && (
              <div id="recipe-gallery" className="pt-6">
                <div className="h-px bg-gradient-to-r from-transparent via-sk-outline-variant/20 to-transparent mb-6 -mt-2" />
                <RecipeGallery
                  images={images}
                  coverUrl={shownPicture?.kind === 'photo' ? shownPicture.url : null}
                  recipeCover={recipe.image_url ?? null}
                  busy={galleryBusy}
                  drawing={painting}
                  readOnly={isLinked}
                  collage={collageScene && (
                    <PictureCollageTile
                      scene={collageScene}
                      shown={collageScene === seenScene ? view?.shown : null}
                      first={collageScene === seenScene ? view?.style : view?.wanted_style}
                      isCover={shownPicture?.kind === 'sketch'}
                      onOpen={openOverview}
                    />
                  )}
                  onAdd={addImages}
                  onDelete={handleDeleteImage}
                  onSetCover={setCoverImage}
                />
                {createdFromMenu && !overviewOpen && pictures.error && (
                  <p role="alert" className="mt-2 text-xs font-sans text-destructive">{pictures.error}</p>
                )}
              </div>
            )}

            {/* Rating & Notes */}
            <div className="pt-6 space-y-4">
              <div className="h-px bg-gradient-to-r from-transparent via-sk-outline-variant/20 to-transparent mb-6 -mt-2" />
              {/* Ratings are per person: yours is always editable, including on a
                  linked account's recipe, because it is stored against your own
                  user id rather than on the recipe row. */}
              <div className="flex items-center gap-3">
                <span className="font-sans text-[10px] font-semibold uppercase tracking-widest text-sk-outline dark:text-muted-foreground">{t('Your Rating')}</span>
                <div className="flex gap-1">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      disabled={ratingBusy}
                      onClick={() => setRating(myRating === star ? null : star)}
                      aria-label={myRating === star ? t('Clear {n} star rating', { n: star }) : tn(star, 'Rate {n} star', 'Rate {n} stars')}
                      aria-pressed={star <= (myRating || 0)}
                      className="transition-transform hover:scale-125 disabled:opacity-50"
                    >
                      <Star className={`w-6 h-6 ${star <= (myRating || 0) ? 'fill-sk-primary text-sk-primary dark:fill-primary dark:text-primary' : 'text-sk-outline-variant dark:text-muted-foreground/40'}`} />
                    </button>
                  ))}
                </div>
                {myRating ? <span className="text-xs font-sans text-sk-outline dark:text-muted-foreground">{t('Click again to remove')}</span> : null}
              </div>

              {otherRatings.map((r) => {
                const who = linkedPeople.find((p) => p.userId === r.user_id)?.label ?? t('Connected account');
                return (
                  <div key={r.user_id} className="flex items-center gap-3">
                    <span className="font-sans text-[10px] font-semibold uppercase tracking-widest text-sk-outline dark:text-muted-foreground">
                      {who}
                    </span>
                    <div className="flex gap-1" role="img" aria-label={t('{who} rated this {rating} out of 5', { who, rating: r.rating })}>
                      {[1, 2, 3, 4, 5].map((star) => (
                        <Star
                          key={star}
                          className={`w-5 h-5 ${star <= r.rating ? 'fill-sk-primary/70 text-sk-primary/70 dark:fill-primary/70 dark:text-primary/70' : 'text-sk-outline-variant dark:text-muted-foreground/40'}`}
                        />
                      ))}
                    </div>
                  </div>
                );
              })}

              {(!isLinked || recipe.notes) && (
                <div className="space-y-1.5">
                  <label
                    htmlFor={isLinked ? undefined : 'recipe-notes'}
                    className="font-sans text-[10px] font-semibold uppercase tracking-widest text-sk-outline dark:text-muted-foreground"
                  >
                    {isLinked ? (ownerLabel ? t('{name} notes', { name: ownerLabel }) : t('Their notes')) : t('Notes')}
                  </label>
                  {isLinked ? (
                    <p className="w-full rounded-xl bg-sk-surface-highest dark:bg-input text-sk-on-surface dark:text-foreground font-sans text-sm px-4 py-3 whitespace-pre-wrap">
                      {recipe.notes}
                    </p>
                  ) : (
                    // No example in the field: a fixed one ("more garlic next
                    // time…") fitted almost no recipe.
                    <textarea
                      id="recipe-notes"
                      value={notesValue}
                      onChange={(e) => setNotesValue(e.target.value)}
                      onBlur={() => onUpdateRecipe(recipe.id, { notes: notesValue })}
                      className="w-full rounded-xl border-0 bg-sk-surface-highest dark:bg-input text-sk-on-surface dark:text-foreground font-sans text-sm px-4 py-3 focus:outline-none focus:ring-2 focus:ring-sk-primary/25 min-h-[70px] resize-none placeholder:text-sk-outline dark:placeholder:text-muted-foreground"
                    />
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
        </div>{/* end overflow-y-auto */}
        {/* Nested, like the send form: see `nestedDialogs` above. */}
        <AskRecipeSheet
          key={recipe.id}
          open={showAsk}
          onClose={() => setShowAsk(false)}
          recipeId={recipe.id}
          servings={recipe.servings ? scaledServings : undefined}
          questions={recipe.ask_questions}
          tags={recipe.tags}
        />
        {collections && onAddToCollection && onRemoveFromCollection && (
          <CollectionsSheet
            open={collectionsOpen}
            onClose={() => setCollectionsOpen(false)}
            collections={collections}
            selected={recipeCollectionIds ?? []}
            summaryOf={collectionInfo ?? (() => EMPTY_SUMMARY)}
            onAdd={onAddToCollection}
            onRemove={onRemoveFromCollection}
            onCreate={onCreateCollection}
          />
        )}
        <PictureOverview
          open={overviewOpen}
          onClose={() => setOverviewOpen(false)}
          title={(typeof translation?.title === 'string' ? translation.title : null) || recipe.title}
          pictures={pictures}
          drawingOn={drawingOn}
          canDelete={!isLinked}
          showsPainting={shownPicture?.kind === 'sketch'}
          cover={{ isOwner: !isLinked, ownerCover: recipe.image_url ?? null, ownerShows: ownerShowsOf(recipe, view) }}
          viewerId={userId ?? null}
          names={names}
        />
        <CookedHistorySheet open={cookedSheetOpen} onClose={() => setCookedSheetOpen(false)} history={cooked} />
        {editingTranslation && translation && !isLinked && (() => {
          const known = LANGUAGES.find((l) => l.code === translation.language_code)?.name;
          // The editor shows each amount as the recipe shows it in this
          // language (the original's number), and an amount changed there is
          // written into the original too: it is the recipe's, not the language's.
          const opened = translationText(translation, parsed);
          opened.ingredients = opened.ingredients.map((ing, i) => ({
            ...ing,
            amount: localAmount(parsed[i]?.amount ?? '', ing.amount, 1, translation.language_code),
          }));
          return (
            <TranslationForm
              initial={opened}
              languageName={known ? t(known) : translation.language_code.toUpperCase()}
              onClose={() => setEditingTranslation(false)}
              onEditOriginal={() => { setEditingTranslation(false); onEdit(recipe); }}
              onSave={async (text) => {
                const carried = parsed.map((ing, i) => {
                  const edited = text.ingredients[i];
                  if (!edited) return ing;
                  const amount = carryAmount(ing.amount ?? '', opened.ingredients[i]?.amount ?? '', edited.amount ?? '', recipe.original_language);
                  return amount === ing.amount ? ing : { ...ing, amount };
                });
                if (carried.some((ing, i) => ing !== parsed[i])) {
                  const saved = await onUpdateRecipe(recipe.id, { ingredients: carried });
                  if (!saved) throw new Error(t('The translation could not be saved.'));
                }
                const stored = await updateTranslation(translation.language_code, text);
                // All three places at once: the row (above), the copy App
                // keeps for the next open, and what is on screen now.
                setTranslation(stored);
                onTranslationCached?.(recipe.id, translation.language_code, stored);
                toast.success(t('Translation saved.'));
              }}
            />
          );
        })()}
        {nestedDialogs}
      </DialogContent>

    </Dialog>

    <CookMode
      recipe={recipe}
      isOpen={isCookMode}
      onClose={closeCookMode}
      shown={{
        title: (typeof translation?.title === 'string' ? translation.title : null) || recipe.title,
        ingredients: displayIngredients,
        instructions: displayInstructions,
      }}
    />
    </>
  );
}
