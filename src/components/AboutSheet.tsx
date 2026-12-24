import { useEffect, useRef, useState } from 'react';
import { ExternalLink, Info, ShieldCheck } from 'lucide-react';
import { Sheet } from '@/components/Sheet';
import { AboutPage } from '@/components/AboutPage';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { JarSnow, SpeisekammerLogo, type JarState } from '@/components/SpeisekammerLogo';
import { useChristmas } from '@/hooks/useChristmas';
import { APP_NAME, APP_TAGLINE, AUTHOR_NAME, AUTHOR_URL, PITCH } from '@/lib/appInfo';
import { greetingFor, hasSeenGreeting, markGreetingSeen } from '@/lib/jarGreetings';
import { nextFact, SIGNATURE } from '@/lib/foodFacts';
import { buildId } from '@/lib/feedback';
import { useT } from '@/i18n';

/** Taps on the jar that open it, each within TAP_GAP_MS of the one before. */
export const TAPS_TO_OPEN = 5;
/** Flakes in the jar at Christmas before it is touched; each tap in a row adds as many. */
const FIRST_FLAKES = 8;
const TAP_GAP_MS = 700;
/** The sequence: the jar shakes, the lid flies off and a note rises, then the note unfolds. */
const SHAKE_MS = 450;
const UNFOLD_AFTER_MS = 700;
const CLOSE_MS = 450;

/** The year the first recipe went into the jar. */
export const ESTABLISHED = 2026;

/** A short buzz where the device can (not on an iPhone: Safari has no vibration). */
function buzz(pattern: number | number[]) {
  try { navigator.vibrate?.(pattern); } catch { /* not allowed here */ }
}

interface Note {
  /** The small heading: "Did you know?", or the day's greeting. */
  title: string;
  text?: string;
}

interface Props {
  open: boolean;
  onClose: () => void;
}

/**
 * About Speisekammer, from the account list: the jar large, the name, since
 * when, who made it, which build is running, and the way to the longer page
 * (/about) and the data note. What's new is not repeated here: it has its own
 * entry in the account list.
 *
 * And the easter egg, which used to live on the header's logo and spoke
 * through a toast in the corner, which read as a system message: tapped five
 * times in a row the jar here shakes, the lid flies off, a folded note rises
 * out of it and unfolds into a card with a food fact (on a few days of the
 * year, the day's greeting the first time), right under the jar and over
 * the text below it. One note per opening: while the lid is off, taps on the
 * jar do nothing (counting the taps, one easily lands one or two too many,
 * which used to flick through two or three notes); "Put the lid back" closes
 * it, and opening it again gives the next note. One tap does nothing, so
 * nobody opens it by accident.
 *
 * Its two links open /about inside the app, over the sheet, rather than
 * leaving for that page: back from there used to land on the recipes, and
 * the data link showed the top of the page (the anchor was looked for before
 * the page had drawn). The jar is
 * a real button, so a keyboard and a screen reader can open it too, and the
 * note is announced. Under Reduce motion nothing flies; the note still
 * appears.
 */
export function AboutSheet({ open, onClose }: Props) {
  const t = useT();
  // The content is unmounted while the sheet is closed, so it always opens
  // with the lid on.
  return (
    <Sheet open={open} onClose={onClose} title={t('About Speisekammer')} hideTitle>
      <AboutContent />
    </Sheet>
  );
}

function AboutContent() {
  const t = useT();
  const [state, setState] = useState<JarState>('shut');
  const [note, setNote] = useState<Note | null>(null);
  // Bumped for every note, so the card unfolds again for the next one.
  const [noteKey, setNoteKey] = useState(0);
  // Taps so far towards opening: each one shakes the jar a little harder and
  // lifts the lid a little further, so the jar hints that it can be opened.
  const [hint, setHint] = useState(0);
  const taps = useRef({ count: 0, last: 0 });
  // At Christmas the jar is a snow globe: each tap whirls up more flakes.
  const { on: christmas } = useChristmas();
  const [snow, setSnow] = useState({ whirl: 0, flakes: FIRST_FLAKES });
  const lastFact = useRef(-1);
  // /about over the sheet: which part of it, or closed.
  const [page, setPage] = useState<'top' | 'your-data' | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const settle = useRef<ReturnType<typeof setTimeout> | null>(null);
  const later = (ms: number, fn: () => void) => { timers.current.push(setTimeout(fn, ms)); };
  const clearTimers = () => { timers.current.forEach(clearTimeout); timers.current = []; };
  useEffect(() => () => { clearTimers(); if (settle.current) clearTimeout(settle.current); }, []);


  function nextNote(): Note {
    const today = new Date();
    const greeting = greetingFor(today);
    if (greeting && !hasSeenGreeting(today)) {
      markGreetingSeen(today);
      return { title: t(greeting) };
    }
    const fact = nextFact(lastFact.current);
    lastFact.current = fact.index;
    return fact.text === SIGNATURE ? { title: APP_NAME, text: t(fact.text) } : { title: t('Did you know?'), text: t(fact.text) };
  }

  function showNote() {
    setNote(nextNote());
    setNoteKey((k) => k + 1);
  }

  function tap() {
    // One note per opening: the next one only after the lid is back on.
    if (state !== 'shut') return;

    const now = Date.now();
    const count = now - taps.current.last <= TAP_GAP_MS ? taps.current.count + 1 : 1;
    taps.current = { count, last: now };
    if (settle.current) clearTimeout(settle.current);
    setSnow((s) => ({ whirl: s.whirl + 1, flakes: FIRST_FLAKES * count }));
    if (count < TAPS_TO_OPEN) {
      setHint(count);
      buzz(8 + count * 4);
      // A pause lets the lid settle again, as the count starts over.
      settle.current = setTimeout(() => setHint(0), TAP_GAP_MS);
      return;
    }
    taps.current = { count: 0, last: 0 };
    setHint(0);

    clearTimers();
    buzz([30, 40, 30, 40, 60]);
    setState('shaking');
    later(SHAKE_MS, () => setState('open'));
    later(SHAKE_MS + UNFOLD_AFTER_MS, showNote);
  }

  function putLidBack() {
    clearTimers();
    setNote(null);
    setState('closing');
    later(CLOSE_MS, () => setState('shut'));
  }

  const build = buildId();

  return (
      <div className="flex flex-col items-center text-center pt-2 pb-4">
        {/* The jar, and under it, over the text, the note taken out of it. */}
        <div className="relative w-full flex justify-center">
        {/* The stage: the jar, and behind it the note that rises out of it.
            Lower at Christmas: the sheet's scrolling body would cut the hat off. */}
        <div className={`egg-stage relative w-36 h-36 ${christmas ? 'mt-10' : 'mt-2'}`} data-state={state} data-hint={hint || undefined}>
          <span aria-hidden="true" className="absolute inset-3 rounded-full bg-sk-primary-fixed/35 dark:bg-primary/10" />
          <span aria-hidden="true" className="egg-rising-note" />
          <button
            type="button"
            onClick={tap}
            aria-label={t('Speisekammer jar')}
            className="relative z-10 w-full h-full rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sk-primary/50"
          >
            {/* Keyed by the tap, so each tap starts the wobble again. */}
            <SpeisekammerLogo key={hint ? `hint-${hint}` : 'jar'} size={144} state={state} hint={hint} className="w-full h-full text-sk-primary dark:text-primary" />
            {christmas && <JarSnow key={snow.whirl} flakes={snow.flakes} />}
          </button>
        </div>
        <div aria-live="polite" className="absolute inset-x-0 top-full z-20 -mt-4 flex justify-center pointer-events-none">
          {note && (
            <figure key={noteKey} className="egg-note pointer-events-auto w-full max-w-sm text-left" data-testid="jar-note">
              <figcaption className="font-sans text-[11px] font-semibold uppercase tracking-[0.18em] text-sk-secondary">
                {note.title}
              </figcaption>
              {note.text && (
                <blockquote className="mt-2 font-serif italic text-lg leading-snug text-sk-on-surface dark:text-foreground">
                  {note.text}
                </blockquote>
              )}
              <div className="mt-4 flex items-center justify-end gap-3">
                <button type="button" onClick={putLidBack} className="text-sm font-sans font-semibold text-sk-primary dark:text-primary underline-offset-4 hover:underline">
                  {t('Put the lid back')}
                </button>
              </div>
            </figure>
          )}
        </div>
        </div>

        <h2 className="wordmark mt-3 text-4xl text-sk-primary dark:text-primary">{APP_NAME}</h2>
        <p className="mt-1 font-serif italic text-base text-sk-on-surface-variant dark:text-muted-foreground">{t(APP_TAGLINE)}</p>
        <p className="mt-3 inline-flex items-center rounded-full border border-sk-primary/30 dark:border-primary/30 px-3 py-1 text-[11px] font-sans font-semibold uppercase tracking-[0.2em] text-sk-primary dark:text-primary">
          {t('Est. {year}', { year: ESTABLISHED })}
        </p>
        <p className="mt-4 max-w-sm font-sans text-sm leading-relaxed text-sk-on-surface-variant dark:text-muted-foreground">{t(PITCH.motto)}</p>

        <dl className="mt-6 w-full max-w-sm divide-y divide-sk-outline-variant/40 dark:divide-border text-sm font-sans text-left">
          <div className="flex items-center justify-between gap-4 py-2.5">
            <dt className="text-sk-on-surface-variant dark:text-muted-foreground">{t('Made by')}</dt>
            <dd>
              <a href={AUTHOR_URL} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 font-semibold text-sk-on-surface dark:text-foreground hover:text-sk-primary dark:hover:text-primary">
                {AUTHOR_NAME} <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              </a>
            </dd>
          </div>
          <div className="flex items-center justify-between gap-4 py-2.5">
            <dt className="text-sk-on-surface-variant dark:text-muted-foreground">{t('App version')}</dt>
            <dd className="font-mono text-xs text-sk-on-surface dark:text-foreground">{build}</dd>
          </div>
        </dl>

        <nav aria-label={t('More about Speisekammer')} className="mt-4 w-full max-w-sm grid gap-1">
          <a href="/about" onClick={(e) => { e.preventDefault(); setPage('top'); }} className="flex items-center gap-3 px-3 min-h-11 rounded-xl text-sm font-sans text-sk-on-surface dark:text-foreground hover:bg-sk-surface-low dark:hover:bg-muted">
            <Info className="w-4 h-4 shrink-0 text-sk-outline dark:text-muted-foreground" aria-hidden="true" />
            {t('What Speisekammer can do')}
          </a>
          <a href="/about#your-data" onClick={(e) => { e.preventDefault(); setPage('your-data'); }} className="flex items-center gap-3 px-3 min-h-11 rounded-xl text-sm font-sans text-sk-on-surface dark:text-foreground hover:bg-sk-surface-low dark:hover:bg-muted">
            <ShieldCheck className="w-4 h-4 shrink-0 text-sk-outline dark:text-muted-foreground" aria-hidden="true" />
            {t('Your data')}
          </a>
        </nav>

        {/* /about over the sheet, nested in it so Back and Escape close only
            this and the sheet is still there, the jar as it was. */}
        <Dialog open={page !== null} onOpenChange={(next) => { if (!next) setPage(null); }}>
          <DialogContent
            showCloseButton={false}
            className="inset-0 translate-x-0 translate-y-0 max-w-none sm:max-w-none w-screen h-dvh max-h-dvh rounded-none border-0 ring-0 p-0 gap-0 block overflow-y-auto overscroll-contain bg-sk-surface dark:bg-zinc-950 text-left"
          >
            <DialogTitle className="sr-only">{page === 'your-data' ? t('Your data') : t('What Speisekammer can do')}</DialogTitle>
            {page && <AboutPage onBack={() => setPage(null)} section={page === 'your-data' ? 'your-data' : undefined} />}
          </DialogContent>
        </Dialog>
      </div>
  );
}
