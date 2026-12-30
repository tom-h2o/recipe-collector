import { isOverlayOpen, isTextField } from '@/lib/overlay';

/**
 * Service worker registration, replacing vite-plugin-pwa's inline snippet.
 *
 * The generated worker already calls skipWaiting() and clientsClaim(), so a new
 * build activates and takes control immediately. That was still not enough for a
 * phone to see a new version, for three separate reasons:
 *
 *  1. The default `updateViaCache` lets the browser serve /sw.js from its own
 *     HTTP cache for up to 24 hours, so the update check can compare the new
 *     worker against a stale copy and conclude nothing changed.
 *  2. The inline snippet only checked on the `load` event. An installed PWA that
 *     is resumed from the app switcher rather than started fresh may not fire
 *     that for days.
 *  3. Taking control is not the same as reloading. clientsClaim() lets the new
 *     worker serve the open page, but that page keeps the JavaScript it already
 *     parsed, so it goes on rendering the old build until something reloads it.
 *
 * The reload waits while something is open or being typed. It came without a
 * question the moment an update was found, which is on coming back to the app:
 * an edited recipe, the step in cook mode and its running timer were gone.
 */

/** How often to ask the server whether a newer worker exists. */
const UPDATE_INTERVAL_MS = 60 * 60 * 1000;

/** How often to look whether the person has finished, once an update waits. */
const IDLE_CHECK_MS = 2_000;

/** Reloads now, or as soon as nothing is open and no field has the focus. */
function reloadWhenIdle(): void {
  const busy = () => isOverlayOpen() || isTextField(document.activeElement);
  if (!busy()) {
    window.location.reload();
    return;
  }
  const timer = setInterval(() => {
    if (busy()) return;
    clearInterval(timer);
    window.location.reload();
  }, IDLE_CHECK_MS);
}

export function registerServiceWorker(): void {
  if (!('serviceWorker' in navigator)) return;

  // Never in development. vite-plugin-pwa's inline snippet only shipped in built
  // output, so moving registration into application code silently turned the
  // worker on for `npm run dev` too. That caches assets while you are editing
  // them, and it broke the whole E2E suite: Playwright's page.route() does not
  // intercept requests a service worker makes, so every mocked Supabase call
  // went to the network instead and no screen had any data.
  if (!import.meta.env.PROD) return;

  // Captured before any update can land. A page that starts with no controller
  // is a first-ever visit: the controllerchange that follows installation is
  // expected and must not trigger a reload, or every new visitor reloads once
  // for no reason.
  const hadController = !!navigator.serviceWorker.controller;

  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return;
    reloading = true;
    reloadWhenIdle();
  });

  window.addEventListener('load', () => {
    navigator.serviceWorker
      // updateViaCache: 'none' forces the worker script itself to be revalidated
      // against the network rather than read from the HTTP cache.
      .register('/sw.js', { scope: '/', updateViaCache: 'none' })
      .then((registration) => {
        const checkForUpdate = () => { void registration.update().catch(() => {}); };

        // Covers a tab left open for days.
        setInterval(checkForUpdate, UPDATE_INTERVAL_MS);

        // Covers the installed-PWA case: resuming from the app switcher fires
        // visibilitychange even when `load` never runs again.
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') checkForUpdate();
        });
      })
      .catch(() => {
        // A failed registration must never break the app; it only costs offline
        // support until the next load.
      });
  });
}
