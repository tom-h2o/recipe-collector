import { t } from '@/i18n';

/**
 * Finds cooking durations in a step so cook mode can offer a one-tap timer.
 *
 * Roughly a quarter of the steps in this vault mention one ("simmer for 10
 * minutes"), across English, German and Polish — the three languages present in
 * the recipes. Anything not recognised simply offers no chip; the manual timer
 * is always available, so a miss costs nothing while a false positive would put
 * a nonsense button in front of someone mid-cook.
 */
export interface ParsedDuration {
  /** Shown on the chip, e.g. "30 min". */
  label: string;
  seconds: number;
}

/** Unit words per language, mapped to seconds. Longest forms first so "min" cannot shadow "minuten". */
const UNITS: { pattern: string; seconds: number }[] = [
  { pattern: 'godzin(?:y|ę|a)?|stunden?|hours?|hrs?|std', seconds: 3600 },
  { pattern: 'minut(?:y|ę|a)?|minuten?|minutes?|mins?', seconds: 60 },
  { pattern: 'sekund(?:y|ę|a)?|sekunden?|seconds?|secs?', seconds: 1 },
];

const UNIT_ALTERNATION = UNITS.map((u) => u.pattern).join('|');

const GLYPHS: Record<string, number> = { '½': 1 / 2, '¼': 1 / 4, '¾': 3 / 4, '⅓': 1 / 3, '⅔': 2 / 3 };
const GLYPH_CLASS = Object.keys(GLYPHS).join('');

/** "1 1/2", "3/4", "1½", "½", "1.5", "20", most specific first: "3/4 Stunde" is not 4 hours. */
const NUMBER = String.raw`\d+\s+\d+\/\d+|\d+\/\d+|\d*\s*[${GLYPH_CLASS}]|\d+(?:[.,]\d+)?`;

function valueOf(written: string): number {
  const glyph = written.match(new RegExp(`^(\\d*)\\s*([${GLYPH_CLASS}])$`));
  if (glyph) return Number(glyph[1] || 0) + GLYPHS[glyph[2]];
  const fraction = written.match(/^(?:(\d+)\s+)?(\d+)\/(\d+)$/);
  if (fraction) return Number(fraction[1] ?? 0) + Number(fraction[2]) / Number(fraction[3]);
  return Number(written.replace(',', '.'));
}

/**
 * A number, optionally a range ("20-30", "20 to 30", "20 bis 30"), then a unit.
 * The unit is mandatory: without it "180" in "heat to 180" would become a timer.
 */
const DURATION = new RegExp(
  String.raw`(${NUMBER})\s*(?:(?:-|–|—|to|bis|do)\s*(${NUMBER}))?\s*(${UNIT_ALTERNATION})\b`,
  'gi',
);

function secondsForUnit(unit: string): number {
  const lower = unit.toLowerCase();
  for (const { pattern, seconds } of UNITS) {
    if (new RegExp(`^(?:${pattern})$`, 'i').test(lower)) return seconds;
  }
  return 0;
}

/**
 * Never rounds a label away from the time it will actually count. An earlier
 * version rounded to whole minutes, so a 90-second timer offered a chip reading
 * "2 min" — half a minute of overcooking for whoever trusted the label.
 */
export function formatDuration(seconds: number): string {
  if (seconds < 60) return t('{s} sec', { s: seconds });

  if (seconds < 3600) {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return s === 0 ? t('{m} min', { m }) : t('{m} min {s} sec', { m, s });
  }

  const h = Math.floor(seconds / 3600);
  const remainder = seconds % 3600;
  if (remainder === 0) return t('{h} hr', { h });
  const m = Math.floor(remainder / 60);
  const s = remainder % 60;
  if (s !== 0) return t('{h} hr {m} min {s} sec', { h, m, s });
  return t('{h} hr {m} min', { h, m });
}

/** mm:ss, or h:mm:ss past an hour. For the running countdown. */
export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${mins}:${pad(secs)}`;
}

/** Anything longer than this in one step is a marinade or a prove, not a timer someone stands over. */
const MAX_SECONDS = 24 * 3600;

export function parseDurations(text: string): ParsedDuration[] {
  if (!text) return [];
  const found: ParsedDuration[] = [];
  const seen = new Set<number>();

  for (const match of text.matchAll(DURATION)) {
    const unitSeconds = secondsForUnit(match[3]);
    if (!unitSeconds) continue;

    // A range offers both ends: "press for 20-30 minutes" is two useful timers,
    // and picking one for the cook would be guessing.
    for (const raw of [match[1], match[2]]) {
      if (!raw) continue;
      const value = valueOf(raw.trim());
      if (!Number.isFinite(value) || value <= 0) continue;

      const seconds = Math.round(value * unitSeconds);
      if (seconds <= 0 || seconds > MAX_SECONDS) continue;
      if (seen.has(seconds)) continue;

      seen.add(seconds);
      found.push({ label: formatDuration(seconds), seconds });
    }
  }

  // Ordered shortest first, and capped: a step listing six durations would push
  // the step text off a phone screen.
  return found.sort((a, b) => a.seconds - b.seconds).slice(0, 4);
}
