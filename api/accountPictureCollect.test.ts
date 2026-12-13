import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';

const h = vi.hoisted(() => ({ collect: vi.fn(), userId: vi.fn(async () => null as string | null) }));
vi.mock('./_lib/pictureBatch.js', () => ({ collectBatches: h.collect, queueStyles: vi.fn() }));
vi.mock('./_lib/supabase.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('./_lib/supabase.js')>(),
  getUserId: () => h.userId(),
  getServerSupabase: () => ({}),
}));
vi.mock('./_lib/sentry.js', () => ({ captureException: vi.fn() }));

import handler from './account';

async function call(authorization?: string) {
  const res = {
    statusCode: 0,
    body: undefined as Record<string, unknown> | undefined,
    setHeader: vi.fn(),
    status(code: number) { this.statusCode = code; return this; },
    json(payload: Record<string, unknown>) { this.body = payload; return this; },
    end() { return this; },
  };
  await handler({ method: 'GET', query: { tab: 'collect-pictures' }, headers: authorization ? { authorization } : {}, body: {} } as unknown as VercelRequest, res as unknown as VercelResponse);
  return res;
}

beforeEach(() => { h.collect.mockReset(); h.collect.mockResolvedValue({ done: 2, failed: 1, waiting: 3 }); });
afterEach(() => { vi.unstubAllEnvs(); });

describe('GET /api/account?tab=collect-pictures (the daily schedule)', () => {
  it('is never open: without CRON_SECRET set every call is 401, even one that sends an empty secret', async () => {
    vi.stubEnv('CRON_SECRET', '');
    expect((await call('Bearer ')).statusCode).toBe(401);
    expect((await call()).statusCode).toBe(401);
    expect(h.collect).not.toHaveBeenCalled();
  });

  it('answers 401 for no header, a wrong secret and a secret of another length', async () => {
    vi.stubEnv('CRON_SECRET', 'a-long-enough-secret');
    expect((await call()).statusCode).toBe(401);
    expect((await call('Bearer a-long-enough-secreX')).statusCode).toBe(401);
    expect((await call('Bearer short')).statusCode).toBe(401);
    expect((await call('a-long-enough-secret')).statusCode).toBe(401);
    expect(h.collect).not.toHaveBeenCalled();
  });

  it('collects everything and answers the counts with the right secret', async () => {
    vi.stubEnv('CRON_SECRET', 'a-long-enough-secret');
    const res = await call('Bearer a-long-enough-secret');
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ done: 2, failed: 1, waiting: 3 });
    expect(h.collect).toHaveBeenCalledWith(expect.anything(), {});
  });

  it('says only "Request failed." when collecting throws', async () => {
    vi.stubEnv('CRON_SECRET', 'a-long-enough-secret');
    h.collect.mockRejectedValue(new Error('relation picture_jobs does not exist'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await call('Bearer a-long-enough-secret');
    expect(res.statusCode).toBe(500);
    expect(res.body).toEqual({ error: 'Request failed.' });
  });
});
