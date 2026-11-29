import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { SpeisekammerLogo } from '@/components/SpeisekammerLogo';
import { useT } from '@/i18n';
import { greetingFor, hasSeenGreeting, markGreetingSeen } from '@/lib/jarGreetings';
import { nextFact, SIGNATURE } from '@/lib/foodFacts';

/** Taps that open the jar, each within TAP_GAP_MS of the one before. */
export const TAPS_TO_OPEN = 5;
const TAP_GAP_MS = 700;
const OPEN_MS = 1200;
const TELL_AFTER_MS = 800;

/**
 * The header's logo, and an easter egg: tapped five times in a row the lid
 * pops off and the jar tells a food fact (on a few days of the year, the
 * first opening gives a greeting instead, see jarGreetings). One tap does nothing, so nobody opens it by
 * accident. It is a real button, so a keyboard and a screen reader can open
 * it too.
 */
export function JarButton({ className }: { className?: string }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const taps = useRef({ count: 0, last: 0 });
  const lastFact = useRef(-1);
  const closing = useRef<ReturnType<typeof setTimeout> | null>(null);
  const telling = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (closing.current) clearTimeout(closing.current);
    if (telling.current) clearTimeout(telling.current);
  }, []);

  function tap() {
    const now = Date.now();
    const state = taps.current;
    state.count = now - state.last <= TAP_GAP_MS ? state.count + 1 : 1;
    state.last = now;
    if (state.count < TAPS_TO_OPEN) return;
    state.count = 0;

    // On a day with a greeting, the first opening gives it; after that, facts.
    const today = new Date();
    const greeting = greetingFor(today);
    let title: string;
    let description: string | undefined;
    if (greeting && !hasSeenGreeting(today)) {
      markGreetingSeen(today);
      title = t(greeting);
    } else {
      const fact = nextFact(lastFact.current);
      lastFact.current = fact.index;
      title = fact.text === SIGNATURE ? 'Speisekammer' : t('Did you know?');
      description = t(fact.text);
    }

    // The lid first, then the words: on a phone the notice lies over the
    // header, and shown at once it hid the jar it came out of.
    setOpen(true);
    if (telling.current) clearTimeout(telling.current);
    telling.current = setTimeout(() => toast(title, { id: 'jar', description, duration: 9000 }), TELL_AFTER_MS);
    if (closing.current) clearTimeout(closing.current);
    closing.current = setTimeout(() => setOpen(false), OPEN_MS);
  }

  return (
    <button
      type="button"
      onClick={tap}
      aria-label={t('Speisekammer jar')}
      className="shrink-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sk-primary/50"
    >
      <SpeisekammerLogo className={className} open={open} />
    </button>
  );
}
