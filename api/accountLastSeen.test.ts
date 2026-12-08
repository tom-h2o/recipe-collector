import { describe, it, expect } from 'vitest';
import { lastSeen } from './account';

/**
 * Admin → Users, "Last seen". It showed Supabase's last_sign_in_at, which is
 * set only when someone signs in: in production on 2026-12-07 one person had
 * opened the app on 6 December and showed 30 November, another opened it
 * every day and showed 2 December. The day the app was last opened counts too,
 * and so does what someone did without opening it (an iPhone import).
 */
describe('lastSeen', () => {
  it('is the day the app was last opened when that is after the sign-in', () => {
    expect(lastSeen('2026-11-30T08:15:00Z', '2026-12-06')).toBe('2026-12-06T12:00:00Z');
  });

  it('keeps the sign-in, with its time, when it is that day or later', () => {
    expect(lastSeen('2026-12-06T21:40:00Z', '2026-12-06')).toBe('2026-12-06T21:40:00Z');
  });

  it('falls back to the sign-in for someone with no recorded opens (before migration 0075)', () => {
    expect(lastSeen('2026-05-30T10:00:00Z', null)).toBe('2026-05-30T10:00:00Z');
  });

  it('is an open alone for someone who never signed in by password or link since', () => {
    expect(lastSeen(null, '2026-12-02')).toBe('2026-12-02T12:00:00Z');
  });

  it('counts what someone did without opening the app, such as an iPhone import', () => {
    // Production, 2026-12-08: opened on the 6th, sent a recipe from the iPhone on the 7th.
    expect(lastSeen('2026-11-30T19:44:05Z', '2026-12-06', '2026-12-07T21:55:16Z')).toBe('2026-12-07T21:55:16Z');
  });

  it('keeps a later open day over earlier activity, and activity with its time on the open day', () => {
    expect(lastSeen('2026-11-30T19:44:05Z', '2026-12-08', '2026-12-07T21:55:16Z')).toBe('2026-12-08T12:00:00Z');
    expect(lastSeen(null, '2026-12-07', '2026-12-07T21:55:16Z')).toBe('2026-12-07T21:55:16Z');
  });

  it('is activity alone when there is nothing else', () => {
    expect(lastSeen(null, null, '2026-04-04T10:00:00Z')).toBe('2026-04-04T10:00:00Z');
  });

  it('is nothing when there is nothing', () => {
    expect(lastSeen(null, null)).toBeNull();
  });
});
