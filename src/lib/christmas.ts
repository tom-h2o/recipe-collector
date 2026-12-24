/**
 * The Christmas mode: when it is, and whether this device has it on.
 *
 * From the first Sunday of Advent to 6 January, by the device's local day. On
 * by default, switched off in the account list ("Christmas mood"), per device.
 * `data-christmas` on <html> is what index.css goes by (the snow on the cards);
 * components ask `useChristmas()`.
 */
import { fourthAdvent } from '@/lib/jarGreetings';

const KEY = 'sk-christmas';

/** What was chosen since the page loaded, for a browser without storage. */
let chosen: boolean | null = null;
const listeners = new Set<() => void>();

export function isChristmasSeason(date: Date = new Date()): boolean {
  const year = date.getFullYear();
  if (date.getMonth() === 0) return date.getDate() <= 6;
  const fourth = fourthAdvent(year);
  return date >= new Date(year, fourth.getMonth(), fourth.getDate() - 21);
}

function wanted(): boolean {
  try {
    return window.localStorage.getItem(KEY) !== 'off';
  } catch {
    return chosen ?? true;
  }
}

/** In season and not switched off on this device. */
export function isChristmasOn(): boolean {
  return isChristmasSeason() && wanted();
}

function announce() {
  document.documentElement.toggleAttribute('data-christmas', isChristmasOn());
  listeners.forEach((listener) => listener());
}

export function setChristmasOn(on: boolean): void {
  chosen = on;
  try {
    if (on) window.localStorage.removeItem(KEY);
    else window.localStorage.setItem(KEY, 'off');
  } catch {
    /* kept in memory until the page is closed */
  }
  announce();
}

export function subscribeChristmas(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** Called once from main.tsx. A Home Screen app is resumed, not reloaded, so the day is looked at again then. */
export function initChristmas(): void {
  announce();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) announce(); });
}
