import type { Ingredient } from '@/types';

// Matches amounts including:
// - Integers and decimals: 1, 1.5, .5
// - Fractions: 1/2, 3/4
// - Mixed numbers: 1 1/2, 1½
// - Unicode vulgar fractions: ½ ¼ ¾ ⅓ ⅔ ⅛ ⅜ ⅝ ⅞
// - Ranges: 2-3
// Optionally followed by a unit
const UNICODE_FRACTIONS: Record<string, string> = {
  '½': '1/2', '¼': '1/4', '¾': '3/4',
  '⅓': '1/3', '⅔': '2/3',
  '⅛': '1/8', '⅜': '3/8', '⅝': '5/8', '⅞': '7/8',
};

const AMOUNT_RE =
  /^((?:\d+\s*[-–]?\s*)?(?:\d+\/\d+|[\d.,]+|[½¼¾⅓⅔⅛⅜⅝⅞])?\s*(?:tbsp?|tsp?|tablespoons?|teaspoons?|cups?|fl\.?\s*oz\.?|oz\.?|lbs?|pounds?|kg|g|ml|l|liters?|litres?|cloves?|bunches?|heads?|slices?|pieces?|pinch(?:es)?|handfuls?|cans?|whole|large|medium|small|stalks?|sprigs?|leaves?|sheets?|blocks?)?(?:\s|$))/i;

function normaliseAmount(raw: string): string {
  return raw.replace(/[½¼¾⅓⅔⅛⅜⅝⅞]/g, (ch) => UNICODE_FRACTIONS[ch] ?? ch).trim();
}

export function parseIngredients(raw: Ingredient[] | string[]): Ingredient[] {
  if (!raw || raw.length === 0) return [];
  if (typeof raw[0] === 'object' && 'name' in raw[0]) return raw as Ingredient[];
  return (raw as string[]).map((s) => {
    const match = s.match(AMOUNT_RE);
    const rawAmount = match ? match[0].trim() : '';
    const amount = normaliseAmount(rawAmount);
    const rest = rawAmount ? s.slice(rawAmount.length).trim() : s.trim();
    let name = rest;
    let details = '';
    if (rest.includes(',')) {
      const parts = rest.split(',');
      name = parts[0].trim();
      details = parts.slice(1).join(',').trim();
    }
    return { amount, name, details };
  });
}

/** The fractions written as one character, and what each is worth. */
const FRACTION_GLYPHS: readonly [string, number][] = [
  ['⅛', 1 / 8], ['¼', 1 / 4], ['⅓', 1 / 3], ['⅜', 3 / 8], ['½', 1 / 2], ['⅝', 5 / 8], ['⅔', 2 / 3], ['¾', 3 / 4], ['⅞', 7 / 8],
];
const GLYPH_VALUE = new Map(FRACTION_GLYPHS);
const GLYPH_CLASS = FRACTION_GLYPHS.map(([glyph]) => glyph).join('');

/**
 * A thousand written in groups, "1.000 g" or "1,500 ml", but only before grams
 * or millilitres: "1.250 kg" and "1,125 l" are decimals. Read as a decimal,
 * "1.000 g" was shown as "1 g". A space counts only in "1 000", since
 * "1 400 g tin" is one tin of 400 g.
 */
const GROUPED = '([1-9]\\d{0,2}(?:(?:\\.\\d{3})+|(?:,\\d{3})+|[ \\u00a0\\u202f]000))'
  + '(?=(?:\\s*[-–]\\s*[\\d.,]+)?\\s*(?:g|gr|gramm|grams?|grammes?|gramos?|ml|mg)\\b)';

/**
 * One quantity in an amount, whole: a mixed number ("1 ½", "1½", "1 1/2"), a
 * fraction ("1/2", "½") or a number ("2", "1.5", "1,5", ".5"). Read as one,
 * because the old rule scaled every run of digits on its own: "1/2" doubled
 * became "2/4", "½" was not scaled at all and "1,5" doubled became "2,10".
 */
const QUANTITY_RE = new RegExp(
  [
    GROUPED,
    `(\\d+)\\s*([${GLYPH_CLASS}])`,
    '(\\d+)\\s+(\\d+)\\/(\\d+)',
    '(\\d+)\\/(\\d+)',
    `([${GLYPH_CLASS}])`,
    '(\\d+(?:[.,]\\d+)?|\\.\\d+)',
  ].join('|'),
  'g',
);

/** A value as a whole number and one of the fractions above, or null when it is neither. */
function asFraction(value: number): string | null {
  const whole = Math.floor(value);
  const rest = value - whole;
  if (rest < 0.01) return String(whole);
  if (rest > 0.99) return String(whole + 1);
  const glyph = FRACTION_GLYPHS.find(([, worth]) => Math.abs(rest - worth) < 0.01)?.[0];
  if (!glyph) return null;
  return whole > 0 ? `${whole} ${glyph}` : glyph;
}

function asDecimal(value: number, comma: boolean): string {
  const text = value % 1 === 0 ? String(value) : value.toFixed(2).replace(/\.?0+$/, '');
  return comma ? text.replace('.', ',') : text;
}

/** A grouped thousand times `scale`, grouped the way it was written ("1.250 g" halved is "625 g"). */
function scaleGrouped(written: string, scale: number): string {
  const mark = written.replace(/\d/g, '')[0];
  const [whole, rest] = asDecimal(Number(written.replace(/\D/g, '')) * scale, false).split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+$)/g, mark);
  return rest ? `${grouped}${mark === ',' ? '.' : ','}${rest}` : grouped;
}

/**
 * Multiplies every quantity in an amount ("200 g", "1-2 EL", "1½ tbsp",
 * "1,5 kg") by `scale`. A quantity keeps the way it was written: a fraction
 * stays a fraction where the result is one, a decimal comma stays a comma.
 * With `'fractions'` every result that is a common fraction is written as one,
 * so half of "1 Ei" is "½ Ei" rather than "0.5 Ei". An amount without a number
 * ("eine Prise") comes back as it was, and so does a plain number that is not
 * scaled ("1.50 kg").
 */
export function scaleAmount(amount: string, scale: number, style: 'auto' | 'fractions' = 'auto'): string {
  return amount.replace(QUANTITY_RE, (match, groupedNumber, mixedWhole, mixedGlyph, longWhole, longTop, longBottom, top, bottom, glyph, decimal) => {
    if (groupedNumber) return scale === 1 ? match : scaleGrouped(groupedNumber, scale);
    if (decimal && scale === 1 && style === 'auto') return match;
    let value: number;
    let fraction = true;
    if (mixedGlyph) value = Number(mixedWhole) + (GLYPH_VALUE.get(mixedGlyph) ?? 0);
    else if (longBottom) {
      if (Number(longBottom) === 0) return match;
      value = Number(longWhole) + Number(longTop) / Number(longBottom);
    } else if (bottom) {
      if (Number(bottom) === 0) return match;
      value = Number(top) / Number(bottom);
    } else if (glyph) value = GLYPH_VALUE.get(glyph) ?? 0;
    else {
      value = Number(String(decimal).replace(',', '.'));
      fraction = false;
    }
    const scaled = value * scale;
    if (fraction || style === 'fractions') {
      const written = asFraction(scaled);
      if (written !== null) return written;
    }
    return asDecimal(scaled, !fraction && String(decimal).includes(','));
  });
}
