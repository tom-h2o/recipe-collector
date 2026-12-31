import { z } from 'zod';
import { YIELD_UNITS } from '../../shared/yieldUnits.js';
import { PICTURE_STYLES, isPictureStyle } from '../../shared/sketchPrompt.js';

/**
 * Upper bounds on what a request may ask the AI to read. Every endpoint is
 * behind sign-in and the daily allowance, but the allowance counts calls, not
 * their size: without these, one call could carry a book. Each is well above
 * anything a recipe needs (the longest step list in the vault is a few
 * thousand characters).
 */
export const MAX_TITLE = 300;
export const MAX_DESCRIPTION = 5000;
export const MAX_INSTRUCTIONS = 20000;
export const MAX_INGREDIENT_ROWS = 200;
export const MAX_INGREDIENT_FIELD = 500;
/** For ingredients the endpoint accepts in any shape: the size of the JSON. */
const MAX_LOOSE_INGREDIENTS = 50000;

const looseIngredients = z.unknown().refine(
  (value) => value === undefined || (JSON.stringify(value)?.length ?? 0) <= MAX_LOOSE_INGREDIENTS,
  'That ingredient list is too long.',
);

export const extractSchema = z.object({
  url: z.string().url('A valid URL is required'),
});

export const tagSchema = z.object({
  recipeId: z.string().uuid('recipeId must be a UUID'),
  title: z.string().min(1, 'title is required').max(MAX_TITLE),
  description: z.string().max(MAX_DESCRIPTION).optional(),
  ingredients: looseIngredients.optional(),
  instructions: z.string().max(MAX_INSTRUCTIONS).optional(),
});

export const nutritionSchema = z.object({
  recipeId: z.string().uuid('recipeId must be a UUID'),
  title: z.string().max(MAX_TITLE).optional(),
  ingredients: looseIngredients,
  servings: z.number().optional(),
  yield_unit: z.string().max(20).nullable().optional(),
});

export const suggestSchema = z.object({
  ingredients: z.array(z.string().max(100)).min(1, 'At least one ingredient is required').max(50, 'At most 50 ingredients at once'),
});

export const shoppingSchema = z.object({
  // A week's meal plan, every ingredient of every recipe in it.
  ingredients: z.array(z.string().max(MAX_INGREDIENT_FIELD)).min(1, 'At least one ingredient is required').max(1000, 'That shopping list is too long'),
  // What the pantry holds, by name: items it covers come back apart.
  pantry: z.array(z.string().max(MAX_INGREDIENT_FIELD)).max(500, 'That pantry is too long').optional().default([]),
  // The app's language: the list is written in it, whatever the recipes are in.
  language: z.enum(['en', 'de', 'fr', 'es']).optional().default('en'),
});

/** A single recipe can span several photos (e.g. a two-page cookbook spread). */
export const MAX_EXTRACT_PHOTOS = 8;

export const extractPhotoSchema = z.object({
  images: z
    .array(
      z.object({
        data: z.string().min(1, 'image data is required'),
        mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp', 'image/gif']),
      }),
    )
    .min(1, 'At least one image is required')
    .max(MAX_EXTRACT_PHOTOS, `At most ${MAX_EXTRACT_PHOTOS} images can be extracted at once`),
  /**
   * What the browser saw before re-encoding everything as JPEG (imageKind() in
   * src/lib/imageKind.ts): camera photos go to the `photo` task, screenshots
   * to `extract`. Older clients send nothing and are treated as photos, the
   * harder case.
   */
  kind: z.enum(['photo', 'screenshot']).default('photo'),
});

/**
 * Older clients send a single `imageBase64` + `mimeType`. Normalise both shapes
 * to the `images` array before validation.
 */
export function normaliseExtractPhotoBody(body: Record<string, unknown>) {
  if (body.images === undefined && body.imageBase64 !== undefined) {
    return { images: [{ data: body.imageBase64, mimeType: body.mimeType }], kind: body.kind };
  }
  return body;
}

export const extractPdfSchema = z.object({
  pdfBase64: z.string().min(1, 'pdfBase64 is required'),
});

/**
 * Pasted recipe text. The lower bound is the shortest thing that could still
 * be a recipe; the upper matches what URL extraction keeps of a page body.
 * Over-long text is refused rather than cut, because a silent cut drops the
 * end of the method, and a recipe missing its last steps looks complete.
 */
export const MIN_EXTRACT_TEXT = 30;
export const MAX_EXTRACT_TEXT = 20000;

export const extractTextSchema = z.object({
  text: z
    .string()
    .trim()
    .min(MIN_EXTRACT_TEXT, 'Paste the whole recipe — the ingredients and the steps.')
    .max(MAX_EXTRACT_TEXT, `That is too long to read in one go (the limit is ${MAX_EXTRACT_TEXT.toLocaleString('en')} characters). Paste just the recipe.`),
});

const nullableInteger = z.preprocess(
  (value) => value === undefined || value === '' ? null : value,
  z.number().int().nonnegative().nullable(),
);

const stringFromUnknown = z.preprocess(
  (value) => Array.isArray(value) ? value.join('\n') : value == null ? '' : String(value),
  z.string(),
);

/**
 * The part of the dish an ingredient belongs to ("Teig", "Füllung"); empty when
 * the recipe is not divided into parts. Tidied rather than refused: a heading
 * copied with its colon, or an overlong one, is still the right part.
 */
export const MAX_INGREDIENT_GROUP = 60;
export const ingredientGroup = z.preprocess(
  (value) => value == null ? '' : String(value),
  z.string().transform((group) => group.trim().replace(/\s*:+$/, '').trim().slice(0, MAX_INGREDIENT_GROUP)),
);

/**
 * What a US cup of an ingredient may weigh: dill sprigs are 9 g, honey 340 g.
 * Anything outside is a mistake (the weight of the whole amount, a word) and
 * is dropped rather than refused: the cup is then shown in millilitres.
 */
export const MIN_CUP_GRAMS = 5;
export const MAX_CUP_GRAMS = 400;
export const cupGrams = z.unknown().transform((value): number | undefined => {
  const grams = Math.round(typeof value === 'string' && value.trim() ? Number(value) : typeof value === 'number' ? value : NaN);
  return grams >= MIN_CUP_GRAMS && grams <= MAX_CUP_GRAMS ? grams : undefined;
});

export const extractedRecipeSchema = z.object({
  title: z.string().min(1),
  description: z.string().default(''),
  original_language: z.string().length(2).default('en'),
  servings: nullableInteger,
  // What servings counts (0088). Absent from cached answers made before;
  // anything off the list is dropped rather than refused.
  yield_unit: z.enum(YIELD_UNITS).nullable().catch(null),
  prep_time_mins: nullableInteger,
  cook_time_mins: nullableInteger,
  ingredients: z.array(
    z.object({
      amount: z.string().default(''),
      name: z.string().min(1),
      details: z.string().default(''),
      group: ingredientGroup,
      cup_grams: cupGrams.optional(),
    }),
  ).min(1),
  instructions: z.string().min(1),
  image_url: z.string().default(''),
  source_name: z.string().default(''),
});

/** How many search words are kept per recipe, and how long one may be. */
export const MAX_SEARCH_WORDS = 60;
export const MAX_SEARCH_WORD_LENGTH = 40;

/**
 * The tagging answer: tags, plus German and English search words. The words
 * are optional here although the answer format requires them: a recipe must
 * not go untagged because the model left them out.
 */
export const tagResultSchema = z.object({
  tags: z.array(z.string()).min(1),
  search_words: z.array(z.string()).default([]),
  // Optional for the same reason; enrich.ts cleans and bounds them.
  ask_questions: z.array(z.object({
    label_en: z.string().default(''),
    question_en: z.string().default(''),
    label_de: z.string().default(''),
    question_de: z.string().default(''),
  })).default([]),
  dish_look: z.string().default(''),
  sketch_ingredients: z.array(z.string()).default([]),
});

/** How long the description of a dish's look may be (migration 0084); a longer one is dropped, not cut. */
export const MAX_DISH_LOOK = 400;

/** How many raw ingredients are drawn beside a dish, and how long each may be (migration 0091). */
export const MAX_SKETCH_INGREDIENTS = 3;
export const MAX_SKETCH_INGREDIENT = 60;

/** How many questions are kept per recipe, and how long each part may be (migration 0083). */
export const MAX_ASK_QUESTIONS = 3;
export const MAX_ASK_LABEL = 32;
export const MAX_ASK_QUESTION = 160;

/** What a saved recipe makes; a number the model cannot stand behind is dropped, the unit must be one of the list. */
export const yieldResultSchema = z.object({
  servings: z.coerce.number().int().min(1).max(1000).nullable().catch(null),
  yield_unit: z.enum(YIELD_UNITS),
});

/**
 * What a cup of a saved recipe's ingredients weighs: null is the AI's "cannot
 * be weighed", undefined a number no cup of food can have.
 */
export const cupWeightsResultSchema = z.object({
  weights: z.array(z.object({
    n: z.coerce.number().int(),
    cup_grams: z.null().or(cupGrams),
  })),
});

export const nutritionResultSchema = z.object({
  calories: z.coerce.number().int().nonnegative(),
  protein_g: z.coerce.number().int().nonnegative(),
  carbs_g: z.coerce.number().int().nonnegative(),
  fat_g: z.coerce.number().int().nonnegative(),
  fiber_g: z.coerce.number().int().nonnegative(),
});

/**
 * A generated list, grouped by aisle. An empty group or an empty item is left
 * out rather than refused: the model sometimes lists an aisle with nothing in
 * it (`{ "category": "Meat & Fish", "items": [] }` on 2026-12-07), and refusing
 * failed the whole list with "Too small: expected array to have >=1 items"
 * although every item in it was fine; the same request answered a moment
 * later without the empty group. A group without a name keeps its items under
 * Other.
 */
export const shoppingResultSchema = z
  .array(z.object({ category: z.string(), items: z.array(z.string()) }))
  .transform((groups) => groups
    .map((g) => ({ category: g.category.trim() || 'Other', items: g.items.map((item) => item.trim()).filter(Boolean) }))
    .filter((g) => g.items.length > 0));

/**
 * The shopping answer: what to buy, and what the pantry already holds, both
 * grouped by aisle. Either may be empty (everything at home, or no pantry).
 */
export const shoppingAnswerSchema = z.object({
  list: shoppingResultSchema,
  in_pantry: shoppingResultSchema.default([]),
});

export const scaledIngredientsResultSchema = z.array(
  z.object({
    amount: z.string().default(''),
    name: z.string().min(1),
    details: z.string().default(''),
  }),
).min(1);

export const suggestResultSchema = z.array(z.string().uuid());

export const scaleSchema = z.object({
  recipeId: z.string().uuid().optional(),
  ingredients: z.array(
    z.object({
      amount: z.string().max(MAX_INGREDIENT_FIELD),
      name: z.string().min(1).max(MAX_INGREDIENT_FIELD),
      details: z.string().max(MAX_INGREDIENT_FIELD).optional().default(''),
    }),
  ).min(1, 'At least one ingredient is required').max(MAX_INGREDIENT_ROWS),
  currentServings: z.number().int().positive().max(1000),
  targetServings: z.number().int().positive().max(1000),
});

/**
 * A question about one recipe ("Ask about this recipe", a branch of
 * /api/scale). The recipe itself is read from the database, never from the
 * request; the request carries only the question, what the reader sees (the
 * servings on screen, the app's language) and the conversation so far.
 *
 * The earlier turns come from the browser, which keeps them only while the
 * recipe is open: nothing is stored. They are bounded like everything else the
 * allowance does not measure, since it counts calls, not their size.
 */
export const MAX_QUESTION = 500;
export const MAX_ANSWER = 4000;
/** Earlier questions sent along with a follow-up. The browser stops at this many. */
export const MAX_FOLLOW_UPS = 5;

export const askRecipeSchema = z.object({
  action: z.literal('ask'),
  recipeId: z.string().uuid('recipeId must be a UUID'),
  question: z.string().trim().min(1, 'Please type a question.').max(MAX_QUESTION, 'That question is too long.'),
  servings: z.number().int().positive().max(1000).optional(),
  language: z.enum(['en', 'de', 'fr', 'es']).optional().default('en'),
  history: z.array(z.object({
    question: z.string().max(MAX_QUESTION),
    answer: z.string().max(MAX_ANSWER),
  })).max(MAX_FOLLOW_UPS, 'Too many follow-up questions. Start a new conversation.').optional().default([]),
});

export const askResultSchema = z.object({
  answer: z.string().trim().min(1).max(MAX_ANSWER * 2),
});

export const coverCheckResultSchema = z.object({
  shows_dish: z.boolean(),
});

export const findImageSchema = z.object({
  title: z.string().min(1, 'title is required').max(MAX_TITLE),
  description: z.string().max(MAX_DESCRIPTION).optional(),
});

export const shareSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('send'),
    recipeId: z.string().uuid(),
    recipientEmail: z.string().email(),
  }),
  // A whole collection (migration 0089).
  z.object({
    action: z.literal('send-collection'),
    collectionId: z.string().uuid(),
    recipientEmail: z.string().email(),
  }),
  z.object({
    action: z.literal('accept'),
    shareId: z.string().uuid(),
    // The app's language, for the name of a collection that arrives beside
    // one of the same name: "(von Anna)" or "(from Anna)".
    language: z.enum(['en', 'de', 'fr', 'es']).optional().default('en'),
  }),
  z.object({
    action: z.literal('reject'),
    shareId: z.string().uuid(),
  }),
]);

/**
 * Which recipe, and into what. The text itself is read from the database
 * (api/translate.ts): it used to come with the request, so anyone who could
 * open a linked account's recipe could store a "translation" of it that said
 * whatever they liked. Older clients still send the text; it is ignored.
 */
export const translateSchema = z.object({
  recipeId: z.string().uuid('recipeId must be a UUID'),
  targetLanguage: z.enum(['en', 'de', 'fr', 'es'], { message: 'Unsupported language' }),
});

/**
 * Translated steps, one array entry per step, stored as the newline-separated
 * string the rest of the app expects. A line break *inside* an entry would
 * turn one step into two when the views split on line breaks, so it is
 * flattened to a space. A plain string is passed through: that is what the
 * model returned before steps were sent as an array, and the step-count check
 * in translationGuard.ts is what judges it.
 */
const stepsFromUnknown = z.preprocess(
  (value) => Array.isArray(value)
    ? value.map((step) => String(step ?? '').replace(/\s*\n+\s*/g, ' ').trim()).filter(Boolean).join('\n')
    : value == null ? '' : String(value),
  z.string(),
);

export const translationResultSchema = z.object({
  detectedSourceLanguage: z.preprocess(
    (value) => value == null ? undefined : String(value).slice(0, 2).toLowerCase(),
    z.string().length(2).optional(),
  ),
  title: stringFromUnknown.pipe(z.string().min(1)),
  description: stringFromUnknown,
  instructions: stepsFromUnknown.pipe(z.string().min(1)),
  ingredients: z.array(
    z.preprocess(
      (value) => {
        if (typeof value === 'string') return { amount: '', name: value, details: '' };
        return value;
      },
      z.object({
        amount: stringFromUnknown,
        name: stringFromUnknown.pipe(z.string().min(1)),
        details: stringFromUnknown,
        group: ingredientGroup,
      }),
    ),
  ).min(1),
});

/** How long a scene's text, its titles and a Creative text may be. */
export const MAX_SCENE = 600;
export const MAX_SCENE_TITLE = 60;
export const MAX_SURPRISE = 1200;

const oneLineTitle = z.string().trim().min(1).max(MAX_SCENE_TITLE).refine((v) => !/[\r\n]/.test(v), 'A title is one line.');

/** A scene as the model writes it: text for the picture, a title in each language, and the moment and place it chose. */
export const sceneResultSchema = z.object({
  scene: z.string().trim().min(1).max(MAX_SCENE),
  title_en: oneLineTitle,
  title_de: oneLineTitle,
  /** The moment and the place it chose from those offered; checked against them in writeScene. */
  moment: z.string().optional(),
  place: z.string().optional(),
});

/** A Creative picture's text, without its fixed ending. */
export const surpriseResultSchema = z.object({
  picture: z.string().trim().min(1).max(MAX_SURPRISE),
});

// ── Pictures: a person's actions on scenes (Task 7 of the picture styles) ──
const pictureStyleField = z.string().refine((id) => isPictureStyle(id), { message: 'Not a picture style this app offers' });

export const newSceneSchema = z.object({ recipeId: z.string().uuid() }).strict();

export const repaintSchema = z.object({
  recipeId: z.string().uuid(),
  sceneId: z.string().uuid(),
  style: pictureStyleField,
  variant: z.string().min(1).max(40).optional(),
}).strict().superRefine((value, ctx) => {
  if (value.variant === undefined) return;
  const variants = PICTURE_STYLES.find((s) => s.id === value.style)?.variants ?? [];
  if (!variants.some((v) => v.id === value.variant)) {
    ctx.addIssue({ code: 'custom', path: ['variant'], message: 'Not a variant of this style' });
  }
});

export const useSceneSchema = z.object({ recipeId: z.string().uuid(), sceneId: z.string().uuid() }).strict();

export const deletePicturesSchema = z.object({
  recipeId: z.string().uuid(),
  sceneId: z.string().uuid(),
  pictureId: z.string().uuid().optional(),
}).strict();

export const collectPicturesSchema = z.object({ recipeId: z.string().uuid().optional() }).strict();
