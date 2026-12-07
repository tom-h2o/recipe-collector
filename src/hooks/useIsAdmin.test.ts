import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

/**
 * whoami answers "are you the admin?" and records that the app was opened
 * today, which Admin → Users ("Last seen") and the usage report read. An app on
 * the Home Screen is resumed rather than reloaded, so it must ask again when
 * it comes back into view on a new day, and only then.
 */
const apiFetch = vi.fn();
vi.mock('@/lib/api', () => ({ apiFetch: (...args: unknown[]) => apiFetch(...args) }));

import { useIsAdmin } from './useIsAdmin';

const answer = (isAdmin: boolean) => Promise.resolve({ ok: true, json: () => Promise.resolve({ isAdmin }) });

function comeBackIntoView() {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
  document.dispatchEvent(new Event('visibilitychange'));
}

describe('useIsAdmin', () => {
  beforeEach(() => {
    apiFetch.mockReset();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-06T20:00:00Z'));
  });
  afterEach(() => vi.useRealTimers());

  it('asks once on start and says what the server says', async () => {
    apiFetch.mockImplementation(() => answer(true));
    const { result } = renderHook(() => useIsAdmin('me'));
    await waitFor(() => expect(result.current).toBe(true));
    expect(apiFetch).toHaveBeenCalledTimes(1);
    expect(apiFetch).toHaveBeenCalledWith('/api/account?tab=whoami');
  });

  it('does not ask again when the app comes back the same day', async () => {
    apiFetch.mockImplementation(() => answer(false));
    renderHook(() => useIsAdmin('me'));
    await waitFor(() => expect(apiFetch).toHaveBeenCalledTimes(1));
    vi.setSystemTime(new Date('2026-12-06T23:30:00Z'));
    comeBackIntoView();
    expect(apiFetch).toHaveBeenCalledTimes(1);
  });

  it('asks again when the app comes back on a new day, so the open is recorded', async () => {
    apiFetch.mockImplementation(() => answer(false));
    renderHook(() => useIsAdmin('me'));
    await waitFor(() => expect(apiFetch).toHaveBeenCalledTimes(1));
    vi.setSystemTime(new Date('2026-12-07T07:10:00Z'));
    comeBackIntoView();
    expect(apiFetch).toHaveBeenCalledTimes(2);
    comeBackIntoView();
    expect(apiFetch).toHaveBeenCalledTimes(2);
  });

  it('keeps a yes when a later ask fails', async () => {
    apiFetch.mockImplementationOnce(() => answer(true));
    const { result } = renderHook(() => useIsAdmin('me'));
    await waitFor(() => expect(result.current).toBe(true));
    apiFetch.mockImplementationOnce(() => Promise.reject(new Error('offline')));
    vi.setSystemTime(new Date('2026-12-07T07:10:00Z'));
    comeBackIntoView();
    await waitFor(() => expect(apiFetch).toHaveBeenCalledTimes(2));
    expect(result.current).toBe(true);
  });

  it('is no when the first ask fails', async () => {
    apiFetch.mockImplementation(() => Promise.reject(new Error('offline')));
    const { result } = renderHook(() => useIsAdmin('me'));
    await waitFor(() => expect(apiFetch).toHaveBeenCalledTimes(1));
    expect(result.current).toBe(false);
  });

  it('asks nothing without someone signed in', () => {
    renderHook(() => useIsAdmin(null));
    comeBackIntoView();
    expect(apiFetch).not.toHaveBeenCalled();
  });
});
