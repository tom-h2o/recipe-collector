import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';

/** How close to the scroll area's edge the pointer has to be for it to scroll by itself. */
const EDGE = 48;
/** And how fast it scrolls at the edge itself, in px per frame. */
const MAX_SCROLL = 12;

interface Span { top: number; height: number }
interface Drag { from: number; over: number; offsetY: number; size: number }

/**
 * The place a card dragged by `offsetY` would take: past every card it covers
 * half of. Judged by the card's leading edge, not by the finger, which holds
 * it at the top: a long step had to travel its whole height before a short one
 * made room.
 */
export function dropIndex(offsetY: number, rects: Span[], from: number): number {
  const { top, height } = rects[from];
  const middle = (r: Span) => r.top + r.height / 2;
  if (offsetY > 0) return from + rects.filter((r, i) => i > from && middle(r) < top + height + offsetY).length;
  return from - rects.filter((r, i) => i < from && middle(r) > top + offsetY).length;
}

/** How far card `i` stands from its own place while a card is dragged. */
export function shiftOf(i: number, { from, over, offsetY, size }: Drag): number {
  if (i === from) return offsetY;
  if (i > from && i <= over) return -size;
  if (i < from && i >= over) return size;
  return 0;
}

/** The place card `i` has while a card is dragged, for the number on it. */
export function placeOf(i: number, drag: Drag | null): number {
  if (!drag) return i;
  if (i === drag.from) return drag.over;
  return i + Math.sign(shiftOf(i, drag));
}

/** The nearest ancestor that scrolls. */
function scrollerOf(el: HTMLElement): HTMLElement | null {
  for (let node = el.parentElement; node; node = node.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(node).overflowY)) return node;
  }
  return null;
}

/**
 * Moving a card in a list by its grip, with a finger, a mouse or a pen.
 *
 * `gripProps(i)` goes on the grip and `style(i)` on card i, which carries
 * `data-sortable` and shares a parent with the others. The card follows the
 * pointer, the others make room, and near the top or bottom edge the scroll
 * area around the list scrolls by itself, so a card can go further than the
 * screen. `onMove` is called once, on release, when the place has changed.
 *
 * Only the grip refuses the browser's own panning (`touch-action: none`): a
 * finger anywhere else on the card scrolls, as in any list.
 */
export function useSortableDrag(onMove: (from: number, to: number) => void) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const latestOnMove = useRef(onMove);
  useEffect(() => { latestOnMove.current = onMove; });
  // Ends a drag under way when the list goes away with it.
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);

  const begin = useCallback((from: number, event: ReactPointerEvent<HTMLElement>) => {
    if (stop.current || !event.isPrimary || (event.pointerType === 'mouse' && event.button !== 0)) return;
    const grip = event.currentTarget;
    const card = grip.closest<HTMLElement>('[data-sortable]');
    if (!card?.parentElement) return;
    const cards = Array.from(card.parentElement.children).filter((el) => el.matches('[data-sortable]'));
    const rects = cards.map((el) => el.getBoundingClientRect());
    const gap = rects.length > 1 ? rects[1].top - rects[0].bottom : 0;
    const size = rects[from].height + gap;
    const scroller = scrollerOf(card);
    const startScroll = scroller?.scrollTop ?? 0;
    // How far the form may scroll by itself: to the ends of this list. Without
    // a limit there is none, since the card pushed out of the bottom makes the
    // scroll area longer as it goes.
    let highest = startScroll;
    let lowest = startScroll;
    if (scroller) {
      const box = scroller.getBoundingClientRect();
      const end = scroller.scrollHeight - scroller.clientHeight;
      highest = Math.min(startScroll, Math.max(0, startScroll + rects[0].top - box.top - 2 * EDGE));
      lowest = Math.max(startScroll, Math.min(end, startScroll + rects[rects.length - 1].bottom - box.bottom + 2 * EDGE));
    }
    const pointer = event.pointerId;
    const startY = event.clientY;
    let y = startY;
    let over = from;
    let frame = 0;

    // Everything is measured where it stood at the start, so what the list
    // has scrolled since is added to the pointer instead.
    function update() {
      const scrolled = (scroller?.scrollTop ?? 0) - startScroll;
      const offsetY = y - startY + scrolled;
      over = dropIndex(offsetY, rects, from);
      setDrag({ from, over, offsetY, size });
    }

    function autoScroll() {
      frame = requestAnimationFrame(autoScroll);
      if (!scroller) return;
      const box = scroller.getBoundingClientRect();
      const above = box.top + EDGE - y;
      const below = y - (box.bottom - EDGE);
      const pull = above > 0 ? -above : below > 0 ? below : 0;
      if (pull === 0) return;
      const before = scroller.scrollTop;
      const by = Math.sign(pull) * Math.ceil(Math.min(1, Math.abs(pull) / EDGE) * MAX_SCROLL);
      scroller.scrollTop = Math.min(lowest, Math.max(highest, before + by));
      if (scroller.scrollTop !== before) update();
    }

    function move(e: PointerEvent) {
      if (e.pointerId !== pointer) return;
      y = e.clientY;
      update();
    }

    function finish() {
      cancelAnimationFrame(frame);
      grip.removeEventListener('pointermove', move);
      grip.removeEventListener('pointerup', drop);
      grip.removeEventListener('pointercancel', cancel);
      stop.current = null;
      setDrag(null);
    }

    function drop(e: PointerEvent) {
      if (e.pointerId !== pointer) return;
      finish();
      if (over !== from) latestOnMove.current(from, over);
    }

    function cancel(e: PointerEvent) {
      if (e.pointerId === pointer) finish();
    }

    grip.setPointerCapture?.(pointer);
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', drop);
    grip.addEventListener('pointercancel', cancel);
    stop.current = finish;
    frame = requestAnimationFrame(autoScroll);
    update();
  }, []);

  return {
    /** Which card is being dragged, or null. */
    dragging: drag?.from ?? null,
    /** The place card i has right now, the drag under way included. */
    placeOf: (i: number) => placeOf(i, drag),
    gripProps: (i: number) => ({
      onPointerDown: (event: ReactPointerEvent<HTMLElement>) => begin(i, event),
      style: { touchAction: 'none' } as CSSProperties,
    }),
    /** Only while something is dragged: on release the cards are in their new places already. */
    style: (i: number): CSSProperties | undefined => drag ? {
      transform: `translateY(${shiftOf(i, drag)}px)`,
      transition: i === drag.from ? 'none' : 'transform 0.15s ease-out',
      position: 'relative',
      zIndex: i === drag.from ? 10 : undefined,
    } : undefined,
  };
}

export type SortableDrag = ReturnType<typeof useSortableDrag>;
