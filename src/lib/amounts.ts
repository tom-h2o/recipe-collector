import { scaleAmount } from '@/lib/recipeUtils';

/**
 * Amounts belong to the recipe, not to a language (docs/design/2026-12-23-amounts-one-truth.md).
 *
 * The number shown is always the original's, scaled; a translation only
 * supplies the words around it ("2 EL" for "2 tbsp"). Units nobody uses here
 * (cups, ounces, pounds) are shown as grams or millilitres with "≈", and the
 * amount as the recipe writes it beside them. An amount edited in a
 * translation is written into the original (`carryAmount`).
 */

export type UnitSystem = 'metric' | 'original';

type Lang = 'en' | 'de' | 'fr' | 'es' | 'pl';
const LANGS: readonly Lang[] = ['en', 'de', 'fr', 'es', 'pl'];

interface UnitDef {
  id: string;
  /** Every way of writing it, by language, lower case. */
  words: Partial<Record<Lang, string[]>>;
  /** How it is written in each language: one, more than one. */
  show: Partial<Record<Lang, [string, string]>>;
  /** What it converts to under Metric. */
  to?: { ml: number } | { g: number };
}

const same = (word: string): Partial<Record<Lang, [string, string]>> =>
  Object.fromEntries(LANGS.map((l) => [l, [word, word]]));

/** A US cup, as conversions in recipes usually count it. */
const CUP_ML = 240;

const UNITS: UnitDef[] = [
  {
    id: 'tbsp',
    words: {
      en: ['tbsp', 'tbs', 'tbl', 'tablespoon', 'tablespoons'],
      de: ['el', 'esslöffel'],
      fr: ['c. à s.', 'c.à.s.', 'cuillère à soupe', 'cuillères à soupe', 'cs'],
      es: ['cda', 'cdas', 'cucharada', 'cucharadas'],
      pl: ['łyżka', 'łyżki', 'łyżek'],
    },
    show: { en: ['tbsp', 'tbsp'], de: ['EL', 'EL'], fr: ['c. à s.', 'c. à s.'], es: ['cda.', 'cdas.'], pl: ['łyżka', 'łyżki'] },
  },
  {
    id: 'tsp',
    words: {
      en: ['tsp', 'teaspoon', 'teaspoons'],
      de: ['tl', 'teelöffel'],
      fr: ['c. à c.', 'c.à.c.', 'cuillère à café', 'cuillères à café', 'cc'],
      es: ['cdta', 'cdtas', 'cucharadita', 'cucharaditas'],
      pl: ['łyżeczka', 'łyżeczki', 'łyżeczek'],
    },
    show: { en: ['tsp', 'tsp'], de: ['TL', 'TL'], fr: ['c. à c.', 'c. à c.'], es: ['cdta.', 'cdtas.'], pl: ['łyżeczka', 'łyżeczki'] },
  },
  {
    id: 'cup',
    words: { en: ['cup', 'cups', 'c'], de: ['tasse', 'tassen'], fr: ['tasse', 'tasses'], es: ['taza', 'tazas'] },
    show: { en: ['cup', 'cups'], de: ['Tasse', 'Tassen'], fr: ['tasse', 'tasses'], es: ['taza', 'tazas'], pl: ['szklanka', 'szklanki'] },
    to: { ml: CUP_ML },
  },
  {
    // A Polish glass is a cup measure of its own, 250 ml.
    id: 'szklanka',
    words: { pl: ['szklanka', 'szklanki', 'szklanek'] },
    show: { en: ['cup', 'cups'], de: ['Tasse', 'Tassen'], fr: ['tasse', 'tasses'], es: ['taza', 'tazas'], pl: ['szklanka', 'szklanki'] },
    to: { ml: 250 },
  },
  {
    id: 'pinch',
    words: { en: ['pinch', 'pinches'], de: ['prise', 'prisen'], fr: ['pincée', 'pincées'], es: ['pizca', 'pizcas'], pl: ['szczypta', 'szczypty'] },
    show: { en: ['pinch', 'pinches'], de: ['Prise', 'Prisen'], fr: ['pincée', 'pincées'], es: ['pizca', 'pizcas'], pl: ['szczypta', 'szczypty'] },
  },
  {
    id: 'clove',
    words: { en: ['clove', 'cloves'], de: ['zehe', 'zehen'], fr: ['gousse', 'gousses'], es: ['diente', 'dientes'], pl: ['ząbek', 'ząbki', 'ząbków'] },
    show: { en: ['clove', 'cloves'], de: ['Zehe', 'Zehen'], fr: ['gousse', 'gousses'], es: ['diente', 'dientes'], pl: ['ząbek', 'ząbki'] },
  },
  {
    id: 'can',
    words: { en: ['can', 'cans', 'tin', 'tins'], de: ['dose', 'dosen'], fr: ['boîte', 'boîtes'], es: ['lata', 'latas'], pl: ['puszka', 'puszki', 'puszek'] },
    show: { en: ['can', 'cans'], de: ['Dose', 'Dosen'], fr: ['boîte', 'boîtes'], es: ['lata', 'latas'], pl: ['puszka', 'puszki'] },
  },
  {
    id: 'pack',
    words: { en: ['packet', 'packets', 'pack', 'packs'], de: ['päckchen', 'pck', 'packung', 'packungen'], fr: ['sachet', 'sachets'], es: ['sobre', 'sobres'], pl: ['opakowanie', 'opakowania'] },
    show: { en: ['packet', 'packets'], de: ['Päckchen', 'Päckchen'], fr: ['sachet', 'sachets'], es: ['sobre', 'sobres'], pl: ['opakowanie', 'opakowania'] },
  },
  {
    id: 'bunch',
    words: { en: ['bunch', 'bunches'], de: ['bund'], fr: ['botte', 'bottes'], es: ['manojo', 'manojos'], pl: ['pęczek', 'pęczki'] },
    show: { en: ['bunch', 'bunches'], de: ['Bund', 'Bund'], fr: ['botte', 'bottes'], es: ['manojo', 'manojos'], pl: ['pęczek', 'pęczki'] },
  },
  {
    id: 'slice',
    words: { en: ['slice', 'slices'], de: ['scheibe', 'scheiben'], fr: ['tranche', 'tranches'], es: ['rebanada', 'rebanadas'], pl: ['plaster', 'plastry'] },
    show: { en: ['slice', 'slices'], de: ['Scheibe', 'Scheiben'], fr: ['tranche', 'tranches'], es: ['rebanada', 'rebanadas'], pl: ['plaster', 'plastry'] },
  },
  {
    id: 'handful',
    words: { en: ['handful', 'handfuls'], de: ['handvoll'], fr: ['poignée', 'poignées'], es: ['puñado', 'puñados'], pl: ['garść', 'garści'] },
    show: { en: ['handful', 'handfuls'], de: ['Handvoll', 'Handvoll'], fr: ['poignée', 'poignées'], es: ['puñado', 'puñados'], pl: ['garść', 'garści'] },
  },
  {
    id: 'piece',
    words: { en: ['piece', 'pieces'], de: ['stück', 'stk'], fr: ['pièce', 'pièces'], es: ['unidad', 'unidades'], pl: ['sztuka', 'sztuki', 'sztuk'] },
    show: { en: ['piece', 'pieces'], de: ['Stück', 'Stück'], fr: ['pièce', 'pièces'], es: ['unidad', 'unidades'], pl: ['sztuka', 'sztuki'] },
  },
  { id: 'g', words: { en: ['g', 'gram', 'grams'], de: ['gramm'], fr: ['gramme', 'grammes'], es: ['gramo', 'gramos'] }, show: same('g') },
  { id: 'kg', words: { en: ['kg'] }, show: same('kg') },
  { id: 'ml', words: { en: ['ml'] }, show: same('ml') },
  { id: 'l', words: { en: ['l', 'liter', 'liters', 'litre', 'litres'], de: ['liter'], fr: ['litre', 'litres'], es: ['litro', 'litros'], pl: ['litr', 'litry'] }, show: same('l') },
  { id: 'floz', words: { en: ['fl oz', 'fl. oz', 'fl.oz', 'fluid ounce', 'fluid ounces'] }, show: same('fl oz'), to: { ml: 29.57 } },
  { id: 'oz', words: { en: ['oz', 'ounce', 'ounces'], de: ['unze', 'unzen'] }, show: same('oz'), to: { g: 28.35 } },
  { id: 'lb', words: { en: ['lb', 'lbs', 'pound', 'pounds'] }, show: { ...same('lb'), en: ['lb', 'lbs'] }, to: { g: 453.6 } },
];

/** Every written form, longest first, so "fl oz" wins over "oz" and "cloves" over "c". */
const ALIASES: { word: string; unit: UnitDef; lang: Lang }[] = UNITS
  .flatMap((unit) => LANGS.flatMap((lang) => (unit.words[lang] ?? []).map((word) => ({ word, unit, lang }))))
  .sort((a, b) => b.word.length - a.word.length);

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const FRACTIONS = '½¼¾⅓⅔⅛⅜⅝⅞';
const QTY = `\\d+\\s*[${FRACTIONS}]|\\d+\\s+\\d+\\/\\d+|\\d+\\/\\d+|[${FRACTIONS}]|\\d+(?:[.,]\\d+)?|\\.\\d+`;
const LEAD_RE = new RegExp(`^\\s*((?:${QTY})(?:\\s*[-–]\\s*(?:${QTY}))?)(\\s*)`);
const QTY_RE = new RegExp(QTY, 'g');
const UNIT_RE = new RegExp(`^(${ALIASES.map((a) => escape(a.word)).join('|')})\\.?(?=$|[\\s,;:()/])`, 'i');
const GLYPHS: Record<string, number> = { '½': 1 / 2, '¼': 1 / 4, '¾': 3 / 4, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 1 / 8, '⅜': 3 / 8, '⅝': 5 / 8, '⅞': 7 / 8 };

function valueOf(q: string): number {
  const glyph = q.match(new RegExp(`^(\\d*)\\s*([${FRACTIONS}])$`));
  if (glyph) return Number(glyph[1] || 0) + GLYPHS[glyph[2]];
  const mixed = q.match(/^(\d+)\s+(\d+)\/(\d+)$/);
  if (mixed) return Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3]);
  const fraction = q.match(/^(\d+)\/(\d+)$/);
  if (fraction) return Number(fraction[1]) / Number(fraction[2]);
  return Number(q.replace(',', '.'));
}

/** Every quantity in a text, as numbers. */
function valuesIn(text: string): number[] {
  return [...text.matchAll(QTY_RE)].map((m) => valueOf(m[0].trim()));
}

interface Parsed {
  lead: string;
  values: number[];
  sep: string;
  unit: UnitDef | null;
  unitLang: Lang | null;
  unitText: string;
  rest: string;
}

/** "1 ½ cups, sifted" → lead "1 ½", unit cup, rest ", sifted"; null when it does not start with a number. */
function parse(amount: string): Parsed | null {
  const lead = amount.match(LEAD_RE);
  if (!lead) return null;
  const after = amount.slice(lead[0].length);
  const unitMatch = after.match(UNIT_RE);
  const alias = unitMatch ? ALIASES.find((a) => a.word === unitMatch[1].toLowerCase()) ?? null : null;
  return {
    lead: lead[1],
    values: valuesIn(lead[1]),
    sep: lead[2],
    unit: alias?.unit ?? null,
    unitLang: alias?.lang ?? null,
    unitText: unitMatch ? unitMatch[0] : '',
    rest: unitMatch ? after.slice(unitMatch[0].length) : after,
  };
}

const asLang = (code: string | null | undefined): Lang | null => {
  const short = (code ?? '').slice(0, 2).toLowerCase();
  return (LANGS as readonly string[]).includes(short) ? (short as Lang) : null;
};

const isMore = (values: number[]) => (values[values.length - 1] ?? 1) > 1;

function unitWord(unit: UnitDef, lang: Lang, values: number[]): string | null {
  const forms = unit.show[lang];
  return forms ? forms[isMore(values) ? 1 : 0] : null;
}

/** "1 cups" → "1 cup", "2 Tasse" → "2 Tassen", when the word is one of our own forms. */
function agree(amount: string): string {
  const p = parse(amount);
  if (!p?.unit || !p.unitLang) return amount;
  const forms = p.unit.show[p.unitLang];
  if (!forms || !forms.includes(p.unitText)) return amount;
  const wanted = forms[isMore(p.values) ? 1 : 0];
  return wanted === p.unitText ? amount : `${p.lead}${p.sep}${wanted}${p.rest}`;
}

function sameNumbers(a: string, b: string): boolean {
  const x = valuesIn(a);
  const y = valuesIn(b);
  return x.length === y.length && x.every((v, i) => Math.abs(v - y[i]) < 1e-6);
}

/** The original's unit word in another language; the amount unchanged when the unit is not known. */
function translateUnit(amount: string, to: Lang): string {
  const p = parse(amount);
  if (!p?.unit) return amount;
  const word = unitWord(p.unit, to, p.values);
  return word ? `${p.lead}${p.sep}${word}${p.rest}` : amount;
}

/**
 * The amount as the language shown writes it, scaled: the translation's words
 * when its numbers are the original's, else the original's number with its
 * unit word translated, or as written when the unit is not known.
 */
export function localAmount(original: string, translated: string | null | undefined, scale: number, to: string | null | undefined): string {
  const scaled = agree(scaleAmount(original ?? '', scale) || (original ?? ''));
  const lang = asLang(to);
  if (typeof translated !== 'string' || !lang) return scaled;
  if (sameNumbers(original ?? '', translated)) return agree(scaleAmount(translated, scale) || translated);
  return translateUnit(scaled, lang);
}

/** What a cup of a dry ingredient weighs, found by its name in any of the app's languages. Most specific first. */
const GRAMS_PER_CUP: [RegExp, number | null][] = [
  // Something else with a dry ingredient in its name: butternut squash is not
  // butter, sugar snap peas not sugar, flour tortillas not flour. null: measured.
  [/butternut|butternuss|butter ?beans?|butter lettuce|butterkeks|sugar ?snap|snap peas|zuckerschote|zuckererbse|zuckermais|tortilla|tortell?ini|ravioli|noodle|nudel|nouille|fideo|makaron|rice (paper|cakes?|crackers?)|reis(papier|waffel)|cauliflower rice|blumenkohlreis|cottage cheese|hüttenkäse|ricotta/, null],
  [/cream cheese|frischkäse|queso crema|fromage frais|serek śmietankowy/, 230],
  // Liquids first: buttermilk is not butter, coconut milk not coconut. null: measured.
  [/milk|milch|lait|leche|mleko|maślanka|water|wasser|\beau\b|agua|woda|\boil\b|öl\b|huile|aceite|olej|cream|sahne|crème|nata|śmietan|juice|saft|\bjus\b|zumo|\bsok\b|broth|stock|brühe|fond|caldo|bulion|wine|wein|\bvin\b|vino|wino|vinegar|essig|vinaigre|vinagre|ocet|syrup|sirup|sirop|jarabe|honey|honig|\bmiel\b|miód|yog[h]?urt|joghurt|yaourt|jogurt/, null],
  [/powdered sugar|icing sugar|confectioners|puderzucker|sucre glace|az[uú]car glas|cukier puder/, 120],
  [/brown sugar|brauner zucker|rohrzucker|cassonade|sucre roux|az[uú]car moren|cukier brązowy|muscovado/, 210],
  [/sugar|zucker|sucre|az[uú]car|cukier/, 200],
  [/peanut butter|erdnussbutter|beurre de cacahu|mantequilla de cacahuete|masło orzechowe/, 250],
  [/butter|beurre|mantequilla|masło/, 227],
  [/almond flour|almond meal|ground almonds|gemahlene mandeln|mandelmehl|poudre d'amande|amandes en poudre|harina de almendra|almendra molida|mielone migdały/, 100],
  [/breadcrumb|bread crumb|panko|semmelbrösel|paniermehl|chapelure|pan rallado|bułka tarta/, 110],
  [/cornstarch|corn starch|cornflour|speisestärke|maisstärke|fécule|ma[iï]zena|almidón de ma[ií]z|skrobia/, 120],
  [/shredded coconut|desiccated coconut|coconut flakes|kokosraspeln|kokosflocken|noix de coco râpée|coco rallado|wiórki kokosowe/, 85],
  [/flour|mehl|farine|harina|mąka/, 125],
  [/\boats\b|oatmeal|haferflocken|flocons d'avoine|avena|płatki owsiane/, 90],
  [/\brice\b|\breis\b|\briz\b|\barroz\b|\bryż/, 190],
  [/cocoa|kakao|cacao/, 85],
  [/chocolate chips|chocolate chunks|schokotropfen|schokoladenstückchen|pépites de chocolat|chispas de chocolate|krople czekoladowe/, 170],
  [/cheese|käse|parmesan|fromage|queso|\bser\b/, 100],
  [/walnut|pecan|hazelnut|almond|\bnuts\b|nüsse|mandeln|noix|noisette|amande|nueces|avellana|almendra|orzech/, 120],
];

function gramsPerCup(name: string): number | null {
  const lower = name.toLowerCase();
  return GRAMS_PER_CUP.find(([pattern]) => pattern.test(lower))?.[1] ?? null;
}

const COMMA_LANGS: readonly Lang[] = ['de', 'fr', 'es', 'pl'];

function rounded(value: number): number {
  if (value < 10) return Math.round(value);
  if (value < 250) return Math.round(value / 5) * 5;
  return Math.round(value / 10) * 10;
}

function written(values: number[], small: string, big: string, lang: Lang | null): string {
  const comma = lang !== null && COMMA_LANGS.includes(lang);
  const large = Math.max(...values) >= 1000;
  const numbers = values.map((v) => {
    if (!large) return String(rounded(v));
    const text = (Math.round(v / 100) / 10).toString();
    return comma ? text.replace('.', ',') : text;
  });
  return `≈ ${numbers.join('–')} ${large ? big : small}`;
}

/**
 * Cups, ounces, pounds and fluid ounces as grams or millilitres, "≈ 250 g";
 * null when the amount has none of them or already says it in metric.
 * A cup is weighed when the ingredient is a known dry one, else measured.
 */
export function metricAmount(amount: string, name: string, to: string | null | undefined): string | null {
  if (!amount || /\d\s*(g|kg|ml|l)\b/i.test(amount)) return null;
  const p = parse(amount);
  if (!p?.unit?.to || p.values.length === 0) return null;
  const lang = asLang(to);
  if ('g' in p.unit.to) return written(p.values.map((v) => v * (p.unit!.to as { g: number }).g), 'g', 'kg', lang);
  const ml = p.unit.to.ml;
  const isCup = p.unit.id === 'cup' || p.unit.id === 'szklanka';
  const grams = isCup ? gramsPerCup(name) : null;
  if (grams !== null) return written(p.values.map((v) => (v * ml * grams) / CUP_ML), 'g', 'kg', lang);
  return written(p.values.map((v) => v * ml), 'ml', 'l', lang);
}

export interface ShownAmount {
  amount: string;
  /** The amount as the recipe writes it, when `amount` was converted. */
  asWritten?: string;
}

/** What the ingredient table shows for one amount. */
export function shownAmount(args: {
  original: string;
  translated?: string | null;
  name: string;
  scale: number;
  to: string | null | undefined;
  system: UnitSystem;
}): ShownAmount {
  const local = localAmount(args.original, args.translated, args.scale, args.to);
  if (args.system === 'original') return { amount: local };
  const metric = metricAmount(scaleAmount(args.original ?? '', args.scale) || args.original, args.name, args.to);
  return metric ? { amount: metric, asWritten: local } : { amount: local };
}

/** One line, for paper, the chat copy and cook mode: "≈ 250 g (2 cups)". */
export function withAsWritten(ing: { amount?: string | null; asWritten?: string | null }): string {
  const amount = ing.amount ?? '';
  return ing.asWritten ? `${amount} (${ing.asWritten})` : amount;
}

/**
 * An amount edited in a translation, as the original should now say it.
 * Unchanged → the original as it was. Only the number changed → the
 * original's own words with the new number. A unit the dictionary knows →
 * written in the original's language. Anything else → as typed.
 */
export function carryAmount(original: string, before: string, after: string, originalLanguage: string | null | undefined): string {
  if (after.trim() === before.trim()) return original;
  const next = parse(after);
  if (!next) return after.trim();
  const old = parse(original);
  const lang = old?.unitLang ?? asLang(originalLanguage) ?? 'en';
  if (old && next.unit && old.unit && next.unit.id === old.unit.id) {
    const forms = old.unit.show[lang];
    const word = forms && forms.includes(old.unitText) ? forms[isMore(next.values) ? 1 : 0] : old.unitText;
    return `${next.lead}${old.sep}${word}${old.rest}`;
  }
  if (next.unit) {
    const word = unitWord(next.unit, lang, next.values) ?? next.unitText;
    return `${next.lead}${next.sep || ' '}${word}${next.rest}`;
  }
  if (old && !old.unit && next.rest.trim() === '') return `${next.lead}${old.sep}${old.rest}`.trim();
  return after.trim();
}
