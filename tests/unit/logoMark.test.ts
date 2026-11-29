import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The Speisekammer mark (a preserving jar with an S) is drawn in two places:
 * the React component every screen uses, and the script that draws the favicon
 * and the home-screen icons, which are files and cannot import a component.
 * Two copies of a drawing drift; this holds them to the same shapes.
 */
const ROOT = join(__dirname, '..', '..');
const component = readFileSync(join(ROOT, 'src/components/SpeisekammerLogo.tsx'), 'utf8');
const script = readFileSync(join(ROOT, 'scripts/make-icons.mjs'), 'utf8');

function constant(source: string, name: string): string {
  const m = source.match(new RegExp(`const ${name} = '([^']+)'`));
  if (!m) throw new Error(`${name} is not a plain string constant any more`);
  return m[1];
}

describe('the logo mark', () => {
  it('has the same jar and the same S in the app and in the icon files', () => {
    expect(constant(script, 'BODY')).toBe(constant(component, 'BODY'));
    expect(constant(script, 'S')).toBe(constant(component, 'S'));
    // The lid is a rectangle: an object in the component, a tag in the script.
    const lid = component.match(/const LID = \{ x: ([\d.]+), y: ([\d.]+), width: ([\d.]+), height: ([\d.]+), rx: ([\d.]+) \}/);
    expect(lid).not.toBeNull();
    const [, x, y, width, height, rx] = lid!;
    expect(script).toContain(`<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="${rx}"/>`);
  });

  it('is in the tab icon, drawn in the brand green', () => {
    const favicon = readFileSync(join(ROOT, 'public/favicon.svg'), 'utf8');
    expect(favicon).toContain(constant(component, 'BODY'));
    expect(favicon).toContain(constant(component, 'S'));
    expect(favicon).toContain('#315f3b');
  });

  it('is the only drawing of the logo: no screen carries a copy of its own', () => {
    // The header and the footer each had the old key pasted in, slightly different.
    for (const file of ['Layout.tsx', 'RecipeVault.tsx', 'AuthGate.tsx', 'AboutPage.tsx', 'PublicRecipe.tsx']) {
      const source = readFileSync(join(ROOT, 'src/components', file), 'utf8');
      expect(source, file).toContain('SpeisekammerLogo');
      expect(source, file).not.toMatch(/viewBox="0 0 36 36"/);
    }
  });

  it('shows no key on the sign-in and set-password screens', () => {
    // The set-password screen carried a key icon beside its heading, meant as
    // "password"; for an invited person it was the first thing of the app
    // they saw, and it read as the old key logo.
    const source = readFileSync(join(ROOT, 'src/components/AuthGate.tsx'), 'utf8');
    expect(source).not.toMatch(/\bKey(Round|Square)?\b/);
  });

  it('ships every icon file the script writes', () => {
    for (const file of script.matchAll(/join\(PUBLIC, '([^']+)'\)/g)) {
      expect(existsSync(join(ROOT, 'public', file[1])), file[1]).toBe(true);
    }
  });
});
