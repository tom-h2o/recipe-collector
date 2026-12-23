/** Brings a section's heading to just below the jump bar. */
export function jumpToSection(scroller: HTMLElement | null, id: string) {
  const section = scroller?.querySelector<HTMLElement>(`[data-section="${id}"]`);
  if (!scroller || !section) return;
  const bar = scroller.querySelector<HTMLElement>('[data-jump-bar]')?.offsetHeight ?? 0;
  const top = section.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop - bar;
  const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  scroller.scrollTo({ top, behavior: still ? 'auto' : 'smooth' });
  // For a screen reader and the keyboard, which go on from here. Not a field:
  // that would bring up a phone's keyboard before anything was chosen.
  section.querySelector<HTMLElement>('h3')?.focus({ preventScroll: true });
}
