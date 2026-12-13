import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';

/**
 * Deleting a recipe (POST /api/account?action=delete-recipe): the server
 * deletes it so that it can also remove the recipe's files, which the browser
 * cannot. The person's own recipes only, as the delete policy allowed.
 */
const RECIPE = '11111111-1111-4111-8111-111111111111';

const h = vi.hoisted(() => ({
  userId: vi.fn<() => Promise<string | null>>(),
  owns: vi.fn<(supabase: unknown, recipeId: string, userId: string) => Promise<boolean>>(),
  deleteRecipe: vi.fn<(supabase: unknown, recipeId: string) => Promise<{ removedFiles: number }>>(),
}));

vi.mock('./_lib/supabase.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./_lib/supabase.js')>()),
  getUserId: () => h.userId(),
  userOwnsRecipe: (supabase: unknown, recipeId: string, userId: string) => h.owns(supabase, recipeId, userId),
  // The admin may edit anyone's recipe; deleting stays with the owner.
  canEditRecipe: async () => true,
  getServerSupabase: () => ({}),
}));
vi.mock('./_lib/recipeFiles.js', () => ({
  deleteRecipeAndFiles: (supabase: unknown, recipeId: string) => h.deleteRecipe(supabase, recipeId),
}));
vi.mock('./_lib/sentry.js', () => ({ captureException: vi.fn() }));

import handler from './account';

function deleteRecipe(body: unknown = { recipeId: RECIPE }, method = 'POST') {
  const res = {
    statusCode: 0,
    body: undefined as unknown,
    setHeader: vi.fn(),
    status(code: number) { this.statusCode = code; return this; },
    json(payload: unknown) { this.body = payload; return this; },
    end() { return this; },
  };
  const req = { method, query: { action: 'delete-recipe' }, headers: { authorization: 'Bearer t' }, body };
  return handler(req as unknown as VercelRequest, res as unknown as VercelResponse).then(() => res);
}

beforeEach(() => {
  vi.clearAllMocks();
  h.userId.mockResolvedValue('me');
  h.owns.mockResolvedValue(true);
  h.deleteRecipe.mockResolvedValue({ removedFiles: 2 });
});

describe('POST /api/account?action=delete-recipe', () => {
  it('deletes the person\'s own recipe with its files and says how many files went', async () => {
    const res = await deleteRecipe();
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ removedFiles: 2 });
    expect(h.owns).toHaveBeenCalledWith(expect.anything(), RECIPE, 'me');
    expect(h.deleteRecipe).toHaveBeenCalledWith(expect.anything(), RECIPE);
  });

  it('refuses someone not signed in, a recipe not theirs and a request without a recipe id, deleting nothing', async () => {
    h.userId.mockResolvedValueOnce(null);
    expect((await deleteRecipe()).statusCode).toBe(401);
    h.owns.mockResolvedValueOnce(false);
    expect((await deleteRecipe()).statusCode).toBe(403);
    expect((await deleteRecipe({ recipeId: 'not-a-uuid' })).statusCode).toBe(400);
    expect((await deleteRecipe({ recipeId: RECIPE, paths: ['someone-elses.jpg'] })).statusCode).toBe(400);
    expect(h.deleteRecipe).not.toHaveBeenCalled();
  });

  it('a failed delete is a 500 in our words, not the database\'s', async () => {
    h.deleteRecipe.mockRejectedValueOnce(new Error('permission denied for table recipes'));
    const res = await deleteRecipe();
    expect(res.statusCode).toBe(500);
    expect(JSON.stringify(res.body)).not.toContain('permission denied');
  });

  it('is never reached by account deletion\'s DELETE', async () => {
    h.userId.mockResolvedValue(null);
    await deleteRecipe({ recipeId: RECIPE }, 'DELETE');
    expect(h.deleteRecipe).not.toHaveBeenCalled();
  });
});
