import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';

function createResponse() {
  const res = {
    statusCode: 200,
    body: undefined as unknown,
    headers: {} as Record<string, string>,
    setHeader: vi.fn((key: string, value: string) => { res.headers[key] = value; }),
    status: vi.fn((code: number) => { res.statusCode = code; return res; }),
    json: vi.fn((body: unknown) => { res.body = body; return res; }),
    end: vi.fn(() => res),
  };
  return res as unknown as VercelResponse & typeof res;
}

type Result = { data?: unknown; error?: unknown; count?: number };
/** One query as the handler built it: table, first verb, then every filter. */
interface Call { table: string; verb: string; payload?: unknown; steps: [string, unknown[]][] }

/**
 * A stand-in for the Supabase client that records each query's chain and
 * answers it from `answer`. The tests then check *which* filters were used:
 * for this endpoint, the bug was a missing one.
 */
function fakeSupabase(answer: (call: Call) => Result) {
  const calls: Call[] = [];
  const query = (call: Call) => {
    const chain: Record<string, unknown> = {};
    const settle = () => Promise.resolve({ data: null, error: null, ...answer(call) });
    for (const method of ['eq', 'gte', 'select', 'in', 'not', 'order', 'limit']) {
      chain[method] = (...args: unknown[]) => { call.steps.push([method, args]); return chain; };
    }
    chain.single = () => settle();
    chain.maybeSingle = () => settle();
    chain.then = (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) => settle().then(resolve, reject);
    return chain;
  };
  const supabase = {
    from: vi.fn((table: string) => {
      const start = (verb: string) => (payload?: unknown, ...rest: unknown[]) => {
        const call: Call = { table, verb, payload, steps: [] };
        if (verb === 'select') call.steps.push(['select', [payload, ...rest]]);
        calls.push(call);
        return query(call);
      };
      return { select: start('select'), insert: start('insert'), update: start('update'), upsert: start('upsert'), delete: start('delete') };
    }),
    // Whose name the send form shows after an accepted share (0090).
    auth: {
      admin: {
        getUserById: async (id: string) => ({ data: { user: { id, user_metadata: NAMES[id] ?? {} } }, error: null }),
      },
    },
  };
  return { supabase, calls };
}

const NAMES: Record<string, Record<string, string>> = { 'sender-1': { full_name: 'Sina Sender' }, 'me-1': { full_name: 'Mo Me' } };

const has = (call: Call, method: string, ...args: unknown[]) =>
  call.steps.some(([m, a]) => m === method && args.every((arg, i) => a[i] === arg));

const SHARE = {
  id: '11111111-1111-4111-8111-111111111111',
  recipe_id: '22222222-2222-4222-8222-222222222222',
  sender_id: 'sender-1',
  sender_email: 'sender@example.com',
  recipient_email: 'me@example.com',
  status: 'pending',
};
const ORIGINAL = { id: SHARE.recipe_id, user_id: 'sender-1', title: 'Soup', ingredients: [], instructions: 'stir' };

const ME = { id: 'me-1', email: 'me@example.com', emailConfirmed: true };

const copyPicturesMock = vi.fn().mockResolvedValue(undefined);
const copyGalleryMock = vi.fn().mockResolvedValue(undefined);

async function loadHandler(
  user: { id: string; email: string | null; emailConfirmed?: boolean } | null,
  answer: (call: Call) => Result,
  acceptCollection?: (...args: unknown[]) => Promise<unknown>,
) {
  vi.resetModules();
  const fake = fakeSupabase(answer);
  vi.doMock('./_lib/supabase.js', () => ({
    getServerSupabase: () => fake.supabase,
    getAuthenticatedUser: vi.fn().mockResolvedValue(user),
  }));
  vi.doMock('./_lib/sentry.js', () => ({ captureException: vi.fn() }));
  vi.doMock('./_lib/pictureCopies.js', () => ({ copyPictures: copyPicturesMock, copyGallery: copyGalleryMock }));
  if (acceptCollection) {
    const real = await vi.importActual<typeof import('./_lib/collectionShare')>('./_lib/collectionShare');
    vi.doMock('./_lib/collectionShare.js', () => ({ ...real, acceptCollectionShare: acceptCollection }));
  } else {
    vi.doUnmock('./_lib/collectionShare.js');
  }
  const mod = await import('./share');
  return { handler: mod.default, calls: fake.calls, DAILY_SHARE_LIMIT: mod.DAILY_SHARE_LIMIT };
}

const post = (body: unknown, auth = true) => ({ method: 'POST', headers: auth ? { authorization: 'Bearer token' } : {}, body }) as VercelRequest;

describe('/api/share — send', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.stubEnv('VITE_SUPABASE_URL', 'https://proj.supabase.co');
  });

  const send = { action: 'send', recipeId: '550e8400-e29b-41d4-a716-446655440000', recipientEmail: 'friend@example.com' };

  it('rejects forged identity fields when no bearer user exists', async () => {
    const { handler } = await loadHandler(null, () => ({}));
    const res = createResponse();
    await handler(post({ ...send, senderUserId: '00000000-0000-0000-0000-000000000999', senderEmail: 'forged@example.com' }, false), res);
    expect(res.statusCode).toBe(401);
  });

  it('uses the bearer user, not forged body identity, for recipe ownership', async () => {
    const { handler } = await loadHandler({ id: 'real-user', email: 'real@example.com' }, (call) =>
      call.table === 'recipes' ? { data: { id: 'recipe-1', title: 'Recipe', user_id: 'other-user' } } : {});
    const res = createResponse();
    await handler(post({ ...send, senderUserId: 'other-user', senderEmail: 'forged@example.com' }), res);
    expect(res.statusCode).toBe(403);
    expect(res.body).toEqual({ error: 'You do not own this recipe.' });
  });

  it('refuses once the day\'s sending allowance is used', async () => {
    const { handler, calls, DAILY_SHARE_LIMIT } = await loadHandler(ME, (call) => {
      if (call.table === 'recipes') return { data: { id: 'recipe-1', title: 'Recipe', user_id: ME.id } };
      if (call.table === 'recipe_shares' && call.verb === 'select') return { count: DAILY_SHARE_LIMIT };
      return {};
    });
    const res = createResponse();
    await handler(post(send), res);
    expect(res.statusCode).toBe(429);
    expect(calls.some((c) => c.verb === 'insert')).toBe(false);
    const counted = calls.find((c) => c.table === 'recipe_shares' && c.verb === 'select')!;
    expect(has(counted, 'eq', 'sender_id', ME.id)).toBe(true);
  });

  it.each([
    ['one of our own photos', 'https://proj.supabase.co/storage/v1/object/public/recipe-images/a.jpg', 'https://proj.supabase.co/storage/v1/object/public/recipe-images/a.jpg'],
    ['a picture anywhere else, which could be a tracking pixel', 'https://tracker.example/pixel.gif', null],
  ])('sends %s as the preview', async (_what, imageUrl, expected) => {
    const { handler, calls } = await loadHandler(ME, (call) => {
      if (call.table === 'recipes') return { data: { id: 'recipe-1', title: 'Recipe', image_url: imageUrl, user_id: ME.id } };
      if (call.table === 'recipe_shares' && call.verb === 'select') return { count: 0, data: null };
      return {};
    });
    const res = createResponse();
    await handler(post(send), res);
    expect(res.statusCode).toBe(200);
    const inserted = calls.find((c) => c.table === 'recipe_shares' && c.verb === 'insert')!;
    expect((inserted.payload as { recipe_image_url: unknown }).recipe_image_url).toBe(expected);
  });
});

describe('/api/share — accept', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  const accept = { action: 'accept', shareId: SHARE.id };

  it('claims the share in one update, only while it is pending and addressed to the caller', async () => {
    const { handler, calls } = await loadHandler(ME, (call) => {
      if (call.table === 'recipe_shares' && call.verb === 'update') return { data: SHARE };
      if (call.table === 'recipes' && call.verb === 'select') return { data: ORIGINAL };
      if (call.table === 'recipes' && call.verb === 'insert') return { data: { id: 'copy-1' } };
      return { data: [] };
    });
    const res = createResponse();
    await handler(post(accept), res);

    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ ok: true, newRecipeId: 'copy-1' });
    const claim = calls.find((c) => c.table === 'recipe_shares' && c.verb === 'update')!;
    expect(claim.payload).toEqual({ status: 'accepted' });
    expect(has(claim, 'eq', 'id', SHARE.id)).toBe(true);
    expect(has(claim, 'eq', 'recipient_email', ME.email)).toBe(true);
    expect(has(claim, 'eq', 'status', 'pending')).toBe(true);
    // The claim comes first: nothing is copied before it.
    expect(calls.indexOf(claim)).toBeLessThan(calls.findIndex((c) => c.table === 'recipes'));
  });

  it('opens the copy in the language the sender reads it in, and in the original when they read that', async () => {
    const copyOf = async (original: Record<string, unknown>) => {
      const { handler, calls } = await loadHandler(ME, (call) => {
        if (call.table === 'recipe_shares' && call.verb === 'update') return { data: SHARE };
        if (call.table === 'recipes' && call.verb === 'select') return { data: original };
        if (call.table === 'recipes' && call.verb === 'insert') return { data: { id: 'copy-1' } };
        return { data: [] };
      });
      const res = createResponse();
      await handler(post(accept), res);
      expect(res.statusCode).toBe(200);
      return calls.find((c) => c.table === 'recipes' && c.verb === 'insert')!.payload as Record<string, unknown>;
    };

    expect((await copyOf({ ...ORIGINAL, original_language: 'en', preferred_language: 'de' })).preferred_language).toBe('de');
    expect((await copyOf({ ...ORIGINAL, original_language: 'en', preferred_language: null })).preferred_language ?? null).toBeNull();
  });

  it('takes the embedding along, or the copy is never suggested', async () => {
    const { handler, calls } = await loadHandler(ME, (call) => {
      if (call.table === 'recipe_shares') return { data: [SHARE] };
      if (call.table === 'recipes') return { data: call.verb === 'insert' ? { id: 'copy-1' } : { ...ORIGINAL, embedding: '[0.1,0.2]' } };
      return {};
    });
    await handler(post({ action: 'accept', shareId: SHARE.id }), createResponse());
    expect(calls.find((c) => c.table === 'recipes' && c.verb === 'insert')!.payload).toMatchObject({ embedding: '[0.1,0.2]' });
  });

  it('copies the scenes and pictures to the copy, once, as the sender\'s recipe and the accepting person\'s', async () => {
    copyPicturesMock.mockClear();
    const { handler } = await loadHandler(ME, (call) => {
      if (call.table === 'recipe_shares' && call.verb === 'update') return { data: SHARE };
      if (call.table === 'recipes' && call.verb === 'select') return { data: ORIGINAL };
      if (call.table === 'recipes' && call.verb === 'insert') return { data: { id: 'copy-1' } };
      return { data: [] };
    });
    const res = createResponse();
    await handler(post(accept), res);
    expect(res.statusCode).toBe(200);
    expect(copyPicturesMock).toHaveBeenCalledTimes(1);
    expect(copyPicturesMock).toHaveBeenCalledWith(expect.anything(), {
      fromRecipeId: SHARE.recipe_id, toRecipeId: 'copy-1', ownerOfCopy: ME.id, originalOwner: SHARE.sender_id,
    });
  });

  it('copies the gallery onto the copy', async () => {
    copyGalleryMock.mockClear();
    const answer = (call: Call) => {
      if (call.table === 'recipe_shares' && call.verb === 'update') return { data: SHARE };
      if (call.table === 'recipes' && call.verb === 'select') return { data: ORIGINAL };
      if (call.table === 'recipes' && call.verb === 'insert') return { data: { id: 'copy-1' } };
      return { data: [] };
    };
    const { handler } = await loadHandler(ME, answer);
    const res = createResponse();
    await handler(post(accept), res);
    expect(res.statusCode).toBe(200);
    expect(copyGalleryMock).toHaveBeenCalledWith(expect.anything(), { fromRecipeId: SHARE.recipe_id, toRecipeId: 'copy-1', ownerOfCopy: ME.id });
  });

  it('from then on offers each of the two to the other, by the name from their account (0090)', async () => {
    const { handler, calls } = await loadHandler(ME, (call) => {
      if (call.table === 'recipe_shares' && call.verb === 'update') return { data: SHARE };
      if (call.table === 'recipes' && call.verb === 'select') return { data: ORIGINAL };
      if (call.table === 'recipes' && call.verb === 'insert') return { data: { id: 'copy-1' } };
      return { data: [] };
    });
    const res = createResponse();
    await handler(post(accept), res);

    expect(res.statusCode).toBe(200);
    const rows = calls.filter((c) => c.table === 'contacts' && c.verb === 'upsert').flatMap((c) => c.payload as Record<string, unknown>[]);
    expect(rows).toEqual([
      expect.objectContaining({ user_id: ME.id, contact_email: SHARE.sender_email, name: 'Sina Sender', confirmed: true }),
      expect.objectContaining({ user_id: SHARE.sender_id, contact_email: ME.email, name: 'Mo Me', confirmed: true }),
    ]);
  });

  it('copies only a recipe the sender owns, whatever the share row points at', async () => {
    const { handler, calls } = await loadHandler(ME, (call) => {
      if (call.table === 'recipe_shares' && call.verb === 'update') return { data: SHARE };
      // As though recipe_id had been pointed at somebody else's recipe: the
      // sender-owned lookup finds nothing.
      if (call.table === 'recipes' && call.verb === 'select') return { data: null };
      return {};
    });
    const res = createResponse();
    await handler(post(accept), res);

    expect(res.statusCode).toBe(404);
    const lookup = calls.find((c) => c.table === 'recipes' && c.verb === 'select')!;
    expect(has(lookup, 'eq', 'id', SHARE.recipe_id)).toBe(true);
    expect(has(lookup, 'eq', 'user_id', SHARE.sender_id)).toBe(true);
    expect(calls.some((c) => c.table === 'recipes' && c.verb === 'insert')).toBe(false);
  });

  it('answers 404 for a share already taken, and copies nothing', async () => {
    const { handler, calls } = await loadHandler(ME, () => ({ data: null }));
    const res = createResponse();
    await handler(post(accept), res);
    expect(res.statusCode).toBe(404);
    expect(calls.some((c) => c.table === 'recipes')).toBe(false);
  });

  it('gives the share back when the copy fails, so it can be accepted again', async () => {
    const { handler, calls } = await loadHandler(ME, (call) => {
      if (call.table === 'recipe_shares' && call.verb === 'update') return { data: SHARE };
      if (call.table === 'recipes' && call.verb === 'select') return { data: ORIGINAL };
      if (call.table === 'recipes' && call.verb === 'insert') return { error: { message: 'insert or update on table "recipes" violates foreign key constraint' } };
      return {};
    });
    const res = createResponse();
    await handler(post(accept), res);

    expect(res.statusCode).toBe(500);
    // Our own words, never the database's.
    expect(res.body).toEqual({ error: 'Failed to process share request.' });
    const updates = calls.filter((c) => c.table === 'recipe_shares' && c.verb === 'update');
    expect(updates.map((u) => u.payload)).toEqual([{ status: 'accepted' }, { status: 'pending' }]);
  });

  it('gives the share back when the original could not be read', async () => {
    const { handler, calls } = await loadHandler(ME, (call) => {
      if (call.table === 'recipe_shares') return { data: [SHARE] };
      if (call.table === 'recipes' && call.verb === 'select') return { error: { message: 'connection lost' } };
      return {};
    });
    const res = createResponse();
    await handler(post({ action: 'accept', shareId: SHARE.id }), res);
    expect(res.statusCode).toBe(500);
    const back = calls.filter((c) => c.table === 'recipe_shares' && c.verb === 'update').at(-1)!;
    expect(back.payload).toEqual({ status: 'pending' });
  });

  it('refuses an account whose email address was never confirmed', async () => {
    const { handler, calls } = await loadHandler({ ...ME, emailConfirmed: false }, () => ({}));
    const res = createResponse();
    await handler(post(accept), res);
    expect(res.statusCode).toBe(403);
    expect(calls).toEqual([]);
  });
});

const COLLECTION_ID = '33333333-3333-4333-8333-333333333333';
const OWN_PHOTO = 'https://proj.supabase.co/storage/v1/object/public/recipe-images/a.jpg';

describe('/api/share — send a collection', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.stubEnv('VITE_SUPABASE_URL', 'https://proj.supabase.co');
  });

  const send = { action: 'send-collection', collectionId: COLLECTION_ID, recipientEmail: 'Friend@example.com' };

  /** A collection of ME's with two of their recipes and one of a connected account's. */
  const shelf = (owner = ME.id, pending: unknown = null, sentToday = 0) => (call: Call): Result => {
    if (call.table === 'collections') return { data: { id: COLLECTION_ID, name: 'Soups', user_id: owner } };
    if (call.table === 'recipe_collections') {
      return { data: [{ recipe_id: 'r1', added_at: '2026-12-02' }, { recipe_id: 'r2', added_at: '2026-12-01' }, { recipe_id: 'linked', added_at: '2026-12-03' }] };
    }
    // The owner filter is what leaves the connected account's recipe out.
    if (call.table === 'recipes') return { data: has(call, 'eq', 'user_id', ME.id) ? [{ id: 'r1', image_url: OWN_PHOTO }, { id: 'r2', image_url: 'https://tracker.example/p.gif' }] : [] };
    if (call.table === 'recipe_shares' && call.verb === 'select') return { count: sentToday, data: pending };
    return {};
  };

  it('puts the collection in the recipient\'s inbox: its name, its size and only our own pictures', async () => {
    const { handler, calls } = await loadHandler(ME, shelf());
    const res = createResponse();
    await handler(post(send), res);

    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ ok: true, count: 2 });
    const inserted = calls.find((c) => c.table === 'recipe_shares' && c.verb === 'insert')!;
    expect(inserted.payload).toEqual({
      collection_id: COLLECTION_ID,
      recipe_title: 'Soups',
      recipe_count: 2,
      recipe_image_url: OWN_PHOTO,
      preview_images: [OWN_PHOTO],
      sender_id: ME.id,
      sender_email: ME.email,
      recipient_email: 'friend@example.com',
    });
    expect(calls.some((c) => c.table === 'contacts' && c.verb === 'upsert')).toBe(true);
  });

  it('refuses someone else\'s collection', async () => {
    const { handler, calls } = await loadHandler(ME, shelf('someone-else'));
    const res = createResponse();
    await handler(post(send), res);
    expect(res.statusCode).toBe(403);
    expect(res.body).toEqual({ error: 'You do not own this collection.' });
    expect(calls.some((c) => c.verb === 'insert')).toBe(false);
  });

  it('refuses sending it to oneself', async () => {
    const { handler, calls } = await loadHandler(ME, shelf());
    const res = createResponse();
    await handler(post({ ...send, recipientEmail: 'ME@example.com' }), res);
    expect(res.statusCode).toBe(400);
    expect(calls).toEqual([]);
  });

  it('counts as one send in the day\'s allowance', async () => {
    const { handler, calls, DAILY_SHARE_LIMIT } = await loadHandler(ME, shelf(ME.id, null, 30));
    expect(DAILY_SHARE_LIMIT).toBe(30);
    const res = createResponse();
    await handler(post(send), res);
    expect(res.statusCode).toBe(429);
    expect(res.body).toEqual({ error: 'You can send up to 30 recipes or collections a day. Try again tomorrow.' });
    expect(calls.some((c) => c.verb === 'insert')).toBe(false);
  });

  it('does not send the same collection twice while the first is still pending', async () => {
    const { handler, calls } = await loadHandler(ME, shelf(ME.id, { id: 'pending-1' }));
    const res = createResponse();
    await handler(post(send), res);
    expect(res.statusCode).toBe(409);
    const lookup = calls.filter((c) => c.table === 'recipe_shares' && c.verb === 'select').at(-1)!;
    expect(has(lookup, 'eq', 'collection_id', COLLECTION_ID)).toBe(true);
    expect(has(lookup, 'eq', 'recipient_email', 'friend@example.com')).toBe(true);
    expect(has(lookup, 'eq', 'status', 'pending')).toBe(true);
  });
});

describe('/api/share — accept a collection', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  const COLLECTION_SHARE = { ...SHARE, recipe_id: null, collection_id: COLLECTION_ID };
  const accept = { action: 'accept', shareId: SHARE.id, language: 'de' };
  const claimed = (call: Call): Result => (call.table === 'recipe_shares' && call.verb === 'update' ? { data: COLLECTION_SHARE } : {});

  it('copies it in the recipient\'s language and answers with the new collection', async () => {
    const acceptCollection = vi.fn().mockResolvedValue({ kind: 'ok', collectionId: 'new-col', collectionName: 'Suppen (von Anna)', copied: 2, alreadyHad: 1, skipped: 0 });
    const { handler, calls } = await loadHandler(ME, claimed, acceptCollection);
    const res = createResponse();
    await handler(post(accept), res);

    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ ok: true, collectionId: 'new-col', collectionName: 'Suppen (von Anna)', copied: 2, alreadyHad: 1, skipped: 0 });
    expect(acceptCollection).toHaveBeenCalledWith(expect.anything(), COLLECTION_SHARE, ME.id, 'de');
    // Nothing of the single-recipe path.
    expect(calls.some((c) => c.table === 'recipes')).toBe(false);
    // Both know each other by name now, as after a recipe.
    const rows = calls.filter((c) => c.table === 'contacts' && c.verb === 'upsert').flatMap((c) => c.payload as Record<string, unknown>[]);
    expect(rows.map((r) => [r.user_id, r.contact_email, r.confirmed])).toEqual([[ME.id, SHARE.sender_email, true], [SHARE.sender_id, ME.email, true]]);
  });

  it('answers 404 when the collection is gone', async () => {
    const { handler } = await loadHandler(ME, claimed, vi.fn().mockResolvedValue({ kind: 'gone' }));
    const res = createResponse();
    await handler(post(accept), res);
    expect(res.statusCode).toBe(404);
    expect(res.body).toEqual({ error: 'The collection no longer exists.' });
  });

  it('gives the share back when copying fails', async () => {
    const { handler, calls } = await loadHandler(ME, claimed, vi.fn().mockRejectedValue(new Error('insert refused')));
    const res = createResponse();
    await handler(post(accept), res);
    expect(res.statusCode).toBe(500);
    expect(res.body).toEqual({ error: 'Failed to process share request.' });
    const updates = calls.filter((c) => c.table === 'recipe_shares' && c.verb === 'update');
    expect(updates.map((u) => u.payload)).toEqual([{ status: 'accepted' }, { status: 'pending' }]);
  });

  it('defaults to English for a client that sends no language', async () => {
    const acceptCollection = vi.fn().mockResolvedValue({ kind: 'gone' });
    const { handler } = await loadHandler(ME, claimed, acceptCollection);
    await handler(post({ action: 'accept', shareId: SHARE.id }), createResponse());
    expect(acceptCollection).toHaveBeenCalledWith(expect.anything(), COLLECTION_SHARE, ME.id, 'en');
  });
});
