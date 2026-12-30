type Row = Record<string, unknown>;

/**
 * The columns a copy takes from its original, for `userId`: an accepted share
 * or collection (server) and "Save to my recipes" (browser). Named one by one,
 * so the owner's notes, rating and share link stay behind. The newer ones only
 * when the original has them, so a copy made in the minutes before a migration
 * has run does not fail on a column that is not there yet.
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
    // The copy opens in the language the original was read in: its
    // translation is copied too. From then on it is its owner's own choice.
    preferred_language: original.preferred_language ?? null,
    user_id: userId,
    // What tagging wrote. The copy is not tagged again: without the embedding
    // it was never suggested, without the words not found in other languages.
    ...(original.embedding ? { embedding: original.embedding } : {}),
    ...(typeof original.yield_unit === 'string' ? { yield_unit: original.yield_unit } : {}),
    ...(typeof original.search_keywords === 'string' ? { search_keywords: original.search_keywords } : {}),
    ...(Array.isArray(original.ask_questions) ? { ask_questions: original.ask_questions } : {}),
    ...(typeof original.dish_look === 'string' ? { dish_look: original.dish_look } : {}),
    ...(Array.isArray(original.sketch_ingredients) ? { sketch_ingredients: original.sketch_ingredients } : {}),
    ...(typeof original.sketch_url === 'string' ? { sketch_url: original.sketch_url } : {}),
    ...(typeof original.cover_shows_dish === 'boolean' ? { cover_shows_dish: original.cover_shows_dish } : {}),
  };
}
