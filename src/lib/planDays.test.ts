import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { planDays } from './planDays';

describe('planDays', () => {
  const zone = process.env.TZ;
  beforeEach(() => { process.env.TZ = 'Europe/Berlin'; });
  afterEach(() => { if (zone === undefined) delete process.env.TZ; else process.env.TZ = zone; });

  // The label came from the device's clock and the stored day from UTC: until
  // two in the morning a dish planned for today was saved as yesterday's.
  it('stores the day it shows, also just after midnight', () => {
    const now = new Date(2026, 6, 15, 0, 30);
    const days = planDays(3, 0, now);
    expect(days.map((d) => d.value)).toEqual(['2026-07-15', '2026-07-16', '2026-07-17']);
    expect(days.map((d) => d.date.getDate())).toEqual([15, 16, 17]);
  });

  it('starts a number of days later, and crosses the change of the clocks', () => {
    expect(planDays(2, 7, new Date(2026, 9, 18, 23, 30)).map((d) => d.value)).toEqual(['2026-10-25', '2026-10-26']);
  });
});
