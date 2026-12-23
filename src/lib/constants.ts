import { QUICK_TAG } from '../../shared/tags';
import type { AiTask } from '../types';
import { msg } from '../i18n';

/**
 * Claude Sonnet 5.6 (Sonnet 5.5 until migration 0098): the main model since
 * migration 0069, and what any task without a model of its own runs on.
 *
 * Claude became the main provider because the app's credit comes with the
 * admin's Claude plan, and because so much of api/_lib/gemini.ts exists to work
 * around Gemini: per-family reasoning settings, aliases that moved without
 * notice, an id Google never served. Gemini stays as the automatic backup
 * (withModelFallback) and for embeddings, which Anthropic does not offer.
 *
 * Must stay equal to DEFAULT_MODEL in api/_lib/supabase.ts; modelDefaults.test.ts
 * asserts that.
 */
export const DEFAULT_MODEL = 'claude-sonnet-5-6';

/**
 * The models offered in Settings.
 *
 * Three tiers — cheap, everyday, frontier — because the full catalogue is dozens
 * of ids whose names say nothing about which to pick.
 *
 * Each id is verified against generateContent before shipping. ListModels
 * advertises models that no longer serve requests, which is how a dead one
 * reached this list once before (see migration 0044), and it also advertises
 * models your billing plan cannot call at all (see the Frontier tier below).
 */
export interface ModelOption {
  id: string;
  /** Short tier name shown in the trigger. */
  name: string;
  /** One-word status shown beside the name. */
  badge?: string;
  /** When to pick this one. */
  description: string;
  /** Input / output per 1M tokens, approximate. */
  price: string;
}

export const MODEL_OPTIONS: ModelOption[] = [
  {
    id: 'claude-haiku-5-5',
    name: 'Claude Haiku',
    badge: msg('Fast'),
    description: msg('Anthropic\'s fast, low-cost model. Plenty for tagging, scaling, shopping lists and suggestions. If it fails, the task runs on Gemini Lite instead.'),
    price: msg('~$0.10 / $0.50 per 1M tokens, paid from the Claude plan\'s monthly API credit'),
  },
  {
    id: 'claude-sonnet-5-6',
    name: 'Claude Sonnet',
    badge: msg('Recommended'),
    description: msg('Anthropic\'s everyday model and the main one here. Reads photos, PDFs and messy web pages reliably and translates well. If it fails, the task runs on Gemini Standard instead.'),
    price: msg('~$2 / $10 per 1M tokens, paid from the Claude plan\'s monthly API credit'),
  },
  {
    id: 'claude-opus-5-6',
    name: 'Claude Opus',
    badge: msg('Strongest'),
    description: msg('Anthropic\'s most capable model of the three, for handwriting and awkward scans. Slower and twice the price of Sonnet. If it fails, the task runs on Gemini Standard instead.'),
    price: msg('~$4 / $20 per 1M tokens, paid from the Claude plan\'s monthly API credit'),
  },
  {
    // Pinned, not an alias. `gemini-flash-lite-latest` is not a model the API
    // serves — it is absent from Google's own model list, which is why every
    // call on this tier failed. The Gemini 4 family (hydrogen, argon, carbon,
    // neon) has no lite member at all: argon is a *reasoning* model, cheaper
    // per turn than carbon but nothing like a flash-lite. The cheapest model
    // Google still serves is this one, and the price below was always its.
    id: 'gemini-3.5-flash-lite',
    name: 'Gemini Lite',
    badge: msg('Backup'),
    description: msg('Google\'s fastest and cheapest model, and the backup for Claude Haiku. Fine for tagging, nutrition and clean recipe pages. Can miss detail in handwriting or multi-page photos.'),
    price: msg('~$0.30 / $2.50 per 1M tokens'),
  },
  {
    // Gemini 4 Hydrogen. Pinned rather than an alias: Google shipped Gemini 4
    // under new names and left gemini-flash-latest on the 3.x tier, so an alias
    // does not carry across a generation.
    id: 'gemini-4-hydrogen',
    name: 'Gemini Standard',
    badge: msg('Backup'),
    description: msg('Google\'s current everyday model, and the backup for Claude Sonnet and Opus. Handles photo and multi-page extraction reliably.'),
    price: msg('~$1.50 / $7.50 per 1M tokens'),
  },
  {
    id: 'gemini-4-carbon',
    name: 'Gemini Frontier',
    badge: msg('Paid plan'),
    description: msg('Google\'s strongest reasoning model, for messy handwriting and awkward scans. Google gives this model no free allowance at all, so it returns a quota error unless billing is enabled on the API key.'),
    price: msg('~$2.00 / $10.00 per 1M tokens, rising to ~$4.00 / $20.00 after 30 Nov 2026'),
  },
];

/**
 * The AI jobs the app runs, each independently assignable to a model.
 *
 * They differ enormously in difficulty: reading a photographed cookbook page is
 * OCR under bad lighting, while tagging a recipe whose text we already have is
 * near-trivial. Running both on the same model means either overpaying for the
 * easy ones or losing extractions on the hard ones, so each picks its own.
 *
 * `recommended` is the tier this task is expected to need. It is a starting
 * point offered by a "use recommended" button, never enforced.
 */
export interface AiTaskInfo {
  task: AiTask;
  label: string;
  description: string;
  recommended: string;
}

export const AI_TASKS: AiTaskInfo[] = [
  {
    task: 'extract',
    label: msg('Recipe extraction'),
    description: msg('Reading a recipe off a web page, a PDF, a screenshot or pasted text. A mistake shows up in the recipe at once, and it happens rarely, so it runs on Opus.'),
    recommended: 'claude-opus-5-6',
  },
  {
    task: 'photo',
    label: msg('Photographed pages'),
    description: msg('Reading photos taken with a camera: cookbook pages, handwritten cards, a recipe on the fridge. The hardest reading job here (curved pages, bad light, handwriting), so it runs on Opus. A screenshot is not a photo and counts as recipe extraction.'),
    recommended: 'claude-opus-5-6',
  },
  {
    task: 'translate',
    label: msg('Translation'),
    description: msg('Rewriting a recipe in another language. Wrong quantities or mistranslated techniques are hard to notice, so it runs on Opus.'),
    recommended: 'claude-opus-5-6',
  },
  {
    task: 'suggest',
    label: msg('Recipe suggestions'),
    description: msg('Picking recipes that match the ingredients you have. The embedding search finds a shortlist; judging what fits needs some sense of cooking, so it runs on Sonnet.'),
    recommended: 'claude-sonnet-5-6',
  },
  {
    task: 'tag',
    label: msg('Tagging'),
    description: msg('Assigning tags to a recipe, and writing how the dish looks, what lies beside it in a picture, search words and questions. The pictures are painted from that description, so it runs on Sonnet.'),
    recommended: 'claude-sonnet-5-6',
  },
  {
    task: 'nutrition',
    label: msg('Nutrition estimates'),
    description: msg('Estimating calories and macros from the ingredient list. An approximation either way, but quantities and portion sizes need some judgement, so it runs on Sonnet.'),
    recommended: 'claude-sonnet-5-6',
  },
  {
    task: 'scale',
    label: msg('Recipe scaling'),
    description: msg('Adjusting quantities for a different number of servings. Mostly arithmetic with unit conversions.'),
    recommended: 'claude-haiku-5-5',
  },
  {
    task: 'ask',
    label: msg('Questions about a recipe'),
    description: msg('Answering a question about the open recipe: a substitute, frozen instead of fresh, a step that went wrong. A judgement about food, sometimes about food safety, so it runs on Sonnet.'),
    recommended: 'claude-sonnet-5-6',
  },
  {
    task: 'shopping',
    label: msg('Shopping list'),
    description: msg('Merging the meal plan into one list, grouping it by aisle and leaving out what the pantry covers. Merging the same food written differently needs some judgement, so it runs on Sonnet.'),
    recommended: 'claude-sonnet-5-6',
  },
  {
    task: 'scene',
    label: msg('Picture scenes'),
    description: msg('Writing where and how a dish is seen in a new picture: the viewpoint, the moment, the place. Short writing from a given direction, so it runs on Sonnet.'),
    recommended: 'claude-sonnet-5-6',
  },
  {
    task: 'surprise',
    label: msg('Creative pictures'),
    description: msg('Inventing a free, imaginative picture of a dish for the Creative style. The one task that needs imagination, so it runs on Opus.'),
    recommended: 'claude-opus-5-6',
  },
];

/** The recommended assignment as a plain map, used by the "use recommended" button. */
export const RECOMMENDED_TASK_MODELS: Record<AiTask, string> = Object.fromEntries(
  AI_TASKS.map((t) => [t.task, t.recommended]),
) as Record<AiTask, string>;

export const MODELS = MODEL_OPTIONS.map((m) => m.id);

/**
 * The vault's direct filter chips: one tap each, independent of one another.
 * Every other tag is chosen from its group's menu (TAG_GROUPS). Favourites and
 * Shared are properties of the row, not tags (applyTagFilter in recipeStore).
 */
/** Filter keys that are not tags: properties of the row (recipeStore's applyTagFilter). */
export const FAVOURITES_FILTER = '⭐ Favourites';
export const SHARED_FILTER = '🔗 Shared';
export { QUICK_TAG };
/** The chips with a place of their own in the vault's filter row, in its order: Shared comes last. */
/**
 * The Cooked group of the Filters sheet (migration 0097): one at a time. Not
 * tags: filter keys on the reader's last_cooked, applied in the store.
 */
export const COOKED_NOT_LATELY = 'Cooked: not for a while';
export const COOKED_NEVER = 'Cooked: never';
/** "Not for a while": no day in the last this many days. */
export const COOKED_LATELY_DAYS = 60;

export const DIRECT_FILTERS = [FAVOURITES_FILTER, QUICK_TAG, SHARED_FILTER] as const;

/** The one tag list, shared with the server's tagging prompt: shared/tags.ts. */
export { AVAILABLE_TAGS, TAG_GROUPS } from '../../shared/tags';

export const MEAL_TYPES = ['Breakfast', 'Lunch', 'Dinner', 'Snack'] as const;
export const DEFAULT_MEAL_TYPE: typeof MEAL_TYPES[number] = 'Dinner';

export const PAGE_SIZE = 24;

/**
 * `label` is the language's own name for itself and is what a language picker
 * shows: someone looking for German looks for "Deutsch". `name` is the English
 * name, for use inside an English sentence. The interface is English, and
 * "Delete Deutsch translation" mixed the two.
 */
export const LANGUAGES = [
  { code: 'en', label: 'English', name: 'English', flag: '🇬🇧' },
  { code: 'de', label: 'Deutsch', name: 'German', flag: '🇩🇪' },
  { code: 'fr', label: 'Français', name: 'French', flag: '🇫🇷' },
  { code: 'es', label: 'Español', name: 'Spanish', flag: '🇪🇸' },
] as const;

export type LanguageCode = typeof LANGUAGES[number]['code'];

export const SORT_OPTIONS = [
  { value: 'newest', label: msg('Newest first') },
  { value: 'oldest', label: msg('Oldest first') },
  { value: 'a-z', label: msg('A → Z') },
  { value: 'z-a', label: msg('Z → A') },
  { value: 'rating', label: msg('Highest rated') },
  { value: 'favourites', label: msg('Favourites first') },
  { value: 'cooked', label: msg('Recently cooked') },
] as const;

export type SortOption = typeof SORT_OPTIONS[number]['value'];
