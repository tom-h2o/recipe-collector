import { msg } from '@/i18n';

/**
 * Whether a sign-in step failed because the server was not reached, rather
 * than because it said no.
 *
 * supabase-js turns a fetch that never got an answer into an
 * AuthRetryableFetchError with status 0, carrying the browser's own words:
 * Safari's "Load failed (…supabase.co)", Chrome's "Failed to fetch",
 * Firefox's "NetworkError when attempting to fetch resource". The same error
 * with a 502/503/504 means the server is there but not answering. A thrown
 * TypeError from fetch is the same thing without the wrapper.
 *
 * On 2026-11-30 an iPhone could not reach Supabase while someone set the
 * password of an invitation: nothing arrived at the server, the app called the
 * link expired, and the next screen showed "Load failed (…)".
 */
export function isConnectionError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const { name, status, message } = error as { name?: unknown; status?: unknown; message?: unknown };
  if (name === 'AuthRetryableFetchError') return true;
  if (typeof status === 'number' && status === 0) return true;
  return typeof message === 'string' && NETWORK_WORDS.test(message);
}

const NETWORK_WORDS = /load failed|failed to fetch|networkerror|network request failed|network connection was lost|internet connection appears to be offline|fetch failed/i;

export const CONNECTION_MESSAGE = msg('No connection to the server. Check your connection and try again.');

/**
 * What the sign-in screen says about a failed step: the server's own message
 * when it answered, our wording when it was not reached (the browser's text
 * names a host and reads like a fault in the app).
 */
export function describeAuthError(error: unknown, fallback = msg('Something went wrong. Please try again.')): string {
  if (isConnectionError(error)) return CONNECTION_MESSAGE;
  if (error && typeof error === 'object' && typeof (error as { message?: unknown }).message === 'string') {
    return (error as { message: string }).message || fallback;
  }
  return fallback;
}
