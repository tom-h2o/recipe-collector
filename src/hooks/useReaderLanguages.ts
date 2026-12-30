import { useCallback, useState } from 'react';
import type { Recipe } from '@/types';

/** Recipe id → the language chosen here; '' is the original, chosen on purpose. */
type Choices = Record<string, string>;

const keyFor = (userId: string) => `sk-reading-languages:${userId}`;

function stored(userId: string | null): Choices {
  if (!userId) return {};
  try {
    const value: unknown = JSON.parse(localStorage.getItem(keyFor(userId)) ?? '{}');
    return value && typeof value === 'object' && !Array.isArray(value) ? (value as Choices) : {};
  } catch {
    return {};
  }
}

/**
 * The language this person reads a connected account's recipe in, kept on the
 * device. `recipes.preferred_language` belongs to the owner: a reader may not
 * write it, so a translation they chose, or had just had made, was never
 * shown. Until they choose, a recipe opens as its owner reads it.
 */
export function useReaderLanguages(userId: string | null) {
  const [held, setHeld] = useState<{ userId: string | null; choices: Choices }>(() => ({ userId, choices: stored(userId) }));
  // Someone else signed in: their choices, before anything is drawn.
  if (held.userId !== userId) setHeld({ userId, choices: stored(userId) });
  const { choices } = held;

  const setLanguage = useCallback((recipeId: string, language: string | null) => {
    if (!userId) return;
    const next = { ...stored(userId), [recipeId]: language ?? '' };
    try {
      localStorage.setItem(keyFor(userId), JSON.stringify(next));
    } catch {
      // Kept for this visit only.
    }
    setHeld((prev) => ({ userId, choices: { ...prev.choices, ...next } }));
  }, [userId]);

  /** The recipe with the language this person reads it in; one's own is returned as it is. */
  const asRead = useCallback(<T extends Pick<Recipe, 'id' | 'user_id' | 'preferred_language'>>(recipe: T): T => {
    if (!userId || !recipe.user_id || recipe.user_id === userId || !(recipe.id in choices)) return recipe;
    return { ...recipe, preferred_language: choices[recipe.id] || null };
  }, [userId, choices]);

  return { asRead, setLanguage };
}
