import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { AI_TASK_IDS } from '../../api/_lib/supabase';

/**
 * Migration 0086 gave every task its own model, because Settings no longer
 * offers a main model to follow. It names the tasks itself (SQL cannot import
 * AI_TASK_IDS), so a task it missed would silently keep following a setting
 * nobody can see any more.
 */
describe('every task has its own model on row 1', () => {
  it('names exactly the tasks the app has', () => {
    const sql = fs.readFileSync(path.join(__dirname, '../../supabase/migrations/0086_every_task_its_model.sql'), 'utf8');
    const list = sql.match(/unnest\(array\[([^\]]+)\]\)/)?.[1] ?? '';
    const tasks = [...list.matchAll(/'([^']+)'/g)].map((m) => m[1]);
    // Tasks added later get their entry from the migration that adds them.
    const later = fs.readdirSync(path.join(__dirname, '../../supabase/migrations'))
      .filter((f) => /^0(08[7-9]|09\d|[1-9]\d\d)_/.test(f))
      .flatMap((f) => {
        const text = fs.readFileSync(path.join(__dirname, '../../supabase/migrations', f), 'utf8');
        const build = text.match(/set task_models\s*=\s*jsonb_build_object\(([^)]*)\)/)?.[1] ?? '';
        return [...build.matchAll(/'([a-z-]+)'\s*,\s*'(?:claude|gemini)[^']*'/g)].map((m) => m[1]);
      });
    const m93 = fs.readFileSync(path.join(__dirname, '../../supabase/migrations/0093_picture_scenes.sql'), 'utf8');
    expect(m93).toMatch(/'scene',\s*'claude-sonnet-5-5'/);
    expect(m93).toMatch(/'surprise',\s*'claude-opus-5-5'/);
    expect([...new Set([...tasks, ...later])].sort()).toEqual([...AI_TASK_IDS].sort());
  });
});
