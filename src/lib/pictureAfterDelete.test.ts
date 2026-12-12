import { describe, expect, it } from 'vitest';
import type { RecipeImage } from '@/types';
import { afterDeletingPicture, drawingInPlaceOf } from './pictureAfterDelete';

const image = (id: string, source: RecipeImage['source'], sort_order: number): RecipeImage => ({
  id,
  recipe_id: 'r1',
  user_id: 'u1',
  url: `https://x.supabase.co/storage/v1/object/public/recipe-images/${id}.png`,
  storage_path: `${id}.png`,
  source,
  sort_order,
  created_at: '2026-12-12T00:00:00Z',
});

const card = image('card', 'upload', 0);
const marker = image('marker', 'sketch', 1);
const painted = image('painted', 'sketch', 2);
const photo = image('photo', 'upload', 3);

describe('drawingInPlaceOf', () => {
  it('is the newest other picture the app made', () => {
    expect(drawingInPlaceOf([card, marker, painted, photo], painted)).toBe(marker);
    expect(drawingInPlaceOf([card, painted, marker], marker)).toBe(painted);
  });

  it('is nothing when no other picture was made, and never an uploaded photo', () => {
    expect(drawingInPlaceOf([card, painted, photo], painted)).toBeNull();
  });
});

describe('afterDeletingPicture', () => {
  it('shows the previous picture when the one shown is deleted, as the cover too if it was', () => {
    expect(afterDeletingPicture({ sketch_url: painted.url, image_url: painted.url }, [card, marker, painted], painted))
      .toEqual({ sketch_url: marker.url, image_url: marker.url });
  });

  it('leaves a cover the person chose that is not the picture', () => {
    expect(afterDeletingPicture({ sketch_url: painted.url, image_url: card.url }, [card, marker, painted], painted))
      .toEqual({ sketch_url: marker.url });
  });

  it('forgets the picture when it was the only one, and leaves the cover to the person', () => {
    expect(afterDeletingPicture({ sketch_url: painted.url, image_url: painted.url }, [card, painted], painted))
      .toEqual({ sketch_url: null });
  });

  it('changes nothing when an older picture or a photo is deleted', () => {
    expect(afterDeletingPicture({ sketch_url: painted.url, image_url: card.url }, [card, marker, painted], marker)).toBeNull();
    expect(afterDeletingPicture({ sketch_url: painted.url, image_url: card.url }, [card, marker, painted, photo], photo)).toBeNull();
  });
});
