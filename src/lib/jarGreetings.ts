/**
 * Greetings for a few days of the year, and whether today's was shown.
 *
 * The jar in the header is an easter egg (JarButton): tapped five times it
 * opens and tells a food fact. On the days below it greets first, and the app
 * says the greeting once by itself, per day, device and account, because a
 * greeting only behind five taps would be seen by nobody.
 *
 * Days are the device's local days. Easter by the Gregorian computus; Advent
 * counted back from the Sunday on or before 24 December.
 */
import { msg } from '@/i18n';

const KEY = 'sk-greeting-seen';

function sameDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

function addDays(d: Date, n: number) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}

/** Easter Sunday of a year (anonymous Gregorian algorithm). */
export function easterSunday(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(year, month - 1, day);
}

/** The fourth Sunday of Advent: the Sunday on or before 24 December. */
export function fourthAdvent(year: number): Date {
  const eve = new Date(year, 11, 24);
  return addDays(eve, -eve.getDay());
}

const ADVENT = [
  msg('Have a lovely first Sunday of Advent!'),
  msg('Have a lovely second Sunday of Advent!'),
  msg('Have a lovely third Sunday of Advent!'),
  msg('Have a lovely fourth Sunday of Advent!'),
];

/** Today's greeting (English, the i18n key), or null on an ordinary day. */
export function greetingFor(date: Date): string | null {
  const year = date.getFullYear();
  const month = date.getMonth() + 1;
  const day = date.getDate();

  if (month === 1 && day === 1) return msg('Happy New Year!');
  if (month === 12 && day >= 24 && day <= 26) return msg('Merry Christmas!');
  if (month === 12 && day === 31) return msg('Happy New Year’s Eve!');
  if (month === 12 && day === 6) return msg('Happy St Nicholas Day!');

  const easter = easterSunday(year);
  if (sameDay(date, easter) || sameDay(date, addDays(easter, 1))) return msg('Happy Easter!');
  if (sameDay(date, addDays(easter, 49)) || sameDay(date, addDays(easter, 50))) return msg('Happy Pentecost!');

  const fourth = fourthAdvent(year);
  for (let n = 0; n < 4; n++) {
    if (sameDay(date, addDays(fourth, (n - 3) * 7))) return ADVENT[n];
  }
  return null;
}

/** YYYY-MM-DD of the device's local day. The test backend writes the same. */
export function dayKey(date: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
}

/** Unavailable storage counts as seen, or the greeting would come on every load. */
export function hasSeenGreeting(userId: string, date: Date): boolean {
  try {
    return window.localStorage.getItem(`${KEY}:${userId}`) === dayKey(date);
  } catch {
    return true;
  }
}

export function markGreetingSeen(userId: string, date: Date): void {
  try {
    window.localStorage.setItem(`${KEY}:${userId}`, dayKey(date));
  } catch {
    /* nothing to remember it in */
  }
}
