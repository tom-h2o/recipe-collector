import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';

/**
 * Deleting a gallery photo (POST /api/account?action=delete-photo): through
 * the server, which removes the file only when nothing else names it.
 */
const IMAGE = '22222222-2222-4222-8222-222222222222';

const h = vi.hoisted(() => ({
  userId: vi.fn<() => Promise<string | null>>(),
  deletePhoto: vi.fn<(supabase: unknown, id: string, userId: string) => Promise<unknown>>(),
}));

vi.mock('./_lib/supabase.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./_lib/supabase.js')>()),
  getUserId: () => h.userId(),
  // Anyone who is not the admin must still get through.
  isAdminUser: async () => false,
  getServerSupabase: () => ({}),
}));
vi.mock('./_lib/recipeFiles.js', () => ({
  deleteRecipeAndFiles: vi.fn(),
  deletePhotoAndFile: (supabase: unknown, id: string, userId: string) => h.deletePhoto(supabase, id, userId),
}));
vi.mock('./_lib/sentry.js', () => ({ captureException: vi.fn() }));

import handler from './account';

function deletePhoto(body: unknown = { imageId: IMAGE }) {
  const res = {
    statusCode: 0,
    body: undefined as unknown,
    setHeader: vi.fn(),
    status(code: number) { this.statusCode = code; return this; },
    json(payload: unknown) { this.body = payload; return this; },
    end() { return this; },
  };
  const req = { method: 'POST', query: { action: 'delete-photo' }, headers: { authorization: 'Bearer t' }, body };
  return handler(req as unknown as VercelRequest, res as unknown as VercelResponse).then(() => res);
}

beforeEach(() => {
  vi.clearAllMocks();
  h.userId.mockResolvedValue('me');
  h.deletePhoto.mockResolvedValue({ removedFile: true });
});

describe('POST /api/account?action=delete-photo', () => {
  it('deletes the photo for a non-admin and says whether the file went', async () => {
    const res = await deletePhoto();
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ removedFile: true });
    expect(h.deletePhoto).toHaveBeenCalledWith(expect.anything(), IMAGE, 'me');
  });

  it('refuses no person with 401, and a bad body with 400, deleting nothing', async () => {
    h.userId.mockResolvedValueOnce(null);
    expect((await deletePhoto()).statusCode).toBe(401);
    expect((await deletePhoto({})).statusCode).toBe(400);
    expect((await deletePhoto({ imageId: 'x' })).statusCode).toBe(400);
    expect((await deletePhoto({ imageId: IMAGE, path: 'a.jpg' })).statusCode).toBe(400);
    expect(h.deletePhoto).not.toHaveBeenCalled();
  });

  it('answers 404 and 403 in our words', async () => {
    h.deletePhoto.mockResolvedValueOnce('not-found');
    const missing = await deletePhoto();
    expect(missing.statusCode).toBe(404);
    expect(missing.body).toEqual({ error: 'Not found' });
    h.deletePhoto.mockResolvedValueOnce('forbidden');
    const refused = await deletePhoto();
    expect(refused.statusCode).toBe(403);
    expect(refused.body).toEqual({ error: 'Forbidden' });
  });
});
