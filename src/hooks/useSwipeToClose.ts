import { useCallback, useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react';

/** How far a sheet has to be pulled before letting go closes it. */
export const SWIPE_CLOSE_DISTANCE = 90;
/** Or how fast it is moving downwards at the moment it is let go, in px per ms. */
export const SWIPE_CLOSE_VELOCITY = 0.55;
/** Which element moves with the finger. */
const SHEET = '[data-sheet]';

/**
 * Pulling a bottom sheet down closes it, as it does everywhere else on a
 * phone. Before this the only ways out were the small ✕ and a tap beside the
 * sheet.
 *
 * The props go on the sheet's grab zone (its handle and title row), not on
 * its content, which has to stay free to scroll. The sheet itself is the
 * nearest ancestor marked `data-sheet`; it follows the finger, and on release
 * either closes (pulled far enough, or flicked) or settles back.
 *
 * Moved with the `translate` property, written straight to the node: it does
 * not disturb a `transform` the sheet's classes may set, and a state update
 * per pointer move would re-render the sheet's content on every frame.
 *
 * `enabled` says whether the thing is a bottom sheet right now; from `sm` the
 * same components are centred dialogs, which nobody pulls.
 */
export function useSwipeToClose(onClose: () => void, enabled: () => boolean = () => true) {
  const drag = useRef<{ pointer: number; sheet: HTMLElement; startY: number; lastY: number; lastT: number; velocity: number } | null>(null);

  function settle(sheet: HTMLElement) {
    sheet.style.transition = 'translate 0.2s ease-out';
    sheet.style.translate = '';
    window.setTimeout(() => { sheet.style.transition = ''; }, 220);
  }

  function onPointerDown(event: ReactPointerEvent<HTMLElement>) {
    if (!enabled() || !event.isPrimary || (event.pointerType === 'mouse' && event.button !== 0)) return;
    // The ✕ and anything else to press in the grab zone keep working as they are.
    if ((event.target as Element).closest('button, a, input, select, textarea')) return;
    const sheet = event.currentTarget.closest<HTMLElement>(SHEET);
    if (!sheet) return;
    drag.current = { pointer: event.pointerId, sheet, startY: event.clientY, lastY: event.clientY, lastT: event.timeStamp, velocity: 0 };
    event.currentTarget.setPointerCapture?.(event.pointerId);
    sheet.style.transition = 'none';
  }

  function onPointerMove(event: ReactPointerEvent<HTMLElement>) {
    const d = drag.current;
    if (!d || event.pointerId !== d.pointer) return;
    const dt = event.timeStamp - d.lastT;
    if (dt > 0) d.velocity = (event.clientY - d.lastY) / dt;
    d.lastY = event.clientY;
    d.lastT = event.timeStamp;
    // Downwards only: a sheet does not lift off the bottom edge.
    d.sheet.style.translate = `0 ${Math.max(0, event.clientY - d.startY)}px`;
  }

  function end(event: ReactPointerEvent<HTMLElement>, cancelled: boolean) {
    const d = drag.current;
    if (!d || event.pointerId !== d.pointer) return;
    drag.current = null;
    const distance = Math.max(0, d.lastY - d.startY);
    const flicked = d.velocity > SWIPE_CLOSE_VELOCITY && distance > 12;
    if (!cancelled && (distance > SWIPE_CLOSE_DISTANCE || flicked)) {
      // Left where the finger let go: it closes from there.
      onClose();
      return;
    }
    settle(d.sheet);
  }

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp: (event: ReactPointerEvent<HTMLElement>) => end(event, false),
    onPointerCancel: (event: ReactPointerEvent<HTMLElement>) => end(event, true),
  };
}

/**
 * Pulling a sheet down by its content, as a sheet in iOS itself closes: a
 * drag that starts while the content is scrolled to its top moves the sheet;
 * one that starts further down scrolls the content, as before.
 *
 * Returned as a ref callback for the sheet's scrolling body. Touch events, not
 * pointer events: the body has to stay scrollable (`touch-action` left alone),
 * and once the browser starts panning it cancels the pointer, whereas a
 * non-passive `touchmove` can still be prevented on the first move — which is
 * where the decision is made, once per gesture. Mouse and pen never pull the
 * content (dragging there selects text); the grab zone takes them.
 *
 * Not taken over: a drag that starts in a field (moving the caret), while
 * text is selected, or one that goes sideways (a row of chips).
 */
export function useContentSwipeToClose(onClose: () => void, enabled: () => boolean = () => true) {
  const latest = useRef({ onClose, enabled });
  useEffect(() => { latest.current = { onClose, enabled }; });

  return useCallback((body: HTMLElement | null) => {
    if (!body) return;
    type Drag = { id: number; startX: number; startY: number; originY: number | null; lastY: number; lastT: number; velocity: number; sheet: HTMLElement };
    let drag: Drag | null = null;
    let swallowClickUntil = 0;

    const touchOf = (event: TouchEvent, id: number) =>
      Array.from(event.changedTouches).find((t) => t.identifier === id) ?? null;

    function start(event: TouchEvent) {
      drag = null;
      if (!latest.current.enabled() || event.touches.length !== 1) return;
      if ((event.target as Element).closest('input, textarea, select, [contenteditable="true"]')) return;
      const sheet = body!.closest<HTMLElement>(SHEET);
      if (!sheet) return;
      const t = event.touches[0];
      drag = { id: t.identifier, startX: t.clientX, startY: t.clientY, originY: null, lastY: t.clientY, lastT: event.timeStamp, velocity: 0, sheet };
    }

    function move(event: TouchEvent) {
      const d = drag;
      if (!d) return;
      const t = touchOf(event, d.id);
      if (!t) return;
      if (d.originY === null) {
        const dx = t.clientX - d.startX;
        const dy = t.clientY - d.startY;
        if (dy === 0 && dx === 0) return;
        const selecting = !(window.getSelection()?.isCollapsed ?? true);
        // Scrolling (or selecting, or a sideways row) wins for this gesture.
        if (dy <= 0 || Math.abs(dx) > dy || body!.scrollTop > 0 || selecting || !event.cancelable) {
          drag = null;
          return;
        }
        d.originY = t.clientY;
        d.sheet.style.transition = 'none';
      }
      if (event.cancelable) event.preventDefault();
      const dt = event.timeStamp - d.lastT;
      if (dt > 0) d.velocity = (t.clientY - d.lastY) / dt;
      d.lastY = t.clientY;
      d.lastT = event.timeStamp;
      d.sheet.style.translate = `0 ${Math.max(0, t.clientY - d.originY)}px`;
    }

    function end(event: TouchEvent) {
      const d = drag;
      if (!d || !touchOf(event, d.id)) return;
      drag = null;
      if (d.originY === null) return;
      // A drag is not a tap: the button it started on must not fire.
      swallowClickUntil = event.timeStamp + 400;
      const distance = Math.max(0, d.lastY - d.originY);
      const flicked = d.velocity > SWIPE_CLOSE_VELOCITY && distance > 12;
      if (event.type === 'touchend' && (distance > SWIPE_CLOSE_DISTANCE || flicked)) {
        latest.current.onClose();
        return;
      }
      d.sheet.style.transition = 'translate 0.2s ease-out';
      d.sheet.style.translate = '';
      window.setTimeout(() => { d.sheet.style.transition = ''; }, 220);
    }

    function click(event: MouseEvent) {
      if (event.timeStamp > swallowClickUntil) return;
      event.preventDefault();
      event.stopPropagation();
    }

    body.addEventListener('touchstart', start, { passive: true });
    body.addEventListener('touchmove', move, { passive: false });
    body.addEventListener('touchend', end);
    body.addEventListener('touchcancel', end);
    body.addEventListener('click', click, true);
    return () => {
      body.removeEventListener('touchstart', start);
      body.removeEventListener('touchmove', move);
      body.removeEventListener('touchend', end);
      body.removeEventListener('touchcancel', end);
      body.removeEventListener('click', click, true);
    };
  }, []);
}

/** Below Tailwind's `sm`: where the app's sheets sit on the bottom edge. */
export function isPhoneWidth(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(max-width: 639px)').matches;
}
