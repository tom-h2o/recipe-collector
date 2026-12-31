import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Recipe } from '@/types';

// ── Supabase mock ────────────────────────────────────────────────────────────
// A chainable query builder whose terminal value each test sets via `queueResult`.
// `wait` holds an answer back until a test lets it go, to make one arrive late.
const results: { data: unknown; error: unknown; wait?: Promise<void> }[] = [];
const queueResult = (data: unknown, error: unknown = null) => results.push({ data, error });
const takeResult = () => results.shift() ?? { data: null, error: null };
// `args` keeps every argument; `payload` stays as the first one so the older
// assertions in this file are unaffected. Without the full list an .eq() records
// only the column name and drops the value being filtered on.
const calls: { table: string; op: string; payload?: unknown; args: unknown[] }[] = [];

function makeBuilder(table: string) {
  const builder: Record<string, unknown> = {};
  const chain = (op: string) => (...args: unknown[]) => {
    calls.push({ table, op, payload: args[0], args });
    return builder;
  };
  for (const op of ['select', 'eq', 'is', 'in', 'order', 'range', 'textSearch', 'ilike', 'limit', 'not', 'gte', 'or', 'contains']) {
    builder[op] = chain(op);
  }
  for (const op of ['insert', 'update', 'delete', 'upsert']) {
    builder[op] = chain(op);
  }
  builder.single = () => Promise.resolve(takeResult());
  builder.maybeSingle = () => Promise.resolve(takeResult());
  // Awaiting the builder resolves the queued result (Supabase builders are thenable).
  builder.then = (resolve: (v: unknown) => unknown) => {
    const result = takeResult();
    return Promise.resolve('wait' in result ? result.wait : undefined).then(() => resolve(result));
  };
  return builder;
}

// Realtime channels, captured so a test can deliver an event by hand.
interface FakeChannel {
  name: string;
  handler?: (payload: { new?: unknown }) => void;
  subscribed: boolean;
  removed: boolean;
}
const channels: FakeChannel[] = [];

function makeChannel(name: string): FakeChannel {
  const ch: FakeChannel = { name, subscribed: false, removed: false };
  const api = {
    on: (_event: string, _cfg: unknown, handler: (payload: { new?: unknown }) => void) => {
      ch.handler = handler;
      return api;
    },
    subscribe: () => { ch.subscribed = true; return ch; },
  };
  channels.push(ch);
  return api as unknown as FakeChannel;
}

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: (table: string) => makeBuilder(table),
    channel: (name: string) => makeChannel(name),
    removeChannel: (ch: FakeChannel) => {
      const found = channels.find((c) => c === ch || c.name === ch?.name);
      if (found) found.removed = true;
    },
  },
}));
vi.mock('@/lib/api', () => ({ apiFetch: vi.fn().mockResolvedValue({ json: async () => ({ imageUrl: '' }) }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), loading: vi.fn() } }));

import { useRecipeStore } from './recipeStore';
import { COOKED_NEVER, COOKED_NOT_LATELY } from '@/lib/constants';

const recipe = (over: Partial<Recipe> = {}): Recipe => ({
  id: 'r1', title: 'Pasta', description: '', ingredients: [], instructions: '',
  image_url: '', servings: 2, created_at: '2024-01-01T00:00:00Z', tags: [],
  is_favourite: false, nutrition: null, rating: null, notes: null,
  prep_time_mins: null, cook_time_mins: null, source_url: null, source_name: null,
  ...over,
} as Recipe);

const reset = () => {
  results.length = 0;
  calls.length = 0;
  channels.length = 0;
  useRecipeStore.getState().stopAllPolling();
  useRecipeStore.setState({ recipes: [], page: 0, hasMore: true, loading: false });
};

beforeEach(reset);
afterEach(() => { useRecipeStore.getState().stopAllPolling(); vi.useRealTimers(); });

describe('toggleFavourite', () => {
  it('flips the flag in local state after the write succeeds', async () => {
    useRecipeStore.setState({ recipes: [recipe({ is_favourite: false })] });
    queueResult(null);
    await useRecipeStore.getState().toggleFavourite(useRecipeStore.getState().recipes[0]);
    expect(useRecipeStore.getState().recipes[0].is_favourite).toBe(true);
  });

  it('leaves state untouched when the write fails', async () => {
    useRecipeStore.setState({ recipes: [recipe({ is_favourite: false })] });
    queueResult(null, { message: 'denied' });
    await expect(useRecipeStore.getState().toggleFavourite(useRecipeStore.getState().recipes[0])).rejects.toBeTruthy();
    expect(useRecipeStore.getState().recipes[0].is_favourite).toBe(false);
  });
});

describe('deleteRecipe', () => {
  // Through the server, which also removes the recipe's files: the browser
  // used to delete the row alone and every picture stayed in the bucket.
  const answer = (status: number, body: unknown) =>
    ({ ok: status < 400, status, json: async () => body }) as unknown as Response;

  it('asks the server to delete it, files and all, and removes only the target recipe', async () => {
    const { apiFetch } = await import('@/lib/api');
    vi.mocked(apiFetch).mockResolvedValueOnce(answer(200, { removedFiles: 2 }));
    useRecipeStore.setState({ recipes: [recipe({ id: 'a' }), recipe({ id: 'b' })] });
    await useRecipeStore.getState().deleteRecipe('a');
    expect(vi.mocked(apiFetch)).toHaveBeenCalledWith('/api/account?action=delete-recipe', expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ recipeId: 'a' }),
    }));
    expect(calls.filter((c) => c.table === 'recipes' && c.op === 'delete')).toEqual([]);
    expect(useRecipeStore.getState().recipes.map((r) => r.id)).toEqual(['b']);
  });

  it('keeps the recipe when the delete fails, with the server\'s words', async () => {
    const { apiFetch } = await import('@/lib/api');
    vi.mocked(apiFetch).mockResolvedValueOnce(answer(403, { error: 'Forbidden' }));
    useRecipeStore.setState({ recipes: [recipe({ id: 'a' })] });
    await expect(useRecipeStore.getState().deleteRecipe('a')).rejects.toThrow('Forbidden');
    expect(useRecipeStore.getState().recipes).toHaveLength(1);
  });

  it('a failure with no words of its own still says what failed', async () => {
    const { apiFetch } = await import('@/lib/api');
    vi.mocked(apiFetch).mockResolvedValueOnce({ ok: false, status: 502, json: async () => { throw new Error('not json'); } } as unknown as Response);
    useRecipeStore.setState({ recipes: [recipe({ id: 'a' })] });
    await expect(useRecipeStore.getState().deleteRecipe('a')).rejects.toThrow('Could not delete the recipe.');
    expect(useRecipeStore.getState().recipes).toHaveLength(1);
  });
});

describe('updateRecipe', () => {
  it('merges changes into the matching recipe only', async () => {
    useRecipeStore.setState({ recipes: [recipe({ id: 'a', title: 'Old' }), recipe({ id: 'b', title: 'Keep' })] });
    queueResult([{ id: 'a' }]); // the row the update actually touched
    await useRecipeStore.getState().updateRecipe('a', { title: 'New' });
    expect(useRecipeStore.getState().recipes.map((r) => r.title)).toEqual(['New', 'Keep']);
  });

  it('asks the database which rows it changed', () => {
    // Without .select() the response carries no row count, and an update RLS
    // refused is indistinguishable from one that succeeded.
    useRecipeStore.setState({ recipes: [recipe({ id: 'a' })] });
    queueResult([{ id: 'a' }]);
    return useRecipeStore.getState().updateRecipe('a', { title: 'New' }).then(() => {
      expect(calls.some((c) => c.table === 'recipes' && c.op === 'select')).toBe(true);
    });
  });

  it('rejects when the write changed nothing, instead of reporting success', async () => {
    // Rating a linked account's recipe: the policy refuses the update, Postgres
    // matches zero rows, and PostgREST returns no error. This used to resolve
    // happily and the optimistic merge below painted a change that was never
    // written — it looked saved until the next reload.
    useRecipeStore.setState({ recipes: [recipe({ id: 'a', title: 'Old' })] });
    queueResult([]);
    await expect(useRecipeStore.getState().updateRecipe('a', { title: 'New' })).rejects.toThrow(
      /belongs to someone else/,
    );
  });

  it('leaves the cached recipe untouched when the write changed nothing', async () => {
    useRecipeStore.setState({ recipes: [recipe({ id: 'a', title: 'Old' })] });
    queueResult([]);
    await useRecipeStore.getState().updateRecipe('a', { title: 'New' }).catch(() => {});
    expect(useRecipeStore.getState().recipes[0].title).toBe('Old');
  });
});

describe('startPolling', () => {
  it('marks the recipe as processing and clears it once tags and nutrition arrive', async () => {
    vi.useFakeTimers();
    useRecipeStore.setState({ recipes: [recipe({ id: 'r1' })] });
    useRecipeStore.getState().startPolling('r1');
    expect(useRecipeStore.getState().processingIds.has('r1')).toBe(true);

    queueResult({ id: 'r1', tags: ['Italian'], nutrition: { calories: 100 } });
    await vi.advanceTimersByTimeAsync(5000);

    expect(useRecipeStore.getState().processingIds.has('r1')).toBe(false);
    expect(useRecipeStore.getState().recipes[0].tags).toEqual(['Italian']);
  });

  it('keeps polling while the AI result is still incomplete', async () => {
    vi.useFakeTimers();
    useRecipeStore.setState({ recipes: [recipe({ id: 'r1' })] });
    useRecipeStore.getState().startPolling('r1');

    queueResult({ id: 'r1', tags: [], nutrition: null });
    await vi.advanceTimersByTimeAsync(5000);
    expect(useRecipeStore.getState().processingIds.has('r1')).toBe(true);
  });

  it('gives up after the 30s timeout so the spinner cannot hang forever', async () => {
    vi.useFakeTimers();
    useRecipeStore.setState({ recipes: [recipe({ id: 'r1' })] });
    useRecipeStore.getState().startPolling('r1');

    for (let elapsed = 0; elapsed <= 35000; elapsed += 5000) {
      queueResult({ id: 'r1', tags: [], nutrition: null });
      await vi.advanceTimersByTimeAsync(5000);
    }
    expect(useRecipeStore.getState().processingIds.has('r1')).toBe(false);
  });

  it('does not start a second interval for a recipe already being polled', () => {
    vi.useFakeTimers();
    useRecipeStore.getState().startPolling('r1');
    useRecipeStore.getState().startPolling('r1');
    expect(useRecipeStore.getState().pollingIntervals.size).toBe(1);
  });
});

/**
 * Realtime is the fast path; the poll is the net under it. Both have to be
 * able to finish the job alone, because the ways Realtime goes quiet — a table
 * missing from the publication, a blocked websocket, a lost event — all look
 * identical to "still processing" from the client.
 */
describe('startPolling: the Realtime fast path', () => {
  it('subscribes to updates for exactly that recipe', () => {
    vi.useFakeTimers();
    useRecipeStore.getState().startPolling('r1');

    expect(channels).toHaveLength(1);
    expect(channels[0].name).toBe('recipe-processing:r1');
    expect(channels[0].subscribed).toBe(true);
  });

  it('clears the spinner the moment the event lands, without waiting for a poll', async () => {
    vi.useFakeTimers();
    useRecipeStore.setState({ recipes: [recipe({ id: 'r1' })] });
    useRecipeStore.getState().startPolling('r1');
    expect(useRecipeStore.getState().processingIds.has('r1')).toBe(true);

    // No timer advanced at all: this is what Realtime buys.
    channels[0].handler?.({ new: { id: 'r1', tags: ['Italian'], nutrition: { calories: 100 } } });

    expect(useRecipeStore.getState().processingIds.has('r1')).toBe(false);
    expect(useRecipeStore.getState().recipes[0].tags).toEqual(['Italian']);
  });

  it('ignores an update that arrives before the AI pass has finished', () => {
    vi.useFakeTimers();
    useRecipeStore.setState({ recipes: [recipe({ id: 'r1' })] });
    useRecipeStore.getState().startPolling('r1');

    // Any other write to the row — a rename, a favourite — also fires here.
    channels[0].handler?.({ new: { id: 'r1', tags: [], nutrition: null } });

    expect(useRecipeStore.getState().processingIds.has('r1')).toBe(true);
  });

  it('tears the subscription down once it has fired', () => {
    vi.useFakeTimers();
    useRecipeStore.setState({ recipes: [recipe({ id: 'r1' })] });
    useRecipeStore.getState().startPolling('r1');

    channels[0].handler?.({ new: { id: 'r1', tags: ['x'], nutrition: {} } });

    expect(channels[0].removed).toBe(true);
    expect(useRecipeStore.getState().realtimeChannels.size).toBe(0);
    expect(useRecipeStore.getState().pollingIntervals.size).toBe(0);
  });

  it('still finishes through the poll when Realtime never delivers', async () => {
    // The publication is missing, or the socket is blocked: the channel
    // subscribes and then says nothing. This is the case the net exists for.
    vi.useFakeTimers();
    useRecipeStore.setState({ recipes: [recipe({ id: 'r1' })] });
    useRecipeStore.getState().startPolling('r1');

    queueResult({ id: 'r1', tags: ['Italian'], nutrition: { calories: 100 } });
    await vi.advanceTimersByTimeAsync(5000);

    expect(useRecipeStore.getState().processingIds.has('r1')).toBe(false);
    expect(channels[0].removed).toBe(true);
  });

  it('does not double-finish when both paths report the same recipe', async () => {
    vi.useFakeTimers();
    useRecipeStore.setState({ recipes: [recipe({ id: 'r1' })] });
    useRecipeStore.getState().startPolling('r1');

    channels[0].handler?.({ new: { id: 'r1', tags: ['Italian'], nutrition: { calories: 100 } } });
    // A poll already in flight resolves afterwards; finish() must no-op.
    queueResult({ id: 'r1', tags: ['Italian'], nutrition: { calories: 100 } });
    await vi.advanceTimersByTimeAsync(5000);

    expect(useRecipeStore.getState().processingIds.size).toBe(0);
    expect(useRecipeStore.getState().recipes[0].tags).toEqual(['Italian']);
  });

  it('starts one subscription per recipe, not one per call', () => {
    vi.useFakeTimers();
    useRecipeStore.getState().startPolling('r1');
    useRecipeStore.getState().startPolling('r1');
    expect(channels).toHaveLength(1);
  });
});

describe('stopAllPolling', () => {
  it('clears every interval and processing marker', () => {
    vi.useFakeTimers();
    useRecipeStore.getState().startPolling('a');
    useRecipeStore.getState().startPolling('b');
    useRecipeStore.getState().stopAllPolling();
    expect(useRecipeStore.getState().pollingIntervals.size).toBe(0);
    expect(useRecipeStore.getState().processingIds.size).toBe(0);
  });

  it('also closes the Realtime subscriptions, so they do not outlive the page', () => {
    vi.useFakeTimers();
    useRecipeStore.getState().startPolling('a');
    useRecipeStore.getState().startPolling('b');
    useRecipeStore.getState().stopAllPolling();

    expect(useRecipeStore.getState().realtimeChannels.size).toBe(0);
    expect(channels.every((c) => c.removed)).toBe(true);
  });
});

/**
 * The person chips in the vault. The store side of this was correct all along —
 * what broke it was App.tsx passing activeOwnerId to fetchRecipes while leaving
 * it out of the effect's dependency array, so choosing a person never refetched
 * and every recipe stayed on screen. That specific mistake is now a lint error;
 * these cover the query the store is expected to build.
 */
describe('filtering the vault by linked person', () => {
  it('narrows the query to one owner when a person is chosen', async () => {
    queueResult([recipe({ id: 'r1', user_id: 'partner' })]);
    await useRecipeStore.getState().fetchRecipes('', null, null, [], 'newest', 'partner');

    const ownerEq = calls.find(
      (c) => c.table === 'recipes' && c.op === 'eq' && c.args[0] === 'user_id',
    );
    expect(ownerEq?.args[1]).toBe('partner');
  });

  it('does not constrain the owner when no person is chosen', async () => {
    // "Everyone" must stay unfiltered: linked recipes arrive via RLS, so adding
    // a user_id filter here would hide the partner's recipes entirely.
    queueResult([recipe()]);
    await useRecipeStore.getState().fetchRecipes('', null, null, [], 'newest', null);

    const userIdFilters = calls.filter(
      (c) => c.table === 'recipes' && c.op === 'eq' && c.args[0] === 'user_id',
    );
    expect(userIdFilters).toEqual([]);
  });

  it('keeps the owner filter when loading the next page', async () => {
    // loadMore reads the cached filters rather than the arguments, so it is a
    // separate code path and can drift from fetchRecipes.
    queueResult([recipe({ user_id: 'partner' })]);
    await useRecipeStore.getState().fetchRecipes('', null, null, [], 'newest', 'partner');
    calls.length = 0;

    queueResult([recipe({ id: 'r2', user_id: 'partner' })]);
    await useRecipeStore.getState().loadMore();

    const ownerEq = calls.find(
      (c) => c.table === 'recipes' && c.op === 'eq' && c.args[0] === 'user_id',
    );
    expect(ownerEq?.args[1]).toBe('partner');
  });
});

describe('originals hidden beside an adopted copy', () => {
  it('counts only copies the signed-in person made, not a linked account\'s', async () => {
    // A partner adopting one of *your* recipes used to hide your original
    // from your own vault: RLS returns their copies too.
    const { supabase } = await import('@/lib/supabase');
    const client = supabase as unknown as { auth?: unknown };
    client.auth = { getSession: async () => ({ data: { session: { user: { id: 'me' } } } }) };
    try {
      queueResult([{ copied_from_recipe_id: 'original-1' }]);
      queueResult([recipe()]);
      await useRecipeStore.getState().fetchRecipes('', null, null, [], 'newest', null);

      const lookup = calls.findIndex((c) => c.table === 'recipes' && c.op === 'select' && c.payload === 'copied_from_recipe_id');
      expect(lookup).toBeGreaterThanOrEqual(0);
      expect(calls[lookup + 1]).toMatchObject({ op: 'eq', args: ['user_id', 'me'] });
      expect(calls.some((c) => c.op === 'not' && c.args[0] === 'id' && c.args[2] === '(original-1)')).toBe(true);
    } finally {
      delete client.auth;
    }
  });
});

/**
 * The search field. Each typed word is asked for anywhere in search_text
 * (migration 0076), on the first page and on the next: with full-text search
 * two words were a syntax error the store swallowed, and the list kept the
 * previous result.
 */
describe('vault search', () => {
  const ilikes = () => calls.filter((c) => c.table === 'recipes' && c.op === 'ilike').map((c) => c.args);

  beforeEach(() => {
    calls.length = 0;
    results.length = 0;
    useRecipeStore.setState({ recipes: [], loadError: false });
  });

  it('asks for every word, each anywhere in the text', async () => {
    queueResult([]);
    await useRecipeStore.getState().fetchRecipes('Kartoffel Suppe');
    expect(ilikes()).toEqual([['search_text', '%kartoffel%'], ['search_text', '%suppe%']]);
    expect(calls.some((c) => c.op === 'textSearch')).toBe(false);
  });

  it('adds no condition for an empty search', async () => {
    queueResult([]);
    await useRecipeStore.getState().fetchRecipes('   ');
    expect(ilikes()).toEqual([]);
  });

  it('searches the next page the same way', async () => {
    queueResult([]);
    await useRecipeStore.getState().fetchRecipes('Kartoffel Suppe');
    calls.length = 0;
    queueResult([]);
    await useRecipeStore.getState().loadMore();
    expect(ilikes()).toEqual([['search_text', '%kartoffel%'], ['search_text', '%suppe%']]);
  });

  it('says when the list could not be loaded, and clears that on the next success', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    useRecipeStore.setState({ recipes: [{ id: 'kept' } as Recipe] });
    queueResult(null, { message: 'column recipes.search_text does not exist' });
    await useRecipeStore.getState().fetchRecipes('suppe');
    expect(useRecipeStore.getState().loadError).toBe(true);
    expect(useRecipeStore.getState().loading).toBe(false);
    // What was loaded before is still there for the planner and an open recipe.
    expect(useRecipeStore.getState().recipes).toHaveLength(1);

    queueResult([]);
    await useRecipeStore.getState().fetchRecipes('');
    expect(useRecipeStore.getState().loadError).toBe(false);
    warn.mockRestore();
  });

  it('shows the newest search, even when an older one answers last', async () => {
    // Two searches in flight; the first one's answer is held back until the
    // second has been shown.
    let release!: () => void;
    results.push({ data: [{ id: 'old' }], error: null, wait: new Promise<void>((r) => { release = r; }) });
    queueResult([{ id: 'new' }]);
    const first = useRecipeStore.getState().fetchRecipes('ka');
    const second = useRecipeStore.getState().fetchRecipes('kartoffel');
    await second;
    release();
    await first;
    expect(useRecipeStore.getState().recipes.map((r) => r.id)).toEqual(['new']);
    expect(useRecipeStore.getState().loading).toBe(false);
  });
});

/**
 * Generate rebuilds what it made, not the whole list (migration 0077): it used
 * to delete every row first, taking the person's own items with it.
 */
describe('shopping list', () => {
  const tomorrow = () => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return d.toISOString().slice(0, 10);
  };
  const plan = () => [{
    id: 'm1', date: tomorrow(), meal_type: 'dinner', recipe_id: 'r1',
    recipe: { ingredients: [{ amount: '2', name: 'onions', details: '' }] },
  }] as never;

  beforeEach(async () => {
    calls.length = 0;
    results.length = 0;
    useRecipeStore.setState({ shoppingList: [] });
    const { apiFetch } = await import('@/lib/api');
    vi.mocked(apiFetch).mockResolvedValue({
      ok: true,
      json: async () => ({ list: [{ category: 'Produce', items: ['2 onions'] }] }),
    } as never);
  });

  it('deletes only the generated rows and marks the new ones as generated', async () => {
    queueResult(null); // delete
    queueResult(null); // insert
    queueResult([
      { id: 'own', item: 'coffee', category: null, is_checked: false, from_plan: false },
      { id: 'gen', item: '2 onions', category: 'Produce', is_checked: false, from_plan: true },
    ]); // the list read back
    await useRecipeStore.getState().generateShoppingList(plan(), 'user-1');

    const list = calls.filter((c) => c.table === 'shopping_list');
    const del = list.findIndex((c) => c.op === 'delete');
    // The delete is narrowed to this person's generated rows before it runs.
    expect(list.slice(del + 1, del + 3).map((c) => c.args)).toEqual([['user_id', 'user-1'], ['from_plan', true]]);
    const insert = list.find((c) => c.op === 'insert');
    expect(insert?.payload).toEqual([
      { category: 'Produce', item: '2 onions', is_checked: false, from_plan: true, in_pantry: false, user_id: 'user-1' },
    ]);
    expect(useRecipeStore.getState().shoppingList.map((i) => i.id)).toEqual(['own', 'gen']);
  });

  it('adds a typed item as the person\'s own, so Generate leaves it', async () => {
    queueResult({ id: 'own', item: 'coffee', category: null, is_checked: false, from_plan: false });
    await useRecipeStore.getState().addShoppingItem('coffee', 'user-1');
    const insert = calls.find((c) => c.table === 'shopping_list' && c.op === 'insert');
    expect(insert?.payload).toEqual({ user_id: 'user-1', item: 'coffee', category: null, is_checked: false, from_plan: false });
    expect(useRecipeStore.getState().shoppingList.map((i) => i.item)).toEqual(['coffee']);
  });
});

describe('the viewer\'s painting', () => {
  const selects = () => calls.filter((c) => c.table === 'recipes' && c.op === 'select').map((c) => c.args[0]);

  it('asks for the two computed fields with every list read', async () => {
    queueResult([recipe()]);
    await useRecipeStore.getState().fetchRecipes('', null, null, [], 'newest', null);
    expect(selects()[0]).toBe('*, painting, painting_over_photo, cover_photo, last_cooked, cooked_count');
  });

  it('asks again without them when the database does not have them yet, and still shows the list', async () => {
    queueResult(null, { code: '42703', message: 'column recipes.painting does not exist' });
    queueResult(null, { code: '42703', message: 'column recipes.painting does not exist' });
    queueResult([recipe({ id: 'r1' })]);
    await useRecipeStore.getState().fetchRecipes('', null, null, [], 'newest', null);
    expect(selects()).toEqual(['*, painting, painting_over_photo, cover_photo, last_cooked, cooked_count', '*, painting, painting_over_photo, cover_photo', '*']);
    expect(useRecipeStore.getState().recipes.map((r) => r.id)).toEqual(['r1']);
    expect(useRecipeStore.getState().loadError).toBe(false);
  });

  it('does the same when loading the next page', async () => {
    useRecipeStore.setState({ recipes: [recipe({ id: 'r1' })], page: 0 });
    queueResult(null, { code: '42703', message: 'column recipes.painting does not exist' });
    queueResult(null, { code: '42703', message: 'column recipes.painting does not exist' });
    queueResult([recipe({ id: 'r2' })]);
    await useRecipeStore.getState().loadMore();
    expect(selects()).toEqual(['*, painting, painting_over_photo, cover_photo, last_cooked, cooked_count', '*, painting, painting_over_photo, cover_photo', '*']);
    expect(useRecipeStore.getState().recipes.map((r) => r.id)).toEqual(['r1', 'r2']);
  });

  it('does not retry for an unrelated error', async () => {
    queueResult(null, { code: '42P01', message: 'relation does not exist' });
    await useRecipeStore.getState().fetchRecipes('', null, null, [], 'newest', null);
    expect(selects()).toHaveLength(1);
    expect(useRecipeStore.getState().loadError).toBe(true);
  });

  it('mergeRecipe gives the list the viewer\'s cover photo', () => {
    useRecipeStore.setState({ recipes: [recipe({ id: 'r1', image_url: 'owner.jpg' })] });
    useRecipeStore.getState().mergeRecipe('r1', { cover_photo: 'mine.jpg' });
    expect(useRecipeStore.getState().recipes[0].cover_photo).toBe('mine.jpg');
  });

  it('a realtime row leaves the viewer\'s cover photo alone', () => {
    vi.useFakeTimers();
    useRecipeStore.setState({ recipes: [recipe({ id: 'r1', cover_photo: 'mine.jpg' })] });
    useRecipeStore.getState().startPolling('r1');
    channels[channels.length - 1].handler?.({ new: { id: 'r1', tags: ['Italian'], nutrition: { calories: 1 }, cover_photo: null } });
    expect(useRecipeStore.getState().recipes[0].cover_photo).toBe('mine.jpg');
  });

  it('a realtime row, which has no computed fields, leaves the painting alone', () => {
    vi.useFakeTimers();
    useRecipeStore.setState({ recipes: [recipe({ id: 'r1', painting: 'v.png', painting_over_photo: true })] });
    useRecipeStore.getState().startPolling('r1');
    channels[channels.length - 1].handler?.({ new: { id: 'r1', tags: ['Italian'], nutrition: { calories: 1 }, painting: null, painting_over_photo: null } });
    const row = useRecipeStore.getState().recipes[0];
    expect(row.tags).toEqual(['Italian']);
    expect(row.painting).toBe('v.png');
    expect(row.painting_over_photo).toBe(true);
  });

  it('the planner\'s embedded recipe carries the painting, and retries plain while the fields are missing', async () => {
    queueResult(null, { code: '42703', message: 'column recipes_1.painting does not exist' });
    queueResult([{ id: 'm1', recipe: recipe() }]);
    await useRecipeStore.getState().fetchMealPlans();
    const asked = calls.filter((c) => c.table === 'meal_plan' && c.op === 'select').map((c) => c.args[0]);
    expect(asked).toEqual(['*, recipe:recipes(*, painting, painting_over_photo, cover_photo)', '*, recipe:recipes(*)']);
    expect(useRecipeStore.getState().mealPlans).toHaveLength(1);
  });
});

describe('the recipes shown in another style', () => {
  it('compares the style rows with the person\'s own style, and again when that style changes', async () => {
    queueResult([{ recipe_id: 'a', style: 'baroque' }, { recipe_id: 'b', style: 'cubism' }]);
    await useRecipeStore.getState().syncPictureStyle('u1', 'cezanne');
    expect(useRecipeStore.getState().otherStyleIds).toEqual(['a', 'b']);

    // Saving Cubism as the own style: b now shows the person's own, with the rows read again after.
    queueResult([{ recipe_id: 'a', style: 'baroque' }, { recipe_id: 'b', style: 'cubism' }]);
    await useRecipeStore.getState().syncPictureStyle('u1', 'cubism');
    expect(useRecipeStore.getState().otherStyleIds).toEqual(['a']);
  });

  it('reads the rows again after a style was written or cleared, and forgets them with the person', async () => {
    queueResult([{ recipe_id: 'a', style: 'baroque' }]);
    await useRecipeStore.getState().syncPictureStyle('u1', 'cezanne');
    queueResult([]);
    await useRecipeStore.getState().reloadStyleChoices();
    expect(useRecipeStore.getState().otherStyleIds).toEqual([]);
    await useRecipeStore.getState().syncPictureStyle(null, 'cezanne');
    expect(useRecipeStore.getState().styleChoicesReady).toBe(false);
  });

  it('shows nobody after a failed read rather than a wrong list', async () => {
    queueResult(null, { message: 'down' });
    await useRecipeStore.getState().syncPictureStyle('u1', 'cezanne');
    expect(useRecipeStore.getState().otherStyleIds).toEqual([]);
  });
});

/**
 * A new recipe without a picture gets one from the picture search. Since 0096
 * every cover is one of the recipe's photos, so the search's picture is added
 * to them as stock, beside becoming the cover.
 */
describe('the picture search after saving', () => {
  const payload = { title: 'Pasta', description: '', ingredients: [], instructions: 'Boil.', image_url: '', servings: 2 } as never;
  const answerWith = async (imageUrl: string) => {
    const { apiFetch } = await import('@/lib/api');
    vi.mocked(apiFetch).mockImplementation(async (url) =>
      ({ ok: true, json: async () => (url === '/api/find-image' ? { imageUrl } : {}) }) as unknown as Response);
    return vi.mocked(apiFetch);
  };

  afterEach(async () => {
    const { apiFetch } = await import('@/lib/api');
    vi.mocked(apiFetch).mockReset().mockResolvedValue({ json: async () => ({ imageUrl: '' }) } as unknown as Response);
  });

  it('makes the address the cover and one of the recipe\'s photos', async () => {
    await answerWith('https://images.unsplash.com/photo-1');
    queueResult({ id: 'new-1', user_id: 'u1', title: 'Pasta', image_url: '' }); // the insert
    expect(await useRecipeStore.getState().saveRecipe(payload, 'u1')).toBe('new-1');

    await vi.waitFor(() => expect(calls.some((c) => c.table === 'recipe_images' && c.op === 'insert')).toBe(true));
    const update = calls.find((c) => c.table === 'recipes' && c.op === 'update');
    expect(update?.payload).toEqual({ image_url: 'https://images.unsplash.com/photo-1' });
    const gallery = calls.filter((c) => c.table === 'recipe_images');
    // Read first by recipe and address, then written once.
    expect(gallery.filter((c) => c.op === 'eq').map((c) => c.args)).toEqual([['recipe_id', 'new-1'], ['url', 'https://images.unsplash.com/photo-1']]);
    expect(gallery.filter((c) => c.op === 'insert').map((c) => c.payload)).toEqual([{
      recipe_id: 'new-1', user_id: 'u1', url: 'https://images.unsplash.com/photo-1', storage_path: null, source: 'stock', sort_order: 0,
    }]);
    expect(useRecipeStore.getState().recipes[0].image_url).toBe('https://images.unsplash.com/photo-1');
  });

  it('adds no photo when the cover could not be written', async () => {
    await answerWith('https://images.unsplash.com/photo-1');
    queueResult({ id: 'new-1', user_id: 'u1', title: 'Pasta', image_url: '' }); // the insert
    queueResult(null, { message: 'denied' }); // the cover
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await useRecipeStore.getState().saveRecipe(payload, 'u1');
    await vi.waitFor(() => expect(warn).toHaveBeenCalledWith({ message: 'denied' }));
    expect(calls.filter((c) => c.table === 'recipe_images')).toEqual([]);
    warn.mockRestore();
  });

  it('adds no photo when the search finds none', async () => {
    const apiFetch = await answerWith('');
    queueResult({ id: 'new-1', user_id: 'u1', title: 'Pasta', image_url: '' });
    await useRecipeStore.getState().saveRecipe(payload, 'u1');
    await vi.waitFor(() => expect(apiFetch).toHaveBeenCalledWith('/api/find-image', expect.anything()));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(calls.filter((c) => c.table === 'recipe_images')).toEqual([]);
    expect(calls.some((c) => c.table === 'recipes' && c.op === 'update')).toBe(false);
  });
});

/**
 * Cooked history (migration 0097): the list reads the reader's last_cooked and
 * cooked_count, filters on them in the database and sorts by them.
 */
describe('cooked history in the list', () => {
  const ops = (op: string) => calls.filter((c) => c.table === 'recipes' && c.op === op).map((c) => c.args);

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 19, 12, 0));
  });

  it('names the cooked fields in the list read', async () => {
    queueResult([]);
    await useRecipeStore.getState().fetchRecipes('');
    expect(ops('select')[0][0]).toBe('*, painting, painting_over_photo, cover_photo, last_cooked, cooked_count');
  });

  it('"Never" asks for recipes with no day', async () => {
    queueResult([]);
    await useRecipeStore.getState().fetchRecipes('', [COOKED_NEVER]);
    expect(ops('is')).toContainEqual(['last_cooked', null]);
  });

  it('"Not for a while" asks for none, or none in the last 60 days', async () => {
    queueResult([]);
    await useRecipeStore.getState().fetchRecipes('', [COOKED_NOT_LATELY, 'Vegetarian']);
    expect(ops('or')).toEqual([['last_cooked.is.null,last_cooked.lt.2026-10-20']]);
    expect(ops('contains')).toEqual([['tags', ['Vegetarian']]]);
  });

  it('sorts by the last day, never cooked last, then newest, on every page', async () => {
    queueResult([]);
    await useRecipeStore.getState().fetchRecipes('', [], null, [], 'cooked');
    const first = ops('order');
    expect(first).toEqual([
      ['last_cooked', { ascending: false, nullsFirst: false }],
      ['created_at', { ascending: false }],
      ['id'],
    ]);
    calls.length = 0;
    queueResult([]);
    await useRecipeStore.getState().loadMore();
    expect(ops('order')).toEqual(first);
  });

  it('before the migration, loads the list without the cooked filter and sort', async () => {
    queueResult(null, { message: 'column recipes.last_cooked does not exist' });
    queueResult([{ id: 'r1' }]);
    await useRecipeStore.getState().fetchRecipes('', [COOKED_NEVER], null, [], 'cooked');
    expect(useRecipeStore.getState().recipes.map((r) => r.id)).toEqual(['r1']);
    const second = calls.slice(calls.findLastIndex((c) => c.op === 'select'));
    expect(second.find((c) => c.op === 'select')?.args[0]).toBe('*, painting, painting_over_photo, cover_photo');
    expect(second.some((c) => c.op === 'is' && c.args[0] === 'last_cooked')).toBe(false);
    expect(second.filter((c) => c.op === 'order').map((c) => c.args[0])).toEqual(['created_at', 'id']);
  });

  it('a realtime row keeps the reader\'s cooked fields', () => {
    useRecipeStore.setState({ recipes: [recipe({ id: 'r1', last_cooked: '2026-12-01', cooked_count: 3 })] });
    useRecipeStore.getState().mergeRecipe('r1', { last_cooked: '2026-12-19', cooked_count: 4 });
    expect(useRecipeStore.getState().recipes[0]).toMatchObject({ last_cooked: '2026-12-19', cooked_count: 4 });
  });
});

describe('a planned dish carries its recipe, and follows it', () => {
  const plan = (id: string, r: Recipe) => ({ id, date: '2026-12-30', meal_type: 'Dinner', recipe_id: r.id, recipe: r }) as unknown as import('@/types').MealPlan;
  const planned = () => useRecipeStore.getState().mealPlans[0].recipe!;

  beforeEach(() => {
    useRecipeStore.setState({
      recipes: [recipe({ id: 'a', title: 'Old' }), recipe({ id: 'b' })],
      mealPlans: [plan('p1', recipe({ id: 'a', title: 'Old' })), plan('p2', recipe({ id: 'b' }))],
    });
  });

  // Opened from the planner, the old copy filled the editor, and saving it
  // wrote the old text over the newer one.
  it('shows an edited recipe as it was saved', async () => {
    queueResult(null);
    await useRecipeStore.getState().saveRecipe({ title: 'New' } as never, 'u1', 'a');
    expect(planned().title).toBe('New');
    expect(useRecipeStore.getState().mealPlans[1].recipe!.title).toBe('Pasta');
  });

  it('takes any other change to the recipe too', async () => {
    queueResult([{ id: 'a' }]);
    await useRecipeStore.getState().updateRecipe('a', { notes: 'More salt' });
    expect(planned().notes).toBe('More salt');
    queueResult(null);
    await useRecipeStore.getState().toggleFavourite(useRecipeStore.getState().recipes[0]);
    expect(planned().is_favourite).toBe(true);
  });

  it('leaves the plan with a deleted recipe, as in the database', async () => {
    const { apiFetch } = await import('@/lib/api');
    vi.mocked(apiFetch).mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({}) } as unknown as Response);
    await useRecipeStore.getState().deleteRecipe('a');
    expect(useRecipeStore.getState().mealPlans.map((m) => m.id)).toEqual(['p2']);
  });
});

describe('a new picture chosen in the editor', () => {
  const seen = () => useRecipeStore.getState().recipes[0];
  beforeEach(() => useRecipeStore.setState({
    recipes: [recipe({ id: 'a', image_url: 'https://x/old.jpg', painting: 'https://x/p.jpg', painting_over_photo: true })],
  }));

  it('is what the owner sees from then on, as with Use as cover', async () => {
    queueResult(null);
    queueResult([{ recipe_id: 'a' }]);
    await useRecipeStore.getState().saveRecipe({ image_url: 'https://x/new.jpg', cover_shows_dish: true } as never, 'u1', 'a');
    expect(calls.find((c) => c.table === 'recipe_picture_choices' && c.op === 'upsert')?.args).toEqual([
      { user_id: 'u1', recipe_id: 'a', painting_over_photo: false, photo_url: null }, { onConflict: 'user_id,recipe_id' },
    ]);
    expect(seen()).toMatchObject({ image_url: 'https://x/new.jpg', painting_over_photo: false, cover_photo: null });
  });

  it('leaves the choice alone when the picture stayed', async () => {
    queueResult(null);
    await useRecipeStore.getState().saveRecipe({ title: 'New' } as never, 'u1', 'a');
    expect(calls.some((c) => c.table === 'recipe_picture_choices')).toBe(false);
    expect(seen().painting_over_photo).toBe(true);
  });

  it('keeps the save when the choice cannot be written', async () => {
    queueResult(null);
    queueResult(null, { message: 'denied' });
    expect(await useRecipeStore.getState().saveRecipe({ image_url: 'https://x/new.jpg', cover_shows_dish: true } as never, 'u1', 'a')).toBe('a');
    expect(seen()).toMatchObject({ image_url: 'https://x/new.jpg', painting_over_photo: true });
  });
});

describe('loadMore', () => {
  const rows = (from: number, n: number) => Array.from({ length: n }, (_, i) => recipe({ id: `r${from + i}` }));

  it('drops a page that arrives after a newer search or filter', async () => {
    useRecipeStore.setState({ recipes: rows(0, 24), page: 0, hasMore: true });
    let release = () => {};
    results.push({ data: rows(24, 24), error: null, wait: new Promise<void>((r) => { release = r; }) });
    const late = useRecipeStore.getState().loadMore();
    await vi.waitFor(() => expect(calls.some((c) => c.op === 'range')).toBe(true));
    queueResult([recipe({ id: 'veg' })]);
    await useRecipeStore.getState().fetchRecipes('', ['Vegetarian']);
    release();
    await late;
    expect(useRecipeStore.getState().recipes.map((r) => r.id)).toEqual(['veg']);
    expect(useRecipeStore.getState().page).toBe(0);
  });

  it('adds to the list as it is now, and shows no recipe twice', async () => {
    useRecipeStore.setState({ recipes: rows(0, 24), page: 0, hasMore: true });
    let release = () => {};
    results.push({ data: [recipe({ id: 'r23' }), recipe({ id: 'r24' })], error: null, wait: new Promise<void>((r) => { release = r; }) });
    const loading = useRecipeStore.getState().loadMore();
    await vi.waitFor(() => expect(calls.some((c) => c.op === 'range')).toBe(true));
    useRecipeStore.getState().mergeRecipe('r0', { is_favourite: true });
    release();
    await loading;
    const list = useRecipeStore.getState().recipes;
    expect(list).toHaveLength(25);
    expect(list[0].is_favourite).toBe(true);
    expect(list.filter((r) => r.id === 'r23')).toHaveLength(1);
  });

  it('starts where the list ends after a recipe was deleted, so none is skipped', async () => {
    useRecipeStore.setState({ recipes: rows(1, 23), page: 0, hasMore: true });
    queueResult([]);
    await useRecipeStore.getState().loadMore();
    expect(calls.find((c) => c.op === 'range')?.args).toEqual([23, 46]);
  });

  it('sorts by the id last, so equal values keep one order across pages', async () => {
    for (const sort of ['newest', 'oldest', 'a-z', 'z-a', 'rating', 'favourites', 'cooked']) {
      calls.length = 0;
      queueResult([]);
      await useRecipeStore.getState().fetchRecipes('', null, null, [], sort);
      expect(calls.filter((c) => c.op === 'order').at(-1)?.payload).toBe('id');
    }
  });
});
