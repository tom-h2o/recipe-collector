/**
 * Questions for "Ask about this recipe" that fit one recipe (migration 0083):
 * written by the AI when the recipe is tagged, stored in
 * `recipes.ask_questions`, shown by the app as tappable starting points.
 * Shared, because the server writes this shape and the app reads it.
 */

export interface AskQuestionText {
  /**
   * One short question (since 0087), shown in full on its chip and put into
   * the field as it is. Rows written before had a chip label as well, which
   * read ambiguously ("Tofu not crispy?"); it is ignored.
   */
  question: string;
}

/** One question, in both of the app's languages. */
export interface AskQuestion {
  en: AskQuestionText;
  de: AskQuestionText;
}

function textOf(value: unknown): AskQuestionText | null {
  if (typeof value !== 'object' || value === null) return null;
  const { question } = value as Record<string, unknown>;
  if (typeof question !== 'string' || !question.trim()) return null;
  return { question: question.trim() };
}

/**
 * The questions to show, in the app's language: what is stored is a jsonb
 * column the owner's own client could also write, so nothing about its shape
 * is trusted. Anything unreadable is left out; an empty list means "show the
 * general starting points".
 */
export function askQuestionsFor(stored: unknown, language: string): AskQuestionText[] {
  if (!Array.isArray(stored)) return [];
  const out: AskQuestionText[] = [];
  for (const item of stored) {
    if (typeof item !== 'object' || item === null) continue;
    const texts = item as Record<string, unknown>;
    const text = textOf(texts[language]) ?? textOf(texts.en);
    if (text) out.push(text);
  }
  return out.slice(0, 3);
}
