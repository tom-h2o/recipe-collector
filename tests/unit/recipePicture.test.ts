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
});
