import { afterEach, describe, expect, it } from 'vitest';
import { localDay } from './cookedAgo';

describe('localDay', () => {
  const tz = process.env.TZ;
  afterEach(() => { process.env.TZ = tz; });

  it('is the date on the person\'s clock, not UTC\'s', () => {
    process.env.TZ = 'Europe/Berlin';
    // 00:30 in Berlin is still the 18th in UTC.
    expect(localDay(0, new Date('2026-12-18T23:30:00Z'))).toBe('2026-12-19');
  });

  it('counts days back across months', () => {
    expect(localDay(-60, new Date(2026, 11, 19, 12, 0))).toBe('2026-10-20');
    expect(localDay(-1, new Date(2026, 0, 1, 12, 0))).toBe('2025-12-31');
  });
});
