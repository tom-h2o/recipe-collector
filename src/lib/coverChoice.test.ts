import { describe, it, expect } from 'vitest';
import { coverChoice, ownerShowsOf } from './coverChoice';
import type { PictureView } from '@/types';

const owner = { isOwner: true, ownerCover: 'owner.jpg', ownerShows: 'photo' as const };
const reader = (ownerShows: 'photo' | 'painting' | null) => ({ isOwner: false, ownerCover: 'owner.jpg', ownerShows });

describe('coverChoice: what Use as cover writes', () => {
  it('the owner choosing a photo makes it the recipe cover and shows the photo', () => {
    expect(coverChoice({ kind: 'photo', url: 'b.jpg' }, owner)).toEqual({ painting_over_photo: false, photo_url: null, recipeCover: 'b.jpg' });
  });
  it('the owner choosing the painting shows the painting', () => {
    expect(coverChoice({ kind: 'painting' }, owner)).toEqual({ painting_over_photo: true, photo_url: null });
  });
  it('a reader choosing the painting keeps it when the owner changes', () => {
    expect(coverChoice({ kind: 'painting' }, reader('photo'))).toEqual({ painting_over_photo: true, photo_url: null });
  });
  it('a reader choosing the owner\'s cover while the owner shows the photo follows the owner', () => {
    expect(coverChoice({ kind: 'photo', url: 'owner.jpg' }, reader('photo'))).toEqual({ painting_over_photo: null, photo_url: null });
  });
  it('a reader choosing the owner\'s cover while the owner shows the painting keeps the photo', () => {
    expect(coverChoice({ kind: 'photo', url: 'owner.jpg' }, reader('painting'))).toEqual({ painting_over_photo: false, photo_url: null });
  });
  it('a reader choosing another photo keeps that photo', () => {
    expect(coverChoice({ kind: 'photo', url: 'other.jpg' }, reader('photo'))).toEqual({ painting_over_photo: false, photo_url: 'other.jpg' });
  });
});

describe('ownerShowsOf', () => {
  const view = (owner_painting_over_photo: boolean | null, url: string = 'v.png') =>
    ({ url, owner_painting_over_photo } as unknown as PictureView);
  it('is the painting when the owner chose it', () => {
    expect(ownerShowsOf({ image_url: 'o.jpg', cover_shows_dish: true }, view(true))).toBe('painting');
  });
  it('is the photo when the cover shows the dish', () => {
    expect(ownerShowsOf({ image_url: 'o.jpg', cover_shows_dish: true }, view(null))).toBe('photo');
  });
  it('is null with neither', () => {
    expect(ownerShowsOf({ image_url: '', cover_shows_dish: null }, null)).toBeNull();
  });
});
