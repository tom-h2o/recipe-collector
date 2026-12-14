import { describe, expect, it } from 'vitest';
import { recipePicture } from '../../shared/recipePicture';

describe('recipePicture: photo of the dish, else drawing, else any picture, else none', () => {
  it('shows a photo that shows the dish, or has not been looked at', () => {
    expect(recipePicture({ image_url: 'p.jpg', sketch_url: 's.png', cover_shows_dish: true })).toEqual({ url: 'p.jpg', kind: 'photo' });
    expect(recipePicture({ image_url: 'p.jpg', sketch_url: 's.png', cover_shows_dish: null })).toEqual({ url: 'p.jpg', kind: 'photo' });
  });

  it('shows the drawing in place of a cookbook page or handwritten card', () => {
    expect(recipePicture({ image_url: 'card.jpg', sketch_url: 's.png', cover_shows_dish: false })).toEqual({ url: 's.png', kind: 'sketch' });
  });

  it('keeps the card until a drawing exists: better than a letter', () => {
    expect(recipePicture({ image_url: 'card.jpg', sketch_url: null, cover_shows_dish: false })).toEqual({ url: 'card.jpg', kind: 'photo' });
  });

  it('shows the drawing of a recipe without any picture, and nothing without either', () => {
    expect(recipePicture({ image_url: null, sketch_url: 's.png' })).toEqual({ url: 's.png', kind: 'sketch' });
    expect(recipePicture({ image_url: '  ', sketch_url: '' })).toBeNull();
    expect(recipePicture(null)).toBeNull();
  });

  describe('the viewer\'s painting (painting / painting_over_photo)', () => {
    it('shows the painting over the photo when the viewer chose that', () => {
      expect(recipePicture({ image_url: 'p.jpg', cover_shows_dish: true, painting: 'v.png', painting_over_photo: true })).toEqual({ url: 'v.png', kind: 'sketch' });
    });

    it('shows the photo when the viewer chose the photo, whatever the cover check said', () => {
      expect(recipePicture({ image_url: 'card.jpg', cover_shows_dish: false, painting: 'v.png', painting_over_photo: false })).toEqual({ url: 'card.jpg', kind: 'photo' });
    });

    it('an explicit photo choice with no photo still shows the painting', () => {
      expect(recipePicture({ image_url: null, painting: 'v.png', painting_over_photo: false })).toEqual({ url: 'v.png', kind: 'sketch' });
    });

    it('a painting choice with no painting shows the photo', () => {
      expect(recipePicture({ image_url: 'p.jpg', painting: null, painting_over_photo: true })).toEqual({ url: 'p.jpg', kind: 'photo' });
    });

    it('with no choice, today\'s rule runs with the viewer\'s painting in place of sketch_url', () => {
      expect(recipePicture({ image_url: 'p.jpg', cover_shows_dish: true, painting: 'v.png', painting_over_photo: null })).toEqual({ url: 'p.jpg', kind: 'photo' });
      expect(recipePicture({ image_url: 'card.jpg', cover_shows_dish: false, painting: 'v.png', painting_over_photo: null })).toEqual({ url: 'v.png', kind: 'sketch' });
    });

    it('a painting of null means none, not the stale drawing', () => {
      expect(recipePicture({ image_url: null, sketch_url: 'old.png', painting: null })).toBeNull();
      expect(recipePicture({ image_url: 'card.jpg', sketch_url: 'old.png', cover_shows_dish: false, painting: null })).toEqual({ url: 'card.jpg', kind: 'photo' });
    });

    it('a row without the painting key (an older read) falls back to sketch_url', () => {
      expect(recipePicture({ image_url: 'card.jpg', sketch_url: 's.png', cover_shows_dish: false })).toEqual({ url: 's.png', kind: 'sketch' });
    });
  });

  it('the reader\'s own photo (cover_photo) is shown in place of the owner\'s cover', () => {
    expect(recipePicture({ image_url: 'owner.jpg', cover_shows_dish: true, cover_photo: 'mine.jpg' })).toEqual({ url: 'mine.jpg', kind: 'photo' });
    expect(recipePicture({ image_url: 'owner.jpg', cover_photo: 'mine.jpg', painting: 'v.png', painting_over_photo: false })).toEqual({ url: 'mine.jpg', kind: 'photo' });
    expect(recipePicture({ image_url: 'owner.jpg', cover_photo: null })).toEqual({ url: 'owner.jpg', kind: 'photo' });
    expect(recipePicture({ image_url: null, cover_photo: 'mine.jpg' })).toEqual({ url: 'mine.jpg', kind: 'photo' });
  });
});
