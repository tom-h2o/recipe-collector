import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { serverMessageInGerman } from '../../shared/translateServerMessage';

const ROOT = join(__dirname, '..', '..');

describe('a server message in German', () => {
  it('finds exact entries and fills patterns', () => {
    expect(serverMessageInGerman('No recipe could be read from this picture.')).toBe('Aus diesem Bild ließ sich kein Rezept lesen.');
    expect(serverMessageInGerman('Saved: Omas Apfelkuchen')).toBe('Gespeichert: Omas Apfelkuchen');
    expect(serverMessageInGerman('Saved 2 of 3 recipes; 1 could not be read.')).toBe('2 von 3 Rezepten gespeichert; 1 ließen sich nicht lesen.');
    expect(serverMessageInGerman('Saved 3 recipes.')).toBe('3 Rezepte gespeichert.');
  });

  it('translates a reason carried inside another message, and leaves a title alone', () => {
    expect(serverMessageInGerman('No recipe could be saved. No recipe could be read from this picture.'))
      .toBe('Es konnte kein Rezept gespeichert werden. Aus diesem Bild ließ sich kein Rezept lesen.');
    // A recipe that happens to be called like a message stays a title.
    expect(serverMessageInGerman('Saved: Forbidden')).toBe('Gespeichert: Forbidden');
  });

  it('returns unknown text as it came', () => {
    expect(serverMessageInGerman('Something nobody wrote an entry for.')).toBe('Something nobody wrote an entry for.');
    expect(serverMessageInGerman('')).toBe('');
  });

  it('has German for every fixed message a Shortcut can be answered with', () => {
    const source = readFileSync(join(ROOT, 'api/_lib/shortcutImport.ts'), 'utf8');
    // Plain string literals handed to reply(), and the ones readSharedPage returns.
    const fixed = [
      ...[...source.matchAll(/reply\(\d+, '((?:[^'\\]|\\.)+)'\)/g)].map((m) => m[1]),
      ...[...source.matchAll(/^\s+(?:if \(.*\) )?return '((?:[^'\\]|\\.){20,})';$/gm)].map((m) => m[1]),
    ].map((text) => text.replace(/\\'/g, "'"));
    expect(fixed.length).toBeGreaterThanOrEqual(12);
    for (const message of fixed) expect(serverMessageInGerman(message), message).not.toBe(message);
  });

  it('has German for a refused link, with the way round it', () => {
    const refused = 'rewe.de does not let apps read its pages, so this recipe cannot be imported from the link. Open it in Safari and share it to "In die Speisekammer (Link)" instead.';
    const german = serverMessageInGerman(refused);
    expect(german).toMatch(/^rewe\.de /);
    expect(german.endsWith('Öffne die Seite in Safari und teile sie von dort an „In die Speisekammer (Link)“.')).toBe(true);
    expect(german).not.toMatch(/does not let apps/);
    for (const message of [
      'That page does not exist on chefkoch.de (any more). Check the link.',
      'edeka.de did not send the page (error 500). Try again later, or paste the recipe as text.',
      'Instagram did not show this post to Speisekammer: it may be private, or Instagram asked for a login.',
      'No recipe was found on this page.',
      "No recipe was found in this post's caption. If it is only in the video, it cannot be read from the link.",
    ]) expect(serverMessageInGerman(message), message).not.toBe(message);
  });

  it('has German for the messages built from parts', () => {
    for (const message of [
      'Got it. Reading the page now; the recipe will be in Speisekammer in about a minute.',
      'Got it. Reading the post now; the recipe will be in Speisekammer in about a minute.',
      'Got it. Reading the picture now; the recipe will be in Speisekammer in about a minute.',
      'Got it. Reading 3 pages now; the recipe will be in Speisekammer in about a minute.',
      'Got it. Reading 4 recipes now; they will be in Speisekammer in a few minutes.',
      'At most 12 pictures can be sent at once.',
      'Today\'s AI allowance is used up. Send it again tomorrow.',
      'The page could not be read just now. Please send it again later.',
      'The picture could not be read just now. Please send it again later.',
    ]) expect(serverMessageInGerman(message), message).not.toBe(message);
  });
});
