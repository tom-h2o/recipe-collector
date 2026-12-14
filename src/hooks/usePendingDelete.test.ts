import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { UNDO_MS, usePendingDelete } from './usePendingDelete';

/**
 * usePendingDelete: a delete that waits UNDO_MS for its Undo. One item at a
 * time; another one commits the first at once; flush (closing the overview,
 * unmounting) commits now; and each scheduled item is committed at most once.
 */

type Item = { id: string };
const a: Item = { id: 'scene-a' };
const b: Item = { id: 'scene-b' };

let commit: ReturnType<typeof vi.fn<(item: Item) => Promise<void>>>;

beforeEach(() => {
  vi.useFakeTimers();
  commit = vi.fn<(item: Item) => Promise<void>>().mockResolvedValue(undefined);
});
afterEach(() => {
  vi.useRealTimers();
});

function setup() {
  return renderHook(() => usePendingDelete<Item>(commit));
}

describe('usePendingDelete', () => {
  it('commits after 5000 ms', async () => {
    expect(UNDO_MS).toBe(5000);
    const { result } = setup();
    act(() => result.current.schedule(a));
    expect(result.current.pending).toEqual(a);

    await act(async () => { await vi.advanceTimersByTimeAsync(4999); });
    expect(commit).not.toHaveBeenCalled();
    expect(result.current.pending).toEqual(a);

    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    expect(commit).toHaveBeenCalledTimes(1);
    expect(commit).toHaveBeenCalledWith(a);
    expect(result.current.pending).toBeNull();
  });

  it('undo within the window commits nothing', async () => {
    const { result } = setup();
    act(() => result.current.schedule(a));
    await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
    act(() => result.current.undo());
    expect(result.current.pending).toBeNull();

    await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
    expect(commit).not.toHaveBeenCalled();
    // Flushing afterwards has nothing left to commit.
    await act(async () => { await result.current.flush(); });
    expect(commit).not.toHaveBeenCalled();
  });

  it('flush commits at once, and the timer does not commit again', async () => {
    const { result } = setup();
    act(() => result.current.schedule(a));
    await act(async () => { await result.current.flush(); });
    expect(commit).toHaveBeenCalledTimes(1);
    expect(commit).toHaveBeenCalledWith(a);
    expect(result.current.pending).toBeNull();

    await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
    await act(async () => { await result.current.flush(); });
    expect(commit).toHaveBeenCalledTimes(1);
  });

  it('flush waits until the commit has answered', async () => {
    let answer: () => void = () => {};
    commit.mockImplementation(() => new Promise<void>((resolve) => { answer = resolve; }));
    const { result } = setup();
    act(() => result.current.schedule(a));
    let flushed = false;
    await act(async () => { void result.current.flush().then(() => { flushed = true; }); });
    expect(commit).toHaveBeenCalledTimes(1);
    expect(flushed).toBe(false);
    await act(async () => { answer(); });
    expect(flushed).toBe(true);
  });

  it('scheduling a second item commits the first at once', async () => {
    const { result } = setup();
    act(() => result.current.schedule(a));
    await act(async () => { result.current.schedule(b); });
    expect(commit).toHaveBeenCalledTimes(1);
    expect(commit).toHaveBeenCalledWith(a);
    expect(result.current.pending).toEqual(b);

    await act(async () => { await vi.advanceTimersByTimeAsync(UNDO_MS); });
    expect(commit).toHaveBeenCalledTimes(2);
    expect(commit).toHaveBeenLastCalledWith(b);
  });

  it('commits one after the other, never two at once', async () => {
    const answers: (() => void)[] = [];
    commit.mockImplementation(() => new Promise<void>((resolve) => { answers.push(resolve); }));
    const { result } = setup();
    act(() => result.current.schedule(a));
    await act(async () => { result.current.schedule(b); });
    await act(async () => { void result.current.flush(); });
    // b waits for a's answer: the routes run one action at a time.
    expect(commit).toHaveBeenCalledTimes(1);
    await act(async () => { answers[0](); });
    expect(commit).toHaveBeenCalledTimes(2);
    expect(commit).toHaveBeenLastCalledWith(b);
  });

  it('an item taken is queued from that moment until its commit answers, behind one still in flight too', async () => {
    const answers: (() => void)[] = [];
    commit.mockImplementation(() => new Promise<void>((resolve) => { answers.push(resolve); }));
    const c: Item = { id: 'scene-c' };
    const { result } = setup();
    expect(result.current.queued).toEqual([]);
    act(() => result.current.schedule(a));
    // a is sent and held; b is taken by the next schedule and waits behind it.
    await act(async () => { result.current.schedule(b); });
    expect(result.current.queued.map((item) => item.id)).toEqual(['scene-a']);
    await act(async () => { result.current.schedule(c); });
    expect(commit).toHaveBeenCalledTimes(1);
    expect(result.current.queued.map((item) => item.id)).toEqual(['scene-a', 'scene-b']);
    expect(result.current.pending).toEqual(c);

    await act(async () => { answers[0](); });
    expect(result.current.queued.map((item) => item.id)).toEqual(['scene-b']);
    await act(async () => { answers[1](); });
    expect(result.current.queued).toEqual([]);
  });

  it('a refused commit leaves the queue too', async () => {
    commit.mockRejectedValueOnce(new Error('refused'));
    const { result } = setup();
    act(() => result.current.schedule(a));
    await act(async () => { await result.current.flush(); });
    expect(result.current.queued).toEqual([]);
  });

  it('a commit that fails does not stop the next one', async () => {
    commit.mockRejectedValueOnce(new Error('refused'));
    const { result } = setup();
    act(() => result.current.schedule(a));
    await act(async () => { result.current.schedule(b); });
    await act(async () => { await result.current.flush(); });
    expect(commit.mock.calls.map(([item]) => item.id)).toEqual(['scene-a', 'scene-b']);
  });

  it('unmounting commits what is pending, once', async () => {
    const { result, unmount } = setup();
    act(() => result.current.schedule(a));
    unmount();
    await act(async () => { await vi.advanceTimersByTimeAsync(UNDO_MS * 2); });
    expect(commit).toHaveBeenCalledTimes(1);
    expect(commit).toHaveBeenCalledWith(a);
  });

  it('the same item can be scheduled again after Undo, and is then committed', async () => {
    const { result } = setup();
    act(() => result.current.schedule(a));
    act(() => result.current.undo());
    act(() => result.current.schedule(a));
    await act(async () => { await vi.advanceTimersByTimeAsync(UNDO_MS); });
    expect(commit).toHaveBeenCalledTimes(1);
  });
});
