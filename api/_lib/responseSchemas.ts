import { AVAILABLE_TAGS } from '../../shared/tags.js';
import { YIELD_UNITS } from '../../shared/yieldUnits.js';
import { Type } from '@google/genai';
import type { Schema } from '@google/genai';

/**
 * Response schemas passed to Gemini as `responseSchema`.
 *
 * `responseMimeType: 'application/json'` only asks for JSON; the model can still
 * emit something that does not parse. Four of the five failures ever recorded in
 * gemini_logs were exactly that — "Expected ',' or '}' after property value" on
 * tag, translate and extract — each costing a second billed call to the JSON
 * repair path, which then failed too.
 *
 * A responseSchema switches Gemini to constrained decoding, so the output is
 * structurally guaranteed. The Zod schemas in schemas.ts still run on the result:
 * these constrain shape, Zod enforces the finer rules Gemini cannot express
 * (a two-letter language code, a uuid, a non-empty string). Belt and braces on
 * purpose — this is untrusted model output.
 *
 * Gemini supports only a subset of JSON Schema: object/array/string/number/
 * integer/boolean, plus properties, required, items, enum, nullable and
 * propertyOrdering. No unions, no defaults, no min/max on strings.
 */

const ingredientItem: Schema = {
  type: Type.OBJECT,
  properties: {
    amount: { type: Type.STRING },
    name: { type: Type.STRING },
    details: { type: Type.STRING },
  },
  required: ['amount', 'name', 'details'],
  propertyOrdering: ['amount', 'name', 'details'],
};

/**
 * An ingredient with the part of the dish it belongs to ("Teig", "Füllung"),
 * empty when the recipe is not divided into parts. For reading and
 * translating a recipe; scaling changes amounts only and keeps the plain item.
 */
const groupedIngredientItem: Schema = {
  type: Type.OBJECT,
  properties: {
    amount: { type: Type.STRING },
    name: { type: Type.STRING },
    details: { type: Type.STRING },
    group: { type: Type.STRING },
  },
  required: ['amount', 'name', 'details', 'group'],
  propertyOrdering: ['amount', 'name', 'details', 'group'],
};

/**
 * An ingredient as a recipe is read: also what a cup of it weighs, when it is
 * measured in cups (CUP_WEIGHT_RULE). Not asked for when translating: amounts
 * belong to the recipe, not to a language.
 */
const readIngredientItem: Schema = {
  ...groupedIngredientItem,
  properties: { ...groupedIngredientItem.properties, cup_grams: { type: Type.INTEGER, nullable: true } },
  required: ['amount', 'name', 'details', 'group', 'cup_grams'],
  propertyOrdering: ['amount', 'name', 'details', 'group', 'cup_grams'],
};

export const extractedRecipeResponseSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    title: { type: Type.STRING },
    description: { type: Type.STRING },
    // Zod additionally enforces exactly two characters.
    original_language: { type: Type.STRING },
    servings: { type: Type.INTEGER, nullable: true },
    // What servings counts (0088): only the list's values can be answered.
    yield_unit: { type: Type.STRING, enum: [...YIELD_UNITS], nullable: true },
    prep_time_mins: { type: Type.INTEGER, nullable: true },
    cook_time_mins: { type: Type.INTEGER, nullable: true },
    ingredients: { type: Type.ARRAY, items: readIngredientItem },
    instructions: { type: Type.STRING },
    image_url: { type: Type.STRING },
    source_name: { type: Type.STRING },
  },
  required: [
    'title', 'description', 'original_language', 'servings', 'yield_unit', 'prep_time_mins',
    'cook_time_mins', 'ingredients', 'instructions', 'image_url', 'source_name',
  ],
  propertyOrdering: [
    'title', 'description', 'original_language', 'servings', 'yield_unit', 'prep_time_mins',
    'cook_time_mins', 'ingredients', 'instructions', 'image_url', 'source_name',
  ],
};

/**
 * Only the tags on the list (shared/tags.ts) can be answered at all, so a
 * made-up tag is impossible rather than filtered out afterwards. enrich.ts
 * still filters, for cached answers from before this and for safety.
 */
export const tagListSchema: Schema = {
  type: Type.ARRAY,
  items: { type: Type.STRING, format: 'enum', enum: [...AVAILABLE_TAGS] },
};

/**
 * What the tagging call answers: the tags, and the words the vault search
 * should find this recipe by in German and English (migration 0080). One call
 * for both, because both come from reading the same recipe once.
 */
export const tagResponseSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    tags: tagListSchema,
    search_words: { type: Type.ARRAY, items: { type: Type.STRING } },
    // Questions for "Ask about this recipe" (migration 0083), in both of the
    // app's languages. Flat keys rather than nested objects per language:
    // one level is all both providers' formats need to hold the shape.
    ask_questions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          label_en: { type: Type.STRING },
          question_en: { type: Type.STRING },
          label_de: { type: Type.STRING },
          question_de: { type: Type.STRING },
        },
        required: ['label_en', 'question_en', 'label_de', 'question_de'],
        propertyOrdering: ['label_en', 'question_en', 'label_de', 'question_de'],
      },
    },
    // How the dish looks, for its drawn picture (migration 0084).
    dish_look: { type: Type.STRING },
    // Raw ingredients drawn beside the dish (migration 0091).
    sketch_ingredients: { type: Type.ARRAY, items: { type: Type.STRING } },
  },
  required: ['tags', 'search_words', 'ask_questions', 'dish_look', 'sketch_ingredients'],
  propertyOrdering: ['tags', 'search_words', 'ask_questions', 'dish_look', 'sketch_ingredients'],
};

/** What a cup of a saved recipe's ingredients weighs (the admin's backfill, cupBackfill.ts). */
export const cupWeightsResponseSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    weights: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: { n: { type: Type.INTEGER }, cup_grams: { type: Type.INTEGER, nullable: true } },
        required: ['n', 'cup_grams'],
        propertyOrdering: ['n', 'cup_grams'],
      },
    },
  },
  required: ['weights'],
  propertyOrdering: ['weights'],
};

/** What a saved recipe makes (the admin's backfill, 0088). */
export const yieldResponseSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    servings: { type: Type.INTEGER, nullable: true },
    yield_unit: { type: Type.STRING, enum: [...YIELD_UNITS] },
  },
  required: ['servings', 'yield_unit'],
  propertyOrdering: ['servings', 'yield_unit'],
};

export const nutritionResponseSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    calories: { type: Type.INTEGER },
    protein_g: { type: Type.INTEGER },
    carbs_g: { type: Type.INTEGER },
    fat_g: { type: Type.INTEGER },
    fiber_g: { type: Type.INTEGER },
  },
  required: ['calories', 'protein_g', 'carbs_g', 'fat_g', 'fiber_g'],
  propertyOrdering: ['calories', 'protein_g', 'carbs_g', 'fat_g', 'fiber_g'],
};

const shoppingGroups: Schema = {
  type: Type.ARRAY,
  items: {
    type: Type.OBJECT,
    properties: {
      category: { type: Type.STRING },
      items: { type: Type.ARRAY, items: { type: Type.STRING } },
    },
    required: ['category', 'items'],
    propertyOrdering: ['category', 'items'],
  },
};

/** What to buy, and what the pantry already holds (migration 0081). */
export const shoppingResponseSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    list: shoppingGroups,
    in_pantry: shoppingGroups,
  },
  required: ['list', 'in_pantry'],
  propertyOrdering: ['list', 'in_pantry'],
};

export const scaledIngredientsResponseSchema: Schema = {
  type: Type.ARRAY,
  items: ingredientItem,
};

/** Zod additionally requires each entry to be a uuid. */
export const suggestResponseSchema: Schema = {
  type: Type.ARRAY,
  items: { type: Type.STRING },
};

export const translationResponseSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    detectedSourceLanguage: { type: Type.STRING },
    title: { type: Type.STRING },
    description: { type: Type.STRING },
    // One entry per step, not one string. As a single string the steps were
    // only line breaks inside it, and the model returned steps 1 to 4 as one
    // paragraph — nothing in a STRING says where a step ends.
    instructions: { type: Type.ARRAY, items: { type: Type.STRING } },
    ingredients: { type: Type.ARRAY, items: groupedIngredientItem },
  },
  // detectedSourceLanguage stays optional: it is advisory, and forcing the model
  // to invent one when it cannot tell is worse than its absence.
  required: ['title', 'description', 'instructions', 'ingredients'],
  propertyOrdering: ['detectedSourceLanguage', 'title', 'description', 'instructions', 'ingredients'],
};

/** "Ask about this recipe": one answer, as plain text with paragraphs. */
export const askResponseSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    answer: { type: Type.STRING },
  },
  required: ['answer'],
  propertyOrdering: ['answer'],
};

/** Whether a recipe's cover shows the dish (migration 0085). */
export const coverCheckResponseSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    shows_dish: { type: Type.BOOLEAN },
  },
  required: ['shows_dish'],
  propertyOrdering: ['shows_dish'],
};

export const sceneResponseSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    scene: { type: Type.STRING },
    title_en: { type: Type.STRING },
    title_de: { type: Type.STRING },
    moment: { type: Type.STRING },
    place: { type: Type.STRING },
  },
  required: ['scene', 'title_en', 'title_de', 'moment', 'place'],
  propertyOrdering: ['scene', 'title_en', 'title_de', 'moment', 'place'],
};

export const surpriseResponseSchema: Schema = {
  type: Type.OBJECT,
  properties: { picture: { type: Type.STRING } },
  required: ['picture'],
  propertyOrdering: ['picture'],
};
