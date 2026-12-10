import { msg } from '@/i18n';
import { askQuestionsFor } from '../../shared/askQuestions';

/** A chip under the field in "Ask about this recipe", already in the app's language. */
export interface AskStarter {
  /** What the chip says. */
  label: string;
  /** What a tap puts into the field (it is not sent). */
  fill: string;
  /** Completed by the cook: a colon and a space follow `fill`. */
  open: boolean;
}

/**
 * The two beginnings that fit nearly every dish: a tap puts "I'm missing: " or
 * "I only have: " into the field and the cook types the ingredient (frozen,
 * dried, tinned…). They come first, before the recipe's own questions.
 */
const TEMPLATES = [
  { label: msg("I'm missing …"), fill: msg("I'm missing"), open: true },
  { label: msg('I only have …'), fill: msg('I only have'), open: true },
];
const VEGETARIAN = { label: msg('How do I make this vegetarian?'), fill: msg('How do I make this vegetarian?'), open: false };

/**
 * After the templates, for a recipe whose own questions have not been written
 * (tagged before migration 0083, or the model gave none).
 */
const GENERAL = [
  { label: msg('Can I prepare this ahead?'), fill: msg('Can I prepare this ahead?'), open: false },
  VEGETARIAN,
];

/** Tags under which "How do I make this vegetarian?" makes no sense. */
const ALREADY_VEGETARIAN = ['Vegetarian', 'Vegan'];

/**
 * The chips under the field: the two templates, then the recipe's own
 * questions (written by the AI when it was tagged, `recipes.ask_questions`),
 * each a short label whose tap puts the whole question into the field, which
 * grows to show all of it. Without its own questions, two general ones, minus
 * "vegetarian" for a dish that already is: a vegetarian pizza used to be
 * offered it.
 */
export function askStarters(stored: unknown, tags: readonly string[], language: string, t: (key: string) => string): AskStarter[] {
  const translated = (s: AskStarter) => ({ ...s, label: t(s.label), fill: t(s.fill) });
  const templates = TEMPLATES.map(translated);
  const own = askQuestionsFor(stored, language);
  if (own.length) {
    return [...templates, ...own.map((q) => ({ label: q.label, fill: q.question, open: false }))];
  }
  const vegetarian = tags.some((tag) => ALREADY_VEGETARIAN.includes(tag));
  return [...templates, ...GENERAL.filter((s) => !(vegetarian && s === VEGETARIAN)).map(translated)];
}

/**
 * The line under "Ask about this recipe" in the recipe: its first own
 * question, so it says something about this dish (it said "Missing
 * something? Only have it frozen?" under every recipe), else null.
 */
export function firstAskQuestion(stored: unknown, language: string): string | null {
  return askQuestionsFor(stored, language)[0]?.question ?? null;
}
