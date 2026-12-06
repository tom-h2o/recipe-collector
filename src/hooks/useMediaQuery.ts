import { useSyncExternalStore } from 'react';

/**
 * Whether a media query matches, kept up to date as the window changes. For
 * layouts that differ in their markup, not only in their classes: rendering
 * both and hiding one with CSS would leave two copies of every control in the
 * page, which tests and assistive technology can each trip over.
 */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      if (typeof window === 'undefined' || !window.matchMedia) return () => {};
      const list = window.matchMedia(query);
      list.addEventListener('change', onChange);
      return () => list.removeEventListener('change', onChange);
    },
    () => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(query).matches : false),
    () => false,
  );
}
