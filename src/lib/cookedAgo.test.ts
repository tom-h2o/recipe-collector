import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setLanguagePreference } from '@/i18n';
import { cookedAgo, cookedAgoShort, cookedCount, localDay } from './cookedAgo';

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

describe('how long ago, in the recipe', () => {
  const today = '2026-12-19';
  const back = (n: number) => localDay(-n, new Date(2026, 11, 19, 12));
  beforeEach(() => setLanguagePreference('en'));

  it.each([
    [0, 'Cooked today'],
    [1, 'Last cooked yesterday'],
    [2, 'Last cooked 2 days ago'],
    [13, 'Last cooked 13 days ago'],
    [14, 'Last cooked 2 weeks ago'],
    [55, 'Last cooked 7 weeks ago'],
    [56, 'Last cooked 8 weeks ago'],
    [59, 'Last cooked 8 weeks ago'],
    [60, 'Last cooked 2 months ago'],
    [364, 'Last cooked 11 months ago'],
    [365, 'Last cooked over a year ago'],
  ])('%i days back: %s', (n, text) => {
    expect(cookedAgo(back(n), today)).toBe(text);
  });

  it('in German', () => {
    setLanguagePreference('de');
    expect(cookedAgo(back(0), today)).toBe('Heute gekocht');
    expect(cookedAgo(back(1), today)).toBe('Zuletzt gestern gekocht');
    expect(cookedAgo(back(3), today)).toBe('Zuletzt vor 3 Tagen gekocht');
    expect(cookedAgo(back(21), today)).toBe('Zuletzt vor 3 Wochen gekocht');
    expect(cookedAgo(back(90), today)).toBe('Zuletzt vor 3 Monaten gekocht');
    expect(cookedAgo(back(400), today)).toBe('Zuletzt vor über einem Jahr gekocht');
  });

  it('a day after today (another time zone) is today', () => {
    expect(cookedAgo('2026-12-20', today)).toBe('Cooked today');
  });
});

describe('how long ago, on the card', () => {
  const today = '2026-12-19';
  const back = (n: number) => localDay(-n, new Date(2026, 11, 19, 12));
  beforeEach(() => setLanguagePreference('en'));

  it.each([
    [0, 'cooked today'],
    [1, 'cooked yesterday'],
    [5, 'cooked 5 d ago'],
    [21, 'cooked 3 wk. ago'],
    [90, 'cooked 3 mo. ago'],
    [365, 'cooked 1 yr.+ ago'],
  ])('%i days back: %s', (n, text) => {
    expect(cookedAgoShort(back(n), today)).toBe(text);
  });

  it('in German', () => {
    setLanguagePreference('de');
    expect(cookedAgoShort(back(0), today)).toBe('heute gekocht');
    expect(cookedAgoShort(back(1), today)).toBe('gestern gekocht');
    expect(cookedAgoShort(back(5), today)).toBe('vor 5 T. gekocht');
    expect(cookedAgoShort(back(21), today)).toBe('vor 3 Wo. gekocht');
    expect(cookedAgoShort(back(90), today)).toBe('vor 3 Mon. gekocht');
    expect(cookedAgoShort(back(365), today)).toBe('vor über 1 J. gekocht');
  });
});

describe('how often', () => {
  it('is a number with a times sign', () => {
    expect(cookedCount(5)).toBe('5×');
  });
});
