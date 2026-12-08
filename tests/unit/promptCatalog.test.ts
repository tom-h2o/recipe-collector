import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { promptCatalog } from '../../api/_lib/promptCatalog';
import { AI_TASK_IDS, type Settings } from '../../api/_lib/supabase';
import { PROMPT_LABELS } from '../../src/lib/promptLabels';

/**
 * Admin → Prompts shows what promptCatalog() makes, which calls the same
 * functions the endpoints call. These hold the list complete: every task has a
 * prompt in it, every prompt has a label, and no endpoint writes a prompt of
 * its own inline, where the list would not see it.
 */
const SETTINGS = { gemini_model: 'claude-sonnet-5-5', task_models: {}, temperature_unit: 'C' } as unknown as Settings;
const catalog = promptCatalog(SETTINGS);

describe('the prompt list', () => {
  it('has a label for every prompt, and no label without a prompt', () => {
    expect(catalog.map((p) => p.id).sort()).toEqual(Object.keys(PROMPT_LABELS).sort());
  });

  it('shows a prompt for every AI task', () => {
    const shown = new Set(catalog.flatMap((p) => p.runs.map((r) => r.task)));
    for (const task of AI_TASK_IDS) expect(shown, task).toContain(task);
  });

  it('fills every slot: nothing undefined, no object printed, no template left open', () => {
    for (const { id, text } of catalog) {
      expect(text.length, id).toBeGreaterThan(40);
      expect(text, id).not.toMatch(/undefined|\[object Object\]|\$\{/);
    }
  });

  it('marks what the endpoint fills in with «…»', () => {
    for (const id of ['page', 'text', 'tag', 'nutrition', 'translate', 'ask', 'scale', 'shopping', 'suggest', 'repair']) {
      expect(catalog.find((p) => p.id === id)?.text, id).toMatch(/«[^»]+»/);
    }
  });

  it('no endpoint writes a prompt inline, where the list would not show it', () => {
    // The files whose prompt functions the catalog calls.
    const allowed = new Set(['prompts.ts', 'photoExtraction.ts', 'pageExtraction.ts', 'enrich.ts', 'askRecipe.ts', 'systemCheck.ts', 'promptCatalog.ts']);
    const files = [
      ...fs.readdirSync('api').filter((f) => f.endsWith('.ts')).map((f) => path.join('api', f)),
      ...fs.readdirSync('api/_lib').filter((f) => f.endsWith('.ts')).map((f) => path.join('api/_lib', f)),
    ].filter((f) => !f.endsWith('.test.ts') && !allowed.has(path.basename(f)));
    for (const file of files) {
      const src = fs.readFileSync(file, 'utf8');
      expect(src, file).not.toMatch(/`You are |Return ONLY (a|the)? ?JSON|Repair the following invalid JSON/);
      // A template wrapped into a prompt where it is used, as translate, shopping and suggest once did.
      expect(src, file).not.toMatch(/\$\{[A-Z_]+_TEMPLATE\}/);
    }
  });
});
