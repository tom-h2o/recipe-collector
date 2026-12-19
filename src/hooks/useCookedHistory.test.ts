import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

/**
 * useCookedHistory (migration 0097): the person's own days for one recipe.
 * Marked optimistically, one action at a time, every write asked back (an RLS
 * refusal is silent), and the list's recipe kept in step.
 */
type Answer = { data: unknown; error: unknown };
const writes: { op: string; args: unknown[] }[] = [];
let answers: Answer[] = [];
let hold: Promise<void> | null = null;
const next = async (): Promise<Answer> => {
  if (hold) await hold;
  return answers.shift() ?? { data: [], error: null };
};

/** The days the table holds for this recipe: what a read (`order`) answers. */
let stored: string[] = [];
let readHold: Promise<void> | null = null;

function builder() {
  const b: Record<string, unknown> = {};
  let isRead = false;
  for (const op of ['select', 'eq', 'order', 'upsert', 'insert', 'delete']) {
    b[op] = (...args: unknown[]) => { writes.push({ op, args }); if (op === 'order') isRead = true; return b; };
  }
  b.then = (resolve: (v: Answer) => unknown, reject: (e: unknown) => unknown) => {
    if (!isRead) return next().then(resolve, reject);
    const snapshot = [...stored];
    return Promise.resolve(readHold).then(() => ({ data: snapshot.map((d) => ({ cooked_on: d })), error: null })).then(resolve, reject);
  };
  return b;
}

vi.mock('@/lib/supabase', () => ({ supabase: { from: () => builder() } }));
const mergeRecipe = vi.fn();
vi.mock('@/store/recipeStore', () => ({
  useRecipeStore: (select: (s: { mergeRecipe: typeof mergeRecipe }) => unknown) => select({ mergeRecipe }),
}));

import { useCookedHistory } from './useCookedHistory';

const TODAY = '2026-12-19';
const ops = (op: string) => writes.filter((w) => w.op === op);

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 19, 12, 0));
  writes.length = 0;
  answers = [];
  hold = null;
  stored = [];
  readHold = null;
});

/** Renders the hook and lets its first read of the days arrive. */
async function opened(initial: { last: string | null; count: number }, days: string[] = initial.last ? [initial.last, ...Array.from({ length: Math.max(0, initial.count - 1) }, (_, i) => `2020-01-${String(i + 10)}`)] : []) {
  stored = days;
  const hook = renderHook(() => useCookedHistory('r1', initial));
  await act(async () => {});
  return hook;
}

describe('useCookedHistory', () => {
  it('marks today, says it was added and gives the list the new values', async () => {
    answers = [{ data: [{ cooked_on: TODAY }], error: null }];
    const { result } = await opened({ last: '2026-12-01', count: 2 });
    let outcome: string | undefined;
    await act(async () => { outcome = await result.current.markToday(); });
    expect(outcome).toBe('added');
    expect(ops('upsert')[0].args).toEqual([{ recipe_id: 'r1', cooked_on: TODAY }, { onConflict: 'recipe_id,user_id,cooked_on', ignoreDuplicates: true }]);
    expect(result.current).toMatchObject({ last: TODAY, count: 3, cookedToday: true });
    expect(mergeRecipe).toHaveBeenLastCalledWith('r1', { last_cooked: TODAY, cooked_count: 3 });
  });

  it('writes nothing when today is already marked', async () => {
    const { result } = await opened({ last: TODAY, count: 1 });
    let outcome: string | undefined;
    await act(async () => { outcome = await result.current.markToday(); });
    expect(outcome).toBe('already');
    expect(writes.filter((w) => ['upsert', 'insert', 'delete'].includes(w.op))).toEqual([]);
  });

  it('a second tap while the first is on its way sends nothing', async () => {
    let release!: () => void;
    hold = new Promise<void>((r) => { release = r; });
    answers = [{ data: [{ cooked_on: TODAY }], error: null }];
    const { result } = await opened({ last: null, count: 0 });
    let a!: Promise<string>, b!: Promise<string>;
    act(() => { a = result.current.markToday(); b = result.current.markToday(); });
    release();
    await act(async () => { await a; await b; });
    expect(ops('upsert')).toHaveLength(1);
    expect(result.current.count).toBe(1);
  });

  it('a row that was there already is "already", and counts once', async () => {
    answers = [{ data: [], error: null }];
    const { result } = await opened({ last: '2026-12-01', count: 2 });
    // Marked on another device since the drawer read the days.
    stored = [TODAY, '2026-12-01', '2020-01-10'];
    let outcome: string | undefined;
    await act(async () => { outcome = await result.current.markToday(); });
    expect(outcome).toBe('already');
    expect(result.current).toMatchObject({ last: TODAY, count: 3, cookedToday: true });
    expect(mergeRecipe).toHaveBeenLastCalledWith('r1', { last_cooked: TODAY, cooked_count: 3 });
  });

  // Opened from the planner, Suggest or after an edit, the recipe may carry no
  // cooked fields, or old ones: the days are read when it opens.
  it('reads the days when opened and puts right what it was given', async () => {
    const { result } = await opened({ last: null, count: 0 }, ['2026-12-10', '2026-11-01']);
    expect(result.current).toMatchObject({ last: '2026-12-10', count: 2, days: ['2026-12-10', '2026-11-01'] });
    expect(mergeRecipe).toHaveBeenLastCalledWith('r1', { last_cooked: '2026-12-10', cooked_count: 2 });
  });

  it('a read that a mark overtook is dropped', async () => {
    let release!: () => void;
    readHold = new Promise<void>((r) => { release = r; });
    answers = [{ data: [{ cooked_on: TODAY }], error: null }];
    const { result } = renderHook(() => useCookedHistory('r1', { last: null, count: 0 }));
    await act(async () => { await result.current.markToday(); });
    release();
    await act(async () => {});
    expect(result.current).toMatchObject({ last: TODAY, count: 1 });
  });

  it('undo removes today and brings back what was there before', async () => {
    answers = [{ data: [{ cooked_on: TODAY }], error: null }, { data: [{ cooked_on: TODAY }], error: null }];
    const { result } = await opened({ last: '2026-12-01', count: 2 });
    await act(async () => { await result.current.markToday(); });
    await act(async () => { await result.current.undoMark(); });
    expect(ops('delete')).toHaveLength(1);
    expect(ops('eq').slice(-2).map((w) => w.args)).toEqual([['recipe_id', 'r1'], ['cooked_on', TODAY]]);
    expect(result.current).toMatchObject({ last: '2026-12-01', count: 2, cookedToday: false });
    expect(mergeRecipe).toHaveBeenLastCalledWith('r1', { last_cooked: '2026-12-01', cooked_count: 2 });
  });

  it('a failed mark goes back and says so', async () => {
    answers = [{ data: null, error: { message: 'down' } }];
    const { result } = await opened({ last: null, count: 0 });
    await act(async () => { await expect(result.current.markToday()).rejects.toThrow(); });
    expect(result.current).toMatchObject({ last: null, count: 0, cookedToday: false });
    expect(result.current.error).toBeTruthy();
  });

  it('loads the days, newest first', async () => {
    const { result } = await opened({ last: '2026-12-10', count: 2 }, ['2026-12-10', '2026-11-01']);
    expect(result.current.days).toEqual(['2026-12-10', '2026-11-01']);
    expect(ops('order')[0].args).toEqual(['cooked_on', { ascending: false }]);
  });

  it('adding an older day keeps the last one; removing the last day moves to the next', async () => {
    answers = [
      { data: [{ cooked_on: '2026-10-01' }], error: null },
      { data: [{ cooked_on: '2026-12-10' }], error: null },
    ];
    const { result } = await opened({ last: '2026-12-10', count: 1 });
    await act(async () => { await result.current.addDay('2026-10-01'); });
    expect(result.current).toMatchObject({ last: '2026-12-10', count: 2, days: ['2026-12-10', '2026-10-01'] });
    await act(async () => { await result.current.unmark('2026-12-10'); });
    expect(result.current).toMatchObject({ last: '2026-10-01', count: 1, days: ['2026-10-01'] });
    expect(mergeRecipe).toHaveBeenLastCalledWith('r1', { last_cooked: '2026-10-01', cooked_count: 1 });
  });

  it('a removal the database did not make is an error, and the day stays', async () => {
    answers = [{ data: [], error: null }];
    const { result } = await opened({ last: '2026-12-10', count: 1 });
    await act(async () => { await expect(result.current.unmark('2026-12-10')).rejects.toThrow(); });
    expect(result.current.days).toEqual(['2026-12-10']);
    expect(result.current.error).toBeTruthy();
  });
});
