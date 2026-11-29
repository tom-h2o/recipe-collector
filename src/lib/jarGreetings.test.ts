import { describe, it, expect, beforeEach } from 'vitest';
import { greetingFor, easterSunday, fourthAdvent, dayKey, hasSeenGreeting, markGreetingSeen } from './jarGreetings';

const on = (y: number, m: number, d: number) => greetingFor(new Date(y, m - 1, d, 12));

describe('greetings by day', () => {
  it('knows Easter Sunday of several years', () => {
    expect(dayKey(easterSunday(2026))).toBe('2026-04-05');
    expect(dayKey(easterSunday(2027))).toBe('2027-03-28');
    expect(dayKey(easterSunday(2028))).toBe('2028-04-16');
    expect(dayKey(easterSunday(2038))).toBe('2038-04-25');
  });

  it('greets on Easter Sunday and Monday, and at Pentecost', () => {
    expect(on(2027, 3, 28)).toBe('Happy Easter!');
    expect(on(2027, 3, 29)).toBe('Happy Easter!');
    expect(on(2027, 3, 30)).toBeNull();
    expect(on(2027, 5, 16)).toBe('Happy Pentecost!');
    expect(on(2027, 5, 17)).toBe('Happy Pentecost!');
  });

  it('counts the Sundays of Advent back from Christmas Eve', () => {
    expect(dayKey(fourthAdvent(2026))).toBe('2026-12-20');
    expect(on(2026, 11, 29)).toBe('Have a lovely first Sunday of Advent!');
    expect(on(2026, 12, 6)).toBe('Happy St Nicholas Day!'); // also the second Sunday; the named day wins
    expect(on(2026, 12, 13)).toBe('Have a lovely third Sunday of Advent!');
    expect(on(2026, 12, 20)).toBe('Have a lovely fourth Sunday of Advent!');
    expect(on(2027, 12, 5)).toBe('Have a lovely second Sunday of Advent!');
  });

  it('lets Christmas win when the fourth Sunday is Christmas Eve', () => {
    expect(dayKey(fourthAdvent(2028))).toBe('2028-12-24');
    expect(on(2028, 12, 24)).toBe('Merry Christmas!');
    expect(on(2028, 12, 3)).toBe('Have a lovely first Sunday of Advent!');
  });

  it('greets at Christmas and around the new year, and not on an ordinary day', () => {
    expect(on(2026, 12, 25)).toBe('Merry Christmas!');
    expect(on(2026, 12, 26)).toBe('Merry Christmas!');
    expect(on(2026, 12, 27)).toBeNull();
    expect(on(2026, 12, 31)).toBe('Happy New Year’s Eve!');
    expect(on(2027, 1, 1)).toBe('Happy New Year!');
    expect(on(2027, 7, 14)).toBeNull();
  });
});

describe('seen once a day', () => {
  beforeEach(() => window.localStorage.clear());

  it('is unseen until marked, and unseen again the next day', () => {
    const today = new Date(2026, 11, 25, 9);
    expect(hasSeenGreeting('u1', today)).toBe(false);
    markGreetingSeen('u1', today);
    expect(hasSeenGreeting('u1', today)).toBe(true);
    expect(hasSeenGreeting('u2', today)).toBe(false);
    expect(hasSeenGreeting('u1', new Date(2026, 11, 26, 9))).toBe(false);
  });
});
