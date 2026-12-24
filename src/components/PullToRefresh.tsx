import { useEffect, useRef, useState, type ReactNode } from 'react';
import { RefreshCw, Star } from 'lucide-react';
import { useChristmas } from '@/hooks/useChristmas';
import { useT } from '@/i18n';

/** How far the content has to be pulled (after resistance) before letting go refreshes. */
export const PULL_REFRESH_DISTANCE = 64;
/** The furthest the content follows the finger. */
const PULL_MAX = 110;
/** The content moves half as far as the finger: it should feel held back. */
const RESISTANCE = 0.5;
/** The spinner stays at least this long, or a fast answer reads as a flicker. */
const MIN_REFRESH_MS = 500;
/** Where a pull may not start: a field keeps its own touches. */
const IGNORE = 'input, textarea, select, [contenteditable="true"]';

/**
 * Pull to refresh, for the recipe list on a phone: at the very top of the
 * page, pulling the list down shows a round arrow that turns as it is pulled,
 * and letting go past `PULL_REFRESH_DISTANCE` calls `onRefresh` while the
 * arrow spins. An installed Home Screen app has no browser around it and so
 * no reload; a recipe sent from the iPhone Shortcut otherwise appeared only
 * when the app was next brought back into view.
 *
 * Touch only (native touch events; mouse and pen do nothing). The gesture is
 * decided once, on its first move: down while the page is at its top → the
 * list follows and the page's own bounce is held off (a non-passive
 * `touchmove`); sideways, up, or below the top → nothing, so scrolling and the
 * filter row's sideways scrolling are untouched. Only touches that start
 * inside this component count, so a dialog over it (portalled elsewhere) is
 * never pulled.
 *
 * The state lives here and `children` is passed through unchanged, so a frame
 * of the pull re-renders this wrapper, not the list inside it.
 */
export function PullToRefresh({ onRefresh, className, children }: { onRefresh: () => Promise<unknown>; className?: string; children: ReactNode }) {
  const t = useT();
  // A star turns instead of the arrow at Christmas.
  const { on: christmas } = useChristmas();
  const Turning = christmas ? Star : RefreshCw;
  const wrap = useRef<HTMLDivElement>(null);
  const [distance, setDistance] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const refreshingRef = useRef(false);
  const onRefreshRef = useRef(onRefresh);
  useEffect(() => { onRefreshRef.current = onRefresh; }, [onRefresh]);

  useEffect(() => {
    const root = wrap.current;
    if (!root) return;
    let gesture: { startX: number; startY: number; decided: boolean; pulling: boolean; distance: number } | null = null;

    const atTop = () => (window.scrollY || document.documentElement.scrollTop || 0) <= 0;

    function onStart(e: TouchEvent) {
      gesture = null;
      if (refreshingRef.current || e.touches.length !== 1) return;
      const target = e.target as Element | null;
      if (!target || !root!.contains(target) || target.closest(IGNORE)) return;
      if (!atTop()) return;
      const touch = e.touches[0];
      gesture = { startX: touch.clientX, startY: touch.clientY, decided: false, pulling: false, distance: 0 };
    }

    function onMove(e: TouchEvent) {
      if (!gesture) return;
      const touch = e.touches[0];
      const dx = touch.clientX - gesture.startX;
      const dy = touch.clientY - gesture.startY;
      if (!gesture.decided) {
        if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
        gesture.decided = true;
        gesture.pulling = dy > 0 && Math.abs(dy) > Math.abs(dx) && atTop();
        if (!gesture.pulling) { gesture = null; return; }
        setDragging(true);
      }
      if (e.cancelable) e.preventDefault();
      gesture.distance = Math.max(0, Math.min(PULL_MAX, dy * RESISTANCE));
      setDistance(gesture.distance);
    }

    async function onEnd() {
      const g = gesture;
      gesture = null;
      if (!g?.pulling) return;
      setDragging(false);
      if (g.distance < PULL_REFRESH_DISTANCE) { setDistance(0); return; }
      refreshingRef.current = true;
      setRefreshing(true);
      setDistance(PULL_REFRESH_DISTANCE);
      const started = Date.now();
      try {
        await onRefreshRef.current();
      } finally {
        const wait = MIN_REFRESH_MS - (Date.now() - started);
        if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
        refreshingRef.current = false;
        setRefreshing(false);
        setDistance(0);
      }
    }

    document.addEventListener('touchstart', onStart, { passive: true });
    document.addEventListener('touchmove', onMove, { passive: false });
    document.addEventListener('touchend', onEnd);
    document.addEventListener('touchcancel', onEnd);
    return () => {
      document.removeEventListener('touchstart', onStart);
      document.removeEventListener('touchmove', onMove);
      document.removeEventListener('touchend', onEnd);
      document.removeEventListener('touchcancel', onEnd);
    };
  }, []);

  const progress = Math.min(1, distance / PULL_REFRESH_DISTANCE);
  const ease = dragging ? 'none' : 'translate 0.25s ease-out, height 0.25s ease-out';

  return (
    <div ref={wrap} className="relative" data-pull-to-refresh="">
      <div
        aria-hidden="true"
        data-pull-indicator=""
        className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-center overflow-hidden"
        style={{ height: distance, transition: ease }}
      >
        <span
          className="grid size-9 place-items-center rounded-full bg-white text-sk-primary shadow-md ring-1 ring-black/5 dark:bg-card dark:text-primary"
          style={{ opacity: refreshing ? 1 : progress }}
        >
          <Turning
            className={`size-4.5 ${christmas ? 'fill-amber-400 text-amber-500' : ''} ${refreshing ? 'animate-spin motion-reduce:animate-none' : ''}`}
            style={refreshing ? undefined : { rotate: `${progress * 270}deg` }}
          />
        </span>
      </div>
      <div className={className} style={{ translate: distance ? `0 ${distance}px` : undefined, transition: ease }}>
        {children}
      </div>
      <span role="status" className="sr-only">{refreshing ? t('Refreshing the recipes…') : ''}</span>
    </div>
  );
}
