import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { jumpToSection } from '@/lib/jumpToSection';
import { chipClass } from '@/lib/tags';
import { useT } from '@/i18n';

/** What a person scrolls with: a wheel, a finger, the scrollbar or the keyboard. */
const BY_HAND = ['wheel', 'touchmove', 'pointerdown', 'keydown'];

/** A part of the editor, under a heading the jump bar leads to. */
export function EditorSection({ id, title, hint, children }: { id: string; title: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <section data-section={id} className="space-y-3 pt-5">
      <div>
        <h3 tabIndex={-1} className="font-serif text-xl font-normal text-sk-on-surface outline-none dark:text-foreground">{title}</h3>
        {hint}
      </div>
      {children}
    </section>
  );
}

/**
 * The editor's sections as chips that stay at the top while the form scrolls:
 * a tap goes there, and the chip of the section in view is marked. It leaves
 * room at its end for the dialog's ✕, which floats over the same row.
 */
export function EditorJumpBar({ sections, scrollRef }: { sections: { id: string; label: string }[]; scrollRef: RefObject<HTMLElement | null> }) {
  const t = useT();
  const [active, setActive] = useState<string | undefined>(sections[0]?.id);
  // The section last tapped stays marked until the person scrolls: a short
  // last section never reaches the bar, so its position alone cannot tell.
  const tapped = useRef<string | null>(null);

  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    function mark() {
      if (tapped.current) return;
      const bar = scroller!.querySelector<HTMLElement>('[data-jump-bar]')?.getBoundingClientRect().bottom ?? 0;
      const all = Array.from(scroller!.querySelectorAll<HTMLElement>('[data-section]'));
      const passed = all.filter((el) => el.getBoundingClientRect().top <= bar + 24);
      setActive((passed.at(-1) ?? all[0])?.dataset.section);
    }
    const byHand = () => { tapped.current = null; };
    scroller.addEventListener('scroll', mark, { passive: true });
    // A press on a chip comes through here too; its click marks it afterwards.
    for (const kind of BY_HAND) scroller.addEventListener(kind, byHand, { passive: true });
    return () => {
      scroller.removeEventListener('scroll', mark);
      for (const kind of BY_HAND) scroller.removeEventListener(kind, byHand);
    };
  }, [scrollRef]);

  return (
    <nav
      data-jump-bar
      aria-label={t('Sections')}
      className="scrollbar-none sticky top-0 z-10 -mx-4 flex gap-1.5 overflow-x-auto border-b border-sk-outline-variant/40 bg-white pl-4 pr-16 sm:-mx-6 sm:pl-6 dark:border-zinc-800 dark:bg-zinc-900"
    >
      {sections.map(({ id, label }) => (
        <button
          key={id}
          type="button"
          aria-current={active === id ? 'true' : undefined}
          onClick={() => { tapped.current = id; setActive(id); jumpToSection(scrollRef.current, id); }}
          className="flex h-14 shrink-0 items-center"
        >
          <span className={chipClass(active === id)}>{label}</span>
        </button>
      ))}
    </nav>
  );
}
