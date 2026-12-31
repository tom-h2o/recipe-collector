import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useReaderLanguages } from './useReaderLanguages';
import type { Recipe } from '@/types';

const own = { id: 'own', user_id: 'me', preferred_language: 'fr' } as Recipe;
const theirs = { id: 'theirs', user_id: 'anna', preferred_language: null } as Recipe;

beforeEach(() => localStorage.clear());

describe('useReaderLanguages', () => {
  it('shows someone else\'s recipe in the language this reader chose, and keeps it on the device', () => {
    const { result, unmount } = renderHook(() => useReaderLanguages('me'));
    expect(result.current.asRead(theirs).preferred_language).toBeNull();
    act(() => result.current.setLanguage('theirs', 'de'));
    expect(result.current.asRead(theirs).preferred_language).toBe('de');
    unmount();
    expect(renderHook(() => useReaderLanguages('me')).result.current.asRead(theirs).preferred_language).toBe('de');
  });

  it('follows the owner until the reader chooses, and can go back to the original', () => {
    const inGerman = { ...theirs, preferred_language: 'de' } as Recipe;
    const { result } = renderHook(() => useReaderLanguages('me'));
    expect(result.current.asRead(inGerman).preferred_language).toBe('de');
    act(() => result.current.setLanguage('theirs', null));
    expect(result.current.asRead(inGerman).preferred_language).toBeNull();
  });

  it('never touches one\'s own recipe: its language is saved with it', () => {
    const { result } = renderHook(() => useReaderLanguages('me'));
    act(() => result.current.setLanguage('own', 'de'));
    expect(result.current.asRead(own)).toBe(own);
  });

  it('keeps each person\'s choices apart on a shared device', () => {
    const { result, rerender } = renderHook(({ id }) => useReaderLanguages(id), { initialProps: { id: 'me' as string | null } });
    act(() => result.current.setLanguage('theirs', 'de'));
    rerender({ id: 'ben' });
    expect(result.current.asRead(theirs).preferred_language).toBeNull();
    rerender({ id: 'me' });
    expect(result.current.asRead(theirs).preferred_language).toBe('de');
  });

  it('still switches when the device keeps nothing', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full'); });
    const { result } = renderHook(() => useReaderLanguages('me'));
    act(() => result.current.setLanguage('theirs', 'de'));
    expect(result.current.asRead(theirs).preferred_language).toBe('de');
    vi.restoreAllMocks();
  });
});
