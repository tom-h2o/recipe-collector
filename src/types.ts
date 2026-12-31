import type { YieldUnit } from '../shared/yieldUnits';
import type { PictureStyleId, StyleSetting } from '../shared/sketchPrompt';

export interface Nutrition {
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g: number;
}

export interface Ingredient {
  amount: string;
  name: string;
  details?: string;
  /**
   * The part of the dish it belongs to ("Teig", "Füllung", "Streusel"); empty
   * or absent when the recipe is not divided into parts. A key inside the
   * `ingredients` JSON, not a column: no migration, and older rows simply
   * have none. See src/lib/ingredientGroups.ts.
   */
  group?: string;
  /**
   * What a US cup (240 ml) of it weighs, in grams, estimated by the AI when
   * the recipe was read; only for what is measured in cups. Used where the
   * app's own list (src/lib/cupWeights.ts) does not know the ingredient, and
   * always shown as an estimate. A key inside the JSON, like `group`.
   */
  cup_grams?: number | null;
}

export interface Recipe {
  id: string;
  title: string;
  description: string;
  ingredients: Ingredient[] | string[];
  instructions: string;
  image_url: string;
  servings: number | null;
  created_at: string;
  tags: string[];
  is_favourite: boolean;
  nutrition: Nutrition | null;
  rating: number | null;
  notes: string | null;
  prep_time_mins: number | null;
  cook_time_mins: number | null;
  source_url: string | null;
  source_name: string | null;
  original_servings?: number | null;
  /** What `servings` counts (0088): servings, pieces, loaf, cake, tray, jar. Null: servings. */
  yield_unit?: YieldUnit | null;
  original_language?: string | null;
  preferred_language?: string | null;
  /** Set when this recipe was adopted from a linked account's copy. */
  copied_from_recipe_id?: string | null;
  user_id?: string | null;
  /**
   * Random token behind the public share link, or null/undefined when the
   * recipe is not shared. Never sent to a public viewer: the share page reads
   * through the get_shared_recipe RPC, which does not return this column.
   */
  public_share_token?: string | null;
  /**
   * Questions for "Ask about this recipe" that fit this recipe, written by the
   * AI when it is tagged (migration 0083; shape in shared/askQuestions.ts).
   * null: not written yet. Read only through `askQuestionsFor()`.
   */
  ask_questions?: unknown;
  /**
   * How the finished dish looks, in English, written by the AI when it is
   * tagged (migration 0084): the subject of its drawn picture
   * (`sketchPrompt()` in shared/sketchPrompt.ts). null: not written yet.
   */
  dish_look?: string | null;
  /**
   * Up to three raw ingredients, in English as they are drawn, laid beside
   * the dish in its drawn picture (migration 0091). null: not chosen yet;
   * empty: none fits.
   */
  sketch_ingredients?: string[] | null;
  /** A drawing of the dish (migration 0085); shown when there is no photo of it. */
  sketch_url?: string | null;
  /** The painting this viewer sees (a computed field; absent on an older read). */
  painting?: string | null;
  /** This viewer's choice of painting over photo, else the owner's; null: no choice. */
  painting_over_photo?: boolean | null;
  /** The photo this viewer shows as the cover, else null: the owner's `image_url` (computed; migration 0095). */
  cover_photo?: string | null;
  /** The reader's last day cooking it, `YYYY-MM-DD` (computed field, 0097); null when never. */
  last_cooked?: string | null;
  /** How many days the reader marked it cooked (computed field, 0097). */
  cooked_count?: number;
  /** Whether image_url shows the dish: false for a cookbook page or a handwritten card; null, not looked at. */
  cover_shows_dish?: boolean | null;
}

export interface RecipeTranslation {
  id?: string;
  recipe_id: string;
  language_code: string;
  title: string;
  description: string | null;
  instructions: string;
  ingredients: Ingredient[];
  created_at?: string;
  cached?: boolean;
}

/**
 * A recipe as the screen that opens cook mode shows it: scaled to the servings
 * chosen there (by arithmetic or by the AI), translated, temperatures in the
 * person's unit. Cook mode used to read the stored recipe instead, so in the
 * app it fell back to the original servings, °C and the original title.
 */
/**
 * An ingredient as a screen shows it: `asWritten` is the amount as the recipe
 * writes it ("2 cups") when `amount` was converted ("≈ 250 g",
 * src/lib/amounts.ts). Never stored.
 */
export interface ShownIngredient extends Ingredient {
  asWritten?: string;
  /** The converted weight rests on the AI's estimate (`cup_grams`), and says so. */
  estimated?: boolean;
}

export interface CookShown {
  title: string;
  ingredients: ShownIngredient[];
  instructions: string;
}

/**
 * A dish in the plan. `date` and `meal_type` are both null for a dish planned
 * without a day yet (migration 0087): to cook and shop for, day undecided.
 */
export interface MealPlan {
  id: string;
  date: string | null;
  recipe_id: string;
  meal_type: string | null;
  recipe?: Recipe;
  /** Portions to cook for this meal; null or absent: the recipe's own (migration 0079). */
  servings?: number | null;
  /** False: planned, but left off the shopping list. */
  in_shopping?: boolean;
  user_id?: string;
}

/** What can be changed on a planned dish: portions, the shopping tick, its day and meal (both null, or neither). */
export type MealPlanChanges = { servings?: number | null; in_shopping?: boolean; date?: string | null; meal_type?: string | null };

export interface ShoppingItem {
  id: string;
  item: string;
  category: string | null;
  is_checked: boolean;
  /** Made by "Generate" from the meal plan (migration 0077); false or absent: added by the person. */
  from_plan?: boolean;
  /** A generated item the pantry already holds (migration 0081): shown apart, not as something to buy. */
  in_pantry?: boolean;
}

export interface PantryItem {
  id: string;
  item: string;
  category: string | null;
  created_at: string;
}

/** Where a gallery image came from, shown as a badge. */
export type RecipeImageSource = 'upload' | 'website' | 'stock' | 'sketch';

export interface RecipeImage {
  id: string;
  recipe_id: string;
  user_id: string;
  url: string;
  /** Set for files in the recipe-images bucket, null for external URLs. */
  storage_path: string | null;
  source: RecipeImageSource;
  sort_order: number;
  created_at: string;
}

/**
 * What one person sees of a recipe's pictures: the answer of
 * `my_picture_view` (migration 0093), where the rules live (`picture_view`).
 * Null fields: nothing of that kind (no scene with a picture yet, no style
 * chosen for this recipe, no choice of painting or photo).
 */
export interface PictureView {
  /** The scene seen: the person's choice, else the owner's, else the newest the owner or the server made. */
  scene_id: string | null;
  /** The style shown: the wanted one if the scene has it, else the admin's default, the owner's, any. */
  style: string | null;
  /** The style for this recipe if one was chosen, else the person's own. */
  wanted_style: string | null;
  /** The person's own style for this recipe: their setting, else the admin's default; under Random, the style drawn for this recipe. */
  own_style: string | null;
  /** Whether own_style was drawn by Random (Settings). Absent before migration 0095. */
  random_style?: boolean;
  /** A style chosen for this recipe only; null: the person's own. */
  recipe_style: string | null;
  picture_id: string | null;
  url: string | null;
  variant: string | null;
  /** Of every style the scene has, the picture this person sees. */
  shown: Record<string, string> | null;
  painting_over_photo: boolean | null;
  /** The reader's own cover photo; null: none, or the photo is gone. Absent before migration 0095. */
  photo_url: string | null;
  /** The owner's painting-or-photo choice, which a reader without one follows. Absent before 0095. */
  owner_painting_over_photo: boolean | null;
}

/** One picture of a scene in one style (`scene_pictures`); a style may have several. */
export interface ScenePicture {
  id: string;
  scene_id: string;
  /** A style id from shared/sketchPrompt.ts, or 'marker' for a drawing made before. */
  style: string;
  variant: string | null;
  url: string;
  created_at: string;
  created_by: string | null;
}

/** What a picture of the dish shows (`recipe_scenes`); its text for the image model is not read here. */
export interface RecipeScene {
  id: string;
  recipe_id: string;
  title_en: string;
  title_de: string;
  kind: 'scene' | 'legacy';
  created_at: string;
  /** Who asked for it; null: the server. May name an account that no longer exists. */
  created_by: string | null;
}

/** A scene with its pictures, oldest first. */
export interface SceneWithPictures extends RecipeScene {
  pictures: ScenePicture[];
}

/**
 * A scene as Admin → Recipes shows it (GET /api/account?recipeId=, migration
 * 0093): with its text for the image model, the direction it was written
 * from, and each picture with the prompt it was painted with (null for a
 * drawing made before scenes existed). Newest scene first.
 */
export interface AdminScene extends RecipeScene {
  scene: string;
  direction: string | null;
  pictures: (ScenePicture & { prompt: string | null })[];
}

/**
 * A standing, mutual link between two accounts. Either side sees the other's
 * recipes read-only; writes stay owner-only, enforced by RLS rather than the UI.
 */
export interface AccountLink {
  id: string;
  requester_id: string;
  requester_email: string;
  addressee_email: string;
  addressee_id: string | null;
  status: 'pending' | 'accepted';
  /** What the requester calls the addressee. */
  requester_label: string | null;
  /** What the addressee calls the requester. */
  addressee_label: string | null;
  created_at: string;
  accepted_at: string | null;
}

/** One link seen from the current user's side, with the other party resolved. */
export interface LinkedPerson {
  linkId: string;
  userId: string | null;
  email: string;
  /** Nickname if set, otherwise the email. */
  label: string;
  status: 'pending' | 'accepted';
  /** True when the current user received the invitation rather than sending it. */
  incoming: boolean;
  /** Which label column on the row belongs to the viewer. */
  myLabelColumn: 'requester_label' | 'addressee_label';
}

/**
 * The AI jobs the app runs. Each can be pointed at its own model — they differ
 * enormously in difficulty, so one setting for all of them means either
 * overpaying for the easy ones or losing quality on the hard ones.
 */
export type AiTask = 'extract' | 'photo' | 'tag' | 'nutrition' | 'translate' | 'suggest' | 'scale' | 'shopping' | 'ask' | 'scene' | 'surprise';

export interface AppSettings {
  /** The model used by any task without its own entry in `task_models`. */
  gemini_model: string;
  /**
   * Per-task model overrides, keyed by AiTask. Sparse on purpose: a task with no
   * entry falls back to `gemini_model`, so an existing row keeps working
   * unchanged and a user who never opens this section sees no behaviour change.
   */
  task_models: Partial<Record<AiTask, string>>;
  temperature_unit: 'C' | 'F';
  /**
   * Metric (default, null): cups, ounces and pounds are shown as grams or
   * millilitres with "≈". Original: amounts as the recipe writes them.
   * The person's own row (migration 0100).
   */
  unit_system?: 'metric' | 'original' | null;
  /**
   * The person's own style of pictures (migration 0092, their own row); null
   * until they choose one. Never `marker`: that one is no longer offered.
   * `random` (0095): every recipe without a style of its own shows one drawn
   * at random, dealt by `settings.sketch_seed`.
   */
  sketch_style?: StyleSetting | null;
  /** The admin's default, from the global row; what a person who has not chosen sees. */
  default_sketch_style?: PictureStyleId;
}

export type ActiveView = 'vault' | 'planner' | 'shopping' | 'inbox' | 'public_recipe' | 'admin';

export interface AdminUser {
  id: string;
  email: string;
  created_at: string;
  last_sign_in_at: string | null;
  /** The later of the last sign-in and the last day the app was opened. */
  last_seen_at?: string | null;
  recipe_count: number;
  ai_call_count: number;
}

export interface AdminStats {
  total_users: number;
  total_recipes: number;
  total_ai_calls: number;
  calls_today: number;
  calls_this_week: number;
  model_breakdown: { model: string; count: number }[];
  /** Reports nobody has looked at yet (Admin → Feedback). */
  new_feedback?: number;
}

export type FeedbackKind = 'bug' | 'idea' | 'other';
export type FeedbackStatus = 'new' | 'seen' | 'done';

/** What the app adds to a report, shown to the person before it is sent. */
export interface FeedbackContext {
  build?: string;
  view?: string;
  path?: string;
  screen?: string;
  installed?: boolean;
  theme?: string;
  language?: string;
  userAgent?: string;
  /** Sentry's id for the last error reported from this page, if any. */
  lastErrorId?: string;
  /** The message of the error the report was sent from (the failure screen). */
  error?: string;
}

/** GET /api/account?tab=feedback — one report as the admin sees it. */
export interface AdminFeedbackRow {
  id: string;
  created_at: string;
  user_id: string;
  user_email: string | null;
  kind: FeedbackKind;
  message: string;
  context: FeedbackContext;
  status: FeedbackStatus;
}

/** GET /api/account?tab=usage — admin_usage() (migration 0075). */
export interface AdminUsage {
  days: number;
  first_day: string;
  today: string;
  /** The first day app opens were recorded; null until anyone has opened the app since 0075. */
  tracking_since: string | null;
  totals: {
    active_people: number;
    recipes_added: number;
    ai_calls: number;
    iphone_imports: number;
    shares_sent: number;
    connections_made: number;
  };
  /** Eight Monday-to-Sunday weeks, oldest first, the current one last. */
  weeks: { week_start: string; active_people: number; recipes_added: number }[];
  /** gemini_logs endpoints in the period (at most the 30 days the log keeps). */
  features: { endpoint: string; calls: number; people: number; failed: number }[];
  imports: { source: string; count: number; failed: number }[];
  people: {
    id: string;
    email: string | null;
    created_at: string;
    last_sign_in_at: string | null;
    last_active: string | null;
    active_days: number;
    recipes_total: number;
    recipes_added: number;
    ai_calls: number;
  }[];
}

export interface AdminRecipe {
  id: string;
  title: string;
  description: string | null;
  image_url: string | null;
  tags: string[] | null;
  created_at: string;
  user_id: string | null;
  user_email: string | null;
  is_favourite: boolean;
  servings: number | null;
  prep_time_mins: number | null;
  cook_time_mins: number | null;
}

export interface AdminLog {
  id: string;
  created_at: string;
  endpoint: string;
  model: string;
  /** The concrete model that ran, when `model` was a -latest alias. */
  model_version?: string | null;
  status: string;
  latency_ms: number | null;
  user_id: string | null;
  user_email?: string | null;
  /** Whether the call ran with reasoning (migration 0067); null before that. */
  thinking?: ThinkingState | null;
}

/**
 * How much one AI call reasoned, from gemini_logs.thinking. Mirrors
 * ThinkingState in api/_lib/gemini.ts: 'off' (Gemini 2.5 only), 'minimal' or
 * 'low' (the lowest a Gemini 3 or 4 model offers), 'refused' (every lower
 * setting was refused, so it ran at the default), 'on' (the default, asked for).
 */
export type ThinkingState = 'on' | 'off' | 'minimal' | 'low' | 'refused';

export interface Collection {
  id: string;
  user_id: string;
  name: string;
  created_at: string;
}

export interface RecipeCollection {
  collection_id: string;
  recipe_id: string;
}

/**
 * Something sent to the signed-in person: a recipe, or since migration 0089 a
 * whole collection (exactly one of `recipe_id` and `collection_id` is set).
 * For a collection, `recipe_title` is its name, `recipe_count` how many of
 * the sender's recipes it held when sent and `preview_images` up to four of
 * their photos for the cover.
 */
export interface RecipeShare {
  id: string;
  recipe_id: string | null;
  collection_id?: string | null;
  recipe_count?: number | null;
  preview_images?: string[] | null;
  recipe_title: string;
  recipe_description: string | null;
  recipe_image_url: string | null;
  sender_id: string;
  sender_email: string;
  recipient_email: string;
  status: 'pending' | 'accepted' | 'rejected';
  created_at: string;
}

/**
 * Someone this person has sent something to (migration 0090). Only a
 * `confirmed` contact (a share between the two was accepted) is offered in
 * the send form, by `nickname`, else `name` (the other person's own, from
 * their account), else the start of the address. The server writes all but
 * `nickname` and `hidden`.
 */
export interface Contact {
  id: string;
  user_id: string;
  contact_email: string;
  created_at: string;
  name?: string | null;
  nickname?: string | null;
  confirmed?: boolean;
  hidden?: boolean;
  last_shared_at?: string | null;
}
