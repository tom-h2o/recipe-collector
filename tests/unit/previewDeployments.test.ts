import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Every push to a working branch used to build a preview deployment, and
// Vercel keeps each one with all eleven functions: about nine in ten of the
// project's deployments were previews nobody opened (the checks run in GitHub
// Actions). Working branches are not deployed; master is.
const config = JSON.parse(readFileSync(join(process.cwd(), 'vercel.json'), 'utf8')) as {
  git?: { deploymentEnabled?: Record<string, boolean> | boolean };
};

describe('preview deployments', () => {
  it('are not built for claude/* working branches', () => {
    expect(config.git?.deploymentEnabled).toMatchObject({ 'claude/*': false });
  });

  it('still deploy master, which is production', () => {
    const enabled = config.git?.deploymentEnabled;
    expect(enabled).not.toBe(false);
    if (enabled && typeof enabled === 'object') expect(enabled.master).not.toBe(false);
  });
});
