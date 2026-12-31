import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The migration job applies new migrations to the live database. It must wait
 * for the job that runs the row level security tests on those migrations, or a
 * policy that opens someone's recipes is live while its test is still failing.
 */
const workflow = fs.readFileSync(path.join(process.cwd(), '.github/workflows/ci.yml'), 'utf8');

/** The text of one job, up to the next one. */
function job(name: string): string {
  const start = workflow.search(new RegExp(`^ {2}${name}:`, 'm'));
  if (start < 0) throw new Error(`no job called ${name}`);
  const rest = workflow.slice(start + 1);
  const end = rest.search(/^ {2}[\w-]+:/m);
  return end < 0 ? rest : rest.slice(0, end);
}

describe('the migration of the live database', () => {
  it('waits for the checks and for the database tests', () => {
    expect(job('rls')).toContain('supabase test db');
    expect(job('migrate-production')).toMatch(/needs:\s*\[\s*validate\s*,\s*rls\s*\]/);
  });
});
