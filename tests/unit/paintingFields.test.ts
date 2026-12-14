import { describe, expect, it, vi } from 'vitest';
import { PAINTING_FIELDS, RECIPE_SELECT, missingPaintingFields, readWithPainting, withoutPaintingFields } from '../../shared/paintingFields';

describe('the painting fields on a read', () => {
  it('names both fields beside the whole row', () => {
    expect(RECIPE_SELECT).toBe('*, painting, painting_over_photo, cover_photo');
  });

  it('takes them out of a select string, leaving the rest', () => {
    expect(withoutPaintingFields(RECIPE_SELECT)).toBe('*');
    expect(withoutPaintingFields('id, image_url, painting, painting_over_photo')).toBe('id, image_url');
  });

  it('only an error naming painting counts as missing', () => {
    expect(missingPaintingFields({ message: 'column recipes.painting does not exist' })).toBe(true);
    expect(missingPaintingFields({ message: 'permission denied' })).toBe(false);
    expect(missingPaintingFields(null)).toBe(false);
  });

  it('asks again without the fields, once, and not for other errors', async () => {
    const ask = vi.fn<(columns: string) => Promise<{ data: number[] | null; error: { message?: string } | null }>>()
      .mockResolvedValueOnce({ data: null, error: { message: 'column recipes.painting does not exist' } })
      .mockResolvedValueOnce({ data: [1], error: null });
    const answer = await readWithPainting(ask, RECIPE_SELECT);
    expect(ask.mock.calls.map((c) => c[0])).toEqual([RECIPE_SELECT, '*']);
    expect(answer.data).toEqual([1]);

    const other = vi.fn().mockResolvedValue({ data: null, error: { message: 'boom' } });
    await readWithPainting(other, RECIPE_SELECT);
    expect(other).toHaveBeenCalledTimes(1);
  });

  it('PAINTING_FIELDS names cover_photo, and the fallback drops it', () => {
    expect(PAINTING_FIELDS).toContain('cover_photo');
    expect(withoutPaintingFields(RECIPE_SELECT)).toBe('*');
    expect(withoutPaintingFields('id, cover_photo, image_url')).toBe('id, image_url');
    expect(missingPaintingFields({ message: 'column recipes.cover_photo does not exist' })).toBe(true);
  });
});
