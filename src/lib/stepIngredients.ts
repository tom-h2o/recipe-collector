import type { Ingredient } from '@/types';

/**
 * Which ingredients a step mentions, so cook mode can show them under it
 * ("For this step: 250g Mehl · 3 Eier") without the cook opening the list.
 *
 * Deliberately simple matching on words, for the languages in the vault
 * (German and English): a word of the ingredient's name, minus a plural or
 * inflection ending, begins a word of the step ("Zwiebel" in "Zwiebeln
 * würfeln", "tomato" in "Add the tomatoes"), or a word of the step ends a
 * German compound in the name ("Brühe" for "Gemüsebrühe", "Milch" for
 * "Kokosmilch"). Short words and describing words are ignored. A miss only
 * means the cook opens the full list; a false hit shows one ingredient too
 * many, so the rules lean towards missing.
 */

/** Lowercased words of letters only, umlauts included. */
function words(text: string): string[] {
  return text.toLowerCase().match(/\p{L}+/gu) ?? [];
}

const ENDINGS = ['es', 'en', 'n', 's', 'e'];

/** Drops one plural or inflection ending, keeping at least three letters. */
function stem(word: string): string {
  for (const end of ENDINGS) {
    if (word.endsWith(end) && word.length - end.length >= 3) return word.slice(0, -end.length);
  }
  return word;
}

/** Words in a name that say what kind, not what: never a reason to match. */
const DESCRIBING = new Set([
  'and', 'or', 'with', 'of', 'the', 'fresh', 'large', 'small', 'medium', 'ground', 'dried', 'chopped', 'whole', 'some',
  'und', 'oder', 'mit', 'frisch', 'frische', 'frischer', 'frisches', 'groß', 'große', 'großer', 'klein', 'kleine', 'kleiner',
  'gemahlen', 'gemahlener', 'getrocknet', 'getrocknete', 'gehackt', 'gehackte', 'ganze', 'etwas',
  // Around a part's name ("Für den Teig", "For the sauce"), should one arrive with them.
  'for', 'für', 'den', 'dem', 'der', 'die', 'das', 'zum', 'zur',
]);

/** Words that say a step uses a part's ingredients as a whole: "alle Zutaten für den Teig". */
const WHOLE_PART = new Set(['zutaten', 'ingredients']);

/** The stems of a name's words that count: no short or describing words. */
function nameStems(name: string): string[] {
  return words(name).filter((w) => w.length >= 3 && !DESCRIBING.has(w)).map(stem);
}

/** Positions of the step words a name matches; empty when it is not mentioned. */
function matchedWords(name: string, stepWords: string[], stepStems: string[]): number[] {
  const stems = nameStems(name);
  const hits: number[] = [];
  stepWords.forEach((w, i) => {
    const s = stepStems[i];
    if (stems.some((n) =>
      w.startsWith(n) ||
      // A step word at the end of a German compound: "Brühe" in "Gemüsebrühe".
      (s.length >= 4 && n.length > s.length && n.endsWith(s)),
    )) hits.push(i);
  });
  return hits;
}

/**
 * Indexes of the ingredients the step mentions, in the order of the list.
 *
 * Where the recipe is divided into parts (`group`), a step that names a part
 * ("Für die Füllung Butter und Zucker verrühren") takes an ingredient both
 * parts have from the part it names: the butter of the filling, not the
 * dough's as well. "Alle Zutaten für den Teig" brings the whole part; a part
 * named alone ("den Teig ausrollen") brings nothing, since the step is about
 * what was made of it.
 */
export function ingredientsInStep(step: string, ingredients: readonly Pick<Ingredient, 'name' | 'group'>[]): number[] {
  const stepWords = words(step);
  if (stepWords.length === 0) return [];
  const stepStems = stepWords.map(stem);

  const hits = ingredients.map((ingredient) => matchedWords(ingredient.name, stepWords, stepStems));

  const groups = [...new Set(ingredients.map((i) => i.group?.trim() ?? '').filter(Boolean))];
  const named = new Set(groups.filter((g) => matchedWords(g, stepWords, stepStems).length > 0));
  const inNamed = (index: number) => named.has(ingredients[index].group?.trim() ?? '');

  // Step words already accounted for by an ingredient of a named part.
  const covered = new Set<number>();
  hits.forEach((h, index) => { if (inNamed(index)) h.forEach((w) => covered.add(w)); });

  const wholePart = named.size > 0 && stepWords.some((w) => WHOLE_PART.has(w));
  const found: number[] = [];
  hits.forEach((h, index) => {
    if (wholePart && inNamed(index)) { found.push(index); return; }
    if (h.length === 0) return;
    // Another part's ingredient matched only by words a named part's ingredient took.
    if (named.size > 0 && !inNamed(index) && h.every((w) => covered.has(w))) return;
    found.push(index);
  });
  return found;
}
