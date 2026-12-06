import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { RELEASES, LATEST_RELEASE_ID, unreadReleases, readSeenReleaseId, markReleasesSeen } from './changelog';

beforeEach(() => window.localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('release notes', () => {
  it('are ordered newest first', () => {
    const ids = RELEASES.map((r) => r.id);
    expect([...ids].sort().reverse()).toEqual(ids);
  });

  it('use sortable date ids, because "unread" is a string comparison', () => {
    for (const r of RELEASES) expect(r.id, `${r.id} is not YYYY-MM-DD`).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('carry the day they shipped, which is what is shown', () => {
    // The ids ran ahead of the calendar (several releases a day, each needing
    // a greater id), and the dialog showed them: "2 January 2027" on a release
    // from 6 December 2026. The date is its own field now.
    for (const r of RELEASES) {
      expect(r.date, `${r.id} has no YYYY-MM-DD date`).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(Number.isNaN(new Date(`${r.date}T00:00:00Z`).getTime()), `${r.date} is not a day`).toBe(false);
      // A release cannot ship after the id that orders it.
      expect(r.date <= r.id, `${r.id} is dated ${r.date}, after its own id`).toBe(true);
    }
  });

  it('are dated newest first too: a newer release never shipped before an older one', () => {
    const dates = RELEASES.map((r) => r.date);
    expect([...dates].sort().reverse()).toEqual(dates);
  });

  it('has no duplicate ids', () => {
    const ids = RELEASES.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('says something in every entry', () => {
    for (const r of RELEASES) {
      expect(r.title.length).toBeGreaterThan(0);
      expect(r.items.length).toBeGreaterThan(0);
      for (const item of r.items) expect(item.length).toBeGreaterThan(20);
    }
  });

  it('LATEST_RELEASE_ID is the newest entry', () => {
    expect(LATEST_RELEASE_ID).toBe(RELEASES[0].id);
  });
});

describe('unreadReleases', () => {
  it('returns nothing when the reader is up to date', () => {
    expect(unreadReleases(LATEST_RELEASE_ID)).toEqual([]);
  });

  it('returns only releases newer than what was seen', () => {
    const older = '2000-01-01';
    expect(unreadReleases(older).map((r) => r.id)).toEqual(RELEASES.map((r) => r.id));
  });

  it('shows nothing to a first-time visitor', () => {
    // Opening the app for the first time with a list of "new" features is a poor
    // introduction — none of it is new to someone who has never seen any of it.
    expect(unreadReleases(null)).toEqual([]);
  });
});

describe('persistence', () => {
  it('round-trips the acknowledgement', () => {
    expect(readSeenReleaseId()).toBeNull();
    markReleasesSeen();
    expect(readSeenReleaseId()).toBe(LATEST_RELEASE_ID);
  });

  it('treats unavailable storage as up to date, not as unread', () => {
    // Private browsing, or storage blocked. The alternative is showing the same
    // notes on every single page load with no way to dismiss them.
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('denied'); });
    expect(readSeenReleaseId()).toBe(LATEST_RELEASE_ID);
    expect(unreadReleases(readSeenReleaseId())).toEqual([]);
  });

  it('does not throw when the acknowledgement cannot be written', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('denied'); });
    expect(() => markReleasesSeen()).not.toThrow();
  });
});
