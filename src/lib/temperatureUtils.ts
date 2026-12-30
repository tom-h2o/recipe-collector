/**
 * Temperature conversion utilities.
 * All recipes are stored with temperatures as-extracted (usually °C from our prompts).
 * At display time, we convert to the user's preferred unit.
 */

const NUMBER = '\\d+(?:[.,]\\d+)?';
// The first end of a range, "350-", "180 bis ", "350°–": its number, then what stands between.
const RANGE_START = `(?:(${NUMBER})(\\s*°?\\s*(?:-|–|—|bis|to|à)\\s*))?`;
const temperature = (unit: string) => new RegExp(`${RANGE_START}(${NUMBER})${unit}\\b`, 'gi');

// Matches patterns like: 180°C  180 °C  180–200 °C
const C_PATTERN = temperature('\\s*°\\s*C');
// Matches patterns like: 350°F  350 °F  350-375°F
const F_PATTERN = temperature('\\s*°\\s*F');
// Matches written-out forms: "180 degrees Celsius", "180 degrees C"
const DEGREES_C_PATTERN = temperature('\\s+degrees?\\s+(?:Celsius|centigrade|C)');
const DEGREES_F_PATTERN = temperature('\\s+degrees?\\s+(?:Fahrenheit|F)');

function toF(celsius: number): number {
  return Math.round(celsius * 9 / 5 + 32);
}

function toC(fahrenheit: number): number {
  return Math.round((fahrenheit - 32) * 5 / 9);
}

/** Replaces every match, both ends of a range, with the other unit. */
function convert(text: string, patterns: RegExp[], to: (value: number) => number, unit: 'C' | 'F'): string {
  const converted = (written: string) => to(parseFloat(written.replace(',', '.')));
  return patterns.reduce((result, pattern) => result.replace(pattern, (_match, start?: string, between?: string, end?: string) =>
    `${start ? `${converted(start)}${between}` : ''}${converted(end ?? '')}°${unit}`), text);
}

/**
 * Convert all temperature mentions in `text` to the target unit.
 * Only converts temperatures that are in the OTHER unit — avoids double-conversion.
 */
export function convertTemperaturesInText(text: string, targetUnit: 'C' | 'F'): string {
  if (!text) return text;
  return targetUnit === 'F'
    ? convert(text, [C_PATTERN, DEGREES_C_PATTERN], toF, 'F')
    : convert(text, [F_PATTERN, DEGREES_F_PATTERN], toC, 'C');
}
