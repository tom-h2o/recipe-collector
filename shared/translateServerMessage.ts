/**
 * A message the server wrote in English, in German: looked up in
 * shared/serverMessagesDe.ts exactly, then against its entries with
 * {placeholders}, in the order written there. Unknown text comes back as it
 * came. The app does the same in src/i18n (translateMessage); this copy is for
 * the server, which answers the iPhone Shortcuts directly.
 *
 * A captured {reason} is itself a server message (a failure inside "No recipe
 * could be saved. {reason}") and is translated in turn; any other captured
 * value (a title, a number, a site's name) is put back as it is.
 */
import german from './serverMessagesDe.js';

let patterns: { regex: RegExp; names: string[]; text: string }[] | null = null;

function serverPatterns() {
  if (patterns) return patterns;
  patterns = [];
  for (const [key, text] of Object.entries(german)) {
    if (!key.includes('{')) continue;
    const names: string[] = [];
    const source = key
      .split(/(\{\w+\})/)
      .map((part) => {
        const name = /^\{(\w+)\}$/.exec(part)?.[1];
        if (name) { names.push(name); return '(.+?)'; }
        return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      })
      .join('');
    patterns.push({ regex: new RegExp(`^${source}$`, 's'), names, text });
  }
  return patterns;
}

export function serverMessageInGerman(message: string): string {
  if (!message) return message;
  const exact = german[message];
  if (exact) return exact;
  for (const { regex, names, text } of serverPatterns()) {
    const match = regex.exec(message);
    if (!match) continue;
    return text.replace(/\{(\w+)\}/g, (whole, name: string) => {
      const i = names.indexOf(name);
      if (i < 0) return whole;
      const value = match[i + 1];
      return name === 'reason' ? serverMessageInGerman(value) : value;
    });
  }
  return message;
}
