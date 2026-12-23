import { describe, it, expect } from 'vitest';
import { MODEL_OPTIONS, MODELS, DEFAULT_MODEL, RECOMMENDED_TASK_MODELS } from './constants';

describe('AI model list', () => {
  it('offers the default model, so the dropdown always has a valid selection', () => {
    // If DEFAULT_MODEL is not in MODELS the Select renders with nothing chosen
    // and the user cannot tell which model is actually in use.
    expect(MODELS).toContain(DEFAULT_MODEL);
  });

  it('stays short enough to be a real choice', () => {
    // A dozen ids named gemini-3.x-flash-something is not a decision anyone can
    // make. Three tiers — cheap, balanced, accurate — per provider cover the
    // useful range: Claude as the main provider, Gemini as its backup.
    expect(MODEL_OPTIONS.length).toBeGreaterThanOrEqual(3);
    expect(MODEL_OPTIONS.length).toBeLessThanOrEqual(6);
  });

  it('lists every model exactly once', () => {
    expect(MODELS).toHaveLength(new Set(MODELS).size);
  });

  it('uses plausible model IDs', () => {
    // Exact Claude ids only: a guessed one fails every call (and then falls
    // back to Gemini, which would hide the mistake).
    const claude = new Set(['claude-haiku-5-5', 'claude-sonnet-5-6', 'claude-opus-5-6']);
    for (const model of MODELS) {
      expect(claude.has(model) || /^gemini-/.test(model), `"${model}" is neither a known Claude id nor a gemini-* id`).toBe(true);
    }
  });

  it('names the provider in every tier, so the read-only list in Settings says who runs a task', () => {
    for (const m of MODEL_OPTIONS) expect(m.name).toMatch(/^(Claude|Gemini) /);
  });

  it('uses no alias that does not point at a tier we want', () => {
    // Aliases move within a tier: gemini-flash-latest went 3.7 -> 3.8 with no
    // code change, which is what PR #23 was for. They do NOT carry across a
    // generation. Google shipped Gemini 4 as hydrogen/argon/carbon/neon — fixed
    // names, no -latest alias among them — and left the Flash aliases on 3.x.
    //
    // This test used to require that at least one alias survive. That stopped
    // being possible: no alias points at any of the three tiers now offered, so
    // all three are pinned. What remains worth asserting is that an alias, if
    // one is reintroduced, is a deliberate choice rather than a leftover.
    const aliases = MODELS.filter((m) => m.endsWith('-latest'));
    expect(aliases, 'an alias here must be verified against generateContent first').toEqual([]);
  });

  it('does not offer gemini-flash-lite-latest, which the API does not serve', () => {
    // Absent from Google's model list entirely, so every call on the Lite tier
    // failed. Migration 0065 moves stored settings off it.
    expect(MODELS).not.toContain('gemini-flash-lite-latest');
  });

  it('excludes non-text variants that cannot serve recipe extraction', () => {
    const wrongModality = MODELS.filter((m) => /image|tts|live|transcribe|audio|omni/.test(m));
    expect(wrongModality).toEqual([]);
  });

  it('excludes models Google has retired', () => {
    // gemini-2.5-flash-lite is still advertised by ListModels but generateContent
    // returns 404 "no longer available to new users" — see migration 0044.
    expect(MODELS).not.toContain('gemini-2.5-flash-lite');
  });

  it('tells the user when to pick each one', () => {
    for (const m of MODEL_OPTIONS) {
      expect(m.name, `${m.id} has no display name`).toBeTruthy();
      expect(m.description.length, `${m.id} has no useful description`).toBeGreaterThan(40);
      expect(m.price, `${m.id} has no price`).toMatch(/\$/);
    }
  });

  it('warns that the Frontier tier needs billing', () => {
    // gemini-4-carbon has no free allowance whatsoever: a free-tier key gets
    // "limit: 0 ... Free Tier" every time. Offering it without saying so is
    // offering an option that always fails.
    const frontier = MODEL_OPTIONS.filter((o) => o.id === 'gemini-4-carbon');
    expect(frontier, 'the Frontier tier is gone; update this test').toHaveLength(1);
    for (const m of frontier) {
      expect(
        `${m.badge ?? ''} ${m.description}`.toLowerCase(),
        `${m.id} needs a paid plan but nothing says so`,
      ).toMatch(/paid plan|billing/);
    }
  });
});

describe('recommended models per task', () => {
  it('is the assignment the admin chose on 2026-12-22, so "Use recommended" keeps it', () => {
    // The admin moved every task but scaling up a tier and asked for that to be
    // the recommendation shown in Settings. Row 1 holds the same assignment.
    expect(RECOMMENDED_TASK_MODELS).toEqual({
      extract: 'claude-opus-5-6',
      photo: 'claude-opus-5-6',
      translate: 'claude-opus-5-6',
      suggest: 'claude-sonnet-5-6',
      tag: 'claude-sonnet-5-6',
      nutrition: 'claude-sonnet-5-6',
      scale: 'claude-haiku-5-5',
      ask: 'claude-sonnet-5-6',
      shopping: 'claude-sonnet-5-6',
      scene: 'claude-sonnet-5-6',
      surprise: 'claude-opus-5-6',
    });
  });
});
