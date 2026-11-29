import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
// @ts-expect-error a plain .mjs script without types
import { buildPayload, TEMPLATES } from '../../scripts/push-email-templates.mjs';

/**
 * The emails Supabase Auth sends (supabase/templates/, named in
 * supabase/config.toml, sent to the live project by
 * scripts/push-email-templates.mjs). A template without its link is an email
 * nobody can act on, and the script must never touch anything but templates.
 */
const ROOT = join(__dirname, '..', '..');
const read = (name: string) => readFileSync(join(ROOT, 'supabase/templates', `${name}.html`), 'utf8');

describe('the sign-in email templates', () => {
  it('has a file for every template the script sends, and no stray ones', () => {
    const files = readdirSync(join(ROOT, 'supabase/templates')).map((f) => f.replace(/\.html$/, '')).sort();
    expect(files).toEqual([...TEMPLATES].sort());
  });

  it.each(TEMPLATES as string[])('%s carries what the reader acts on, in German and English', (name) => {
    const html = read(name);
    if (name === 'reauthentication') {
      expect(html).toContain('{{ .Token }}');
      expect(html).not.toContain('{{ .ConfirmationURL }}');
    } else {
      // The button, and the address written out for when the button fails.
      expect(html.match(/\{\{ \.ConfirmationURL \}\}/g)!.length).toBeGreaterThanOrEqual(3);
    }
    expect(html).toContain('lang="de"');
    expect(html).toContain('lang="en"');
    // "du", never "Sie", as in the app.
    expect(html).not.toMatch(/\bSie\b|\bIhre?[mnrs]?\b/);
    // The logo comes from the app's own address; no other picture is loaded.
    const images = [...html.matchAll(/<img[^>]+src="([^"]+)"/g)].map((m) => m[1]);
    expect(images).toEqual(['{{ .SiteURL }}/icon-192.png']);
    expect(existsSync(join(ROOT, 'public/icon-192.png'))).toBe(true);
  });

  it('tells an invited person where their recipes are sent', () => {
    expect(read('invite')).toMatch(/Anthropic und Google/);
    expect(read('invite')).toMatch(/Anthropic and Google/);
  });

  it('names an existing file for every template in config.toml', () => {
    const toml = readFileSync(join(ROOT, 'supabase/config.toml'), 'utf8');
    const paths = [...toml.matchAll(/content_path = "([^"]+)"/g)].map((m) => m[1]);
    expect(paths).toHaveLength(TEMPLATES.length);
    for (const p of paths) expect(existsSync(join(ROOT, p)), p).toBe(true);
  });
});

describe('the script that sends them', () => {
  it('sends a subject and a body per template and nothing else', () => {
    const payload = buildPayload() as Record<string, string>;
    expect(Object.keys(payload).sort()).toEqual(
      (TEMPLATES as string[]).flatMap((n) => [`mailer_subjects_${n}`, `mailer_templates_${n}_content`]).sort(),
    );
    for (const value of Object.values(payload)) expect(value.length).toBeGreaterThan(10);
    // Sign-up, SMTP and the site URL are settings of the live project: never from here.
    expect(Object.keys(payload).join(' ')).not.toMatch(/smtp|signup|site_url|uri_allow/i);
  });

  it('only talks to the Supabase project when asked to', () => {
    const script = readFileSync(join(ROOT, 'scripts/push-email-templates.mjs'), 'utf8');
    expect(script).toMatch(/if \(!apply\) \{[\s\S]*?return;/);
  });
});
