import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isChristmasOn, isChristmasSeason, setChristmasOn, subscribeChristmas } from './christmas';

describe('the Christmas season', () => {
  it('runs from the first Sunday of Advent to 6 January, by local days', () => {
    // 2026: first Advent is 29 November. 2027: 28 November. 2028: 3 December.
    expect(isChristmasSeason(new Date(2026, 10, 28, 23, 59))).toBe(false);
    expect(isChristmasSeason(new Date(2026, 10, 29, 0, 1))).toBe(true);
    expect(isChristmasSeason(new Date(2028, 11, 2, 12))).toBe(false);
    expect(isChristmasSeason(new Date(2028, 11, 3, 0, 0))).toBe(true);
    expect(isChristmasSeason(new Date(2026, 11, 24, 18))).toBe(true);
    expect(isChristmasSeason(new Date(2027, 0, 6, 23, 59))).toBe(true);
    expect(isChristmasSeason(new Date(2027, 0, 7, 0, 0))).toBe(false);
    expect(isChristmasSeason(new Date(2027, 6, 14))).toBe(false);
  });
});

describe('the switch', () => {
  beforeEach(() => { localStorage.clear(); vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 11, 24, 12)); });
  afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); localStorage.clear(); });

  it('is on until switched off, and says so to whoever listens', () => {
    const heard = vi.fn();
    const stop = subscribeChristmas(heard);
    expect(isChristmasOn()).toBe(true);
    setChristmasOn(false);
    expect(isChristmasOn()).toBe(false);
    expect(document.documentElement.hasAttribute('data-christmas')).toBe(false);
    setChristmasOn(true);
    expect(isChristmasOn()).toBe(true);
    expect(document.documentElement.hasAttribute('data-christmas')).toBe(true);
    expect(heard).toHaveBeenCalledTimes(2);
    stop();
  });

  it('is never on outside the season', () => {
    vi.setSystemTime(new Date(2027, 2, 1));
    setChristmasOn(true);
    expect(isChristmasOn()).toBe(false);
    expect(document.documentElement.hasAttribute('data-christmas')).toBe(false);
  });

  it('still switches while storage is unavailable', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('no'); });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('no'); });
    setChristmasOn(false);
    expect(isChristmasOn()).toBe(false);
    setChristmasOn(true);
    expect(isChristmasOn()).toBe(true);
  });
});
