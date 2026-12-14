import { useCallback, useEffect, useRef, useState } from 'react';

/** How long a delete waits for its Undo, as in the meal planner. */
export const UNDO_MS = 5000;

/**
 * A delete that waits for its Undo (the picture overview's scenes and
 * pictures). Scheduling hides nothing by itself: the caller hides `pending`
 * and shows "… deleted · Undo" in its place. The delete itself (`commit`) is
 * sent only when the window ends, when another item is scheduled (the first
 * goes at once), or on `flush`, which the overview calls when it closes or
 * before any other action, and which runs on unmount too.
 *
 * Each scheduled item is committed at most once: whoever takes it from
 * `pending` (the timer, the next schedule, a flush) commits it, and taking it
 * stops the timer. Commits run one after the other, never two at once, since
 * the routes behind them run one action at a time; `flush` resolves when
 * every commit so far has answered. A commit that fails is the caller's to
 * report (it brings the item back); it never stops the next one.
 */
export function usePendingDelete<T extends { id: string }>(commit: (item: T) => Promise<void>, ms: number = UNDO_MS): {
  pending: T | null;
  schedule(item: T): void;
  undo(): void;
  flush(): Promise<void>;
} {
  const [pending, setPending] = useState<T | null>(null);
  const current = useRef<T | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const chain = useRef<Promise<void>>(Promise.resolve());
  // Read when a commit runs, so a new callback from the parent is used and
  // never makes the unmount cleanup below run on an ordinary render.
  const commitRef = useRef(commit);
  useEffect(() => { commitRef.current = commit; });

  /** Takes the pending item, if any, and stops its timer. */
  const take = useCallback((): T | null => {
    const item = current.current;
    if (timer.current !== null) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    current.current = null;
    setPending(null);
    return item;
  }, []);

  const send = useCallback((item: T | null) => {
    if (!item) return;
    chain.current = chain.current
      .then(() => commitRef.current(item))
      .catch(() => { /* the caller says what went wrong */ });
  }, []);

  const flush = useCallback(async () => {
    send(take());
    await chain.current;
  }, [send, take]);

  const schedule = useCallback((item: T) => {
    send(take());
    current.current = item;
    setPending(item);
    timer.current = setTimeout(() => {
      if (current.current === item) send(take());
    }, ms);
  }, [send, take, ms]);

  const undo = useCallback(() => { take(); }, [take]);

  // Leaving does not cancel a delete: it is carried out now.
  useEffect(() => () => { void flush(); }, [flush]);

  return { pending, schedule, undo, flush };
}
