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

const MISSING = { label: msg('Missing ingredient'), fill: msg("I don't have this"), open: true };
const VEGETARIAN = { label: msg('Vegetarian'), fill: msg('How do I make this vegetarian?'), open: false };

/**
 * The general starting points, for a recipe whose own questions have not
 * been written (tagged before migration 0083, or the model gave none). The
 * first two need the ingredient; the others are easier to adjust than to
 * retype.
 */
const GENERAL = [
  MISSING,
  { label: msg('Only frozen'), fill: msg('I only have this frozen'), open: true },
  { label: msg('Make ahead'), fill: msg('Can I prepare this ahead?'), open: false },
  VEGETARIAN,
];

/** Tags under which "How do I make this vegetarian?" makes no sense. */
const ALREADY_VEGETARIAN = ['Vegetarian', 'Vegan'];

/**
 * The chips under the field. A recipe's own questions (written by the AI
 * when it was tagged, `recipes.ask_questions`) come first, and "Missing
 * ingredient" stays after them: it fits every dish, and the AI's are about
 * this one. Without its own questions, the general ones, minus "vegetarian"
 * for a dish that already is: a vegetarian pizza used to be offered it.
 */
export function askStarters(stored: unknown, tags: readonly string[], language: string, t: (key: string) => string): AskStarter[] {
  const translated = (s: AskStarter) => ({ ...s, label: t(s.label), fill: t(s.fill) });
  const own = askQuestionsFor(stored, language);
  if (own.length) {
    return [...own.map((q) => ({ label: q.label, fill: q.question, open: false })), translated(MISSING)];
  }
  const vegetarian = tags.some((tag) => ALREADY_VEGETARIAN.includes(tag));
  return GENERAL.filter((s) => !(vegetarian && s === VEGETARIAN)).map(translated);
}
