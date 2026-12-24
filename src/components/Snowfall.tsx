import { useEffect, useRef, useState } from 'react';
import { useChristmas } from '@/hooks/useChristmas';

/** After the last flake has left the screen (latest start plus longest fall). */
export const SNOWFALL_MS = 10_500;
/** Coming back to the app snows again only after this long. */
export const SNOW_AGAIN_MS = 60 * 60 * 1000;
const FLAKES = 44;

/** When it last snowed since the page loaded: changing tabs must not start it again. */
let lastSnow = -Infinity;

/**
 * Snow over the recipe list at Christmas, once, for a few seconds: when the app
 * opens, when it comes back after an hour or more, and when the mode is
 * switched on. It lies under the bars and every dialog and takes no taps.
 * Nothing falls under Reduce motion (index.css).
 */
export function Snowfall() {
  const { on } = useChristmas();
  const [fall, setFall] = useState<number | null>(null);
  const wasOn = useRef(on);

  useEffect(() => {
    const start = () => {
      lastSnow = Date.now();
      setFall(lastSnow);
    };
    const startIfDue = () => {
      if (on && !document.hidden && Date.now() - lastSnow >= SNOW_AGAIN_MS) start();
    };
    if (on && !wasOn.current) start();
    else startIfDue();
    wasOn.current = on;
    document.addEventListener('visibilitychange', startIfDue);
    return () => document.removeEventListener('visibilitychange', startIfDue);
  }, [on]);

  useEffect(() => {
    if (fall === null) return;
    const end = setTimeout(() => setFall(null), SNOWFALL_MS);
    return () => clearTimeout(end);
  }, [fall]);

  if (!on || fall === null) return null;
  return <Flakes key={fall} />;
}

function Flakes() {
  const [flakes] = useState(() => Array.from({ length: FLAKES }, (_, i) => ({
    left: Math.random() * 100,
    size: 4 + Math.random() * 5,
    delay: Math.random() * 3.5,
    time: 4 + Math.random() * 3,
    sway: Math.random() * 2,
    opacity: 0.5 + Math.random() * 0.45,
    // Every fourth one is a crystal, the rest are dots.
    crystal: i % 4 === 0,
  })));
  return (
    <div className="snowfall print:hidden" aria-hidden="true" data-testid="snowfall">
      {flakes.map((f, i) => (
        <span key={i} className="snowflake" style={{ left: `${f.left}%`, opacity: f.opacity, animationDelay: `${f.delay}s`, animationDuration: `${f.time}s` }}>
          {f.crystal ? (
            <svg viewBox="-12 -12 24 24" width={f.size * 2.4} height={f.size * 2.4} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" style={{ animationDelay: `-${f.sway}s` }}>
              {[0, 60, 120].map((turn) => (
                <path key={turn} transform={`rotate(${turn})`} d="M0-10V10M-3-8 0-5 3-8M-3 8 0 5 3 8" />
              ))}
            </svg>
          ) : (
            <span className="snowflake-dot" style={{ width: f.size, height: f.size, animationDelay: `-${f.sway}s` }} />
          )}
        </span>
      ))}
    </div>
  );
}
