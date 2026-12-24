import { useSyncExternalStore } from 'react';
import { isChristmasOn, isChristmasSeason, setChristmasOn, subscribeChristmas } from '@/lib/christmas';

/** `season`: whether to offer the switch at all; `on`: whether to be festive. */
export function useChristmas() {
  const season = useSyncExternalStore(subscribeChristmas, inSeason);
  const on = useSyncExternalStore(subscribeChristmas, isChristmasOn);
  return { season, on, setOn: setChristmasOn };
}

function inSeason() {
  return isChristmasSeason();
}
