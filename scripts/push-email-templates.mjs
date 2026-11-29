// Sends the sign-in email templates to the live Supabase project.
//
//   node scripts/push-email-templates.mjs            shows what would be sent
//   node scripts/push-email-templates.mjs --apply    sends it
//
// Needs SUPABASE_ACCESS_TOKEN (supabase.com → Account → Access Tokens) and
// SUPABASE_PROJECT_ID (the project ref) in the environment, the same two the
// migration job uses.
//
// It changes the subjects and bodies of the six templates and nothing else.
// That is why it exists next to `supabase config push`: that command pushes
// the whole of supabase/config.toml, which is a minimal local config, and
// would set everything the file does not mention to the CLI's defaults on the
// live project: sign-up open again, custom SMTP off, localhost as site URL.
//
// Subjects and file paths are read from supabase/config.toml, so there is one
// place that says which email has which text.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/** config.toml's name for a template → the Management API's two fields. */
export const TEMPLATES = ['invite', 'confirmation', 'magic_link', 'recovery', 'email_change', 'reauthentication'];

/** The request body: a subject and a content field per template, nothing else. */
export function buildPayload(root = ROOT) {
  const toml = readFileSync(join(root, 'supabase/config.toml'), 'utf8');
  const payload = {};
  for (const name of TEMPLATES) {
    const section = toml.match(new RegExp(`\\[auth\\.email\\.template\\.${name}\\]\\s*\\nsubject = "([^"]+)"\\s*\\ncontent_path = "([^"]+)"`));
    if (!section) throw new Error(`supabase/config.toml has no [auth.email.template.${name}] with subject and content_path`);
    payload[`mailer_subjects_${name}`] = section[1];
    payload[`mailer_templates_${name}_content`] = readFileSync(join(root, section[2]), 'utf8');
  }
  return payload;
}

async function main() {
  const payload = buildPayload();
  const apply = process.argv.includes('--apply');
  for (const name of TEMPLATES) {
    console.log(`${name.padEnd(17)} ${payload[`mailer_subjects_${name}`]}  (${payload[`mailer_templates_${name}_content`].length} characters)`);
  }
  if (!apply) {
    console.log('\nNothing sent. Run again with --apply to store these in the Supabase project.');
    return;
  }
  const token = process.env.SUPABASE_ACCESS_TOKEN;
  const project = process.env.SUPABASE_PROJECT_ID;
  if (!token || !project) {
    console.error('\nSet SUPABASE_ACCESS_TOKEN and SUPABASE_PROJECT_ID first.');
    process.exit(1);
  }
  const res = await fetch(`https://api.supabase.com/v1/projects/${project}/config/auth`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    console.error(`\nSupabase answered ${res.status}: ${(await res.text()).slice(0, 500)}`);
    process.exit(1);
  }
  console.log('\nStored. Send yourself a magic link to see one arrive.');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
