import { describe, expect, it } from 'vitest';
import { collectionSummaries, COVER_PICTURES } from './collectionCovers';

const m = (collection_id: string, recipe_id: string) => ({ collection_id, recipe_id });

describe('collectionSummaries', () => {
  it('counts each collection and takes its first pictures, in the order given (newest first)', () => {
    const known = new Map([['r1', 'a.jpg'], ['r2', 'b.jpg'], ['r3', null], ['r4', 'd.jpg']]);
    const out = collectionSummaries([m('c1', 'r4'), m('c1', 'r3'), m('c1', 'r1'), m('c2', 'r2')], known, []);
    expect(out.get('c1')).toEqual({ count: 3, pictures: ['d.jpg', 'a.jpg'] });
    expect(out.get('c2')).toEqual({ count: 1, pictures: ['b.jpg'] });
    expect(out.get('c3')).toBeUndefined();
  });

  it('shows at most four pictures, and the same picture once', () => {
    const ids = ['r1', 'r2', 'r3', 'r4', 'r5', 'r6'];
    const known = new Map(ids.map((id, i) => [id, i === 1 ? 'r1.jpg' : `${id}.jpg`]));
    const out = collectionSummaries(ids.map((id) => m('c', id)), known, []);
    expect(out.get('c')?.count).toBe(6);
    expect(out.get('c')?.pictures).toEqual(['r1.jpg', 'r3.jpg', 'r4.jpg', 'r5.jpg']);
    expect(out.get('c')?.pictures).toHaveLength(COVER_PICTURES);
  });

  it('leaves out a recipe the database no longer has (a deleted recipe leaves its row behind)', () => {
    const out = collectionSummaries([m('c', 'gone'), m('c', 'r1')], new Map([['r1', 'a.jpg']]), []);
    expect(out.get('c')).toEqual({ count: 1, pictures: ['a.jpg'] });
  });

  it('counts every row when the database did not answer, with pictures from the list', () => {
    const out = collectionSummaries([m('c', 'r1'), m('c', 'r2')], null, [{ id: 'r2', image_url: 'b.jpg' }]);
    expect(out.get('c')).toEqual({ count: 2, pictures: ['b.jpg'] });
  });

  it('prefers the loaded recipe: an edited cover, or one added since the load', () => {
    const known = new Map([['r1', 'old.jpg']]);
    const loaded = [{ id: 'r1', image_url: 'new.jpg' }, { id: 'r2', image_url: null, sketch_url: 'drawn.png' }];
    const out = collectionSummaries([m('c', 'r2'), m('c', 'r1')], known, loaded);
    expect(out.get('c')).toEqual({ count: 2, pictures: ['drawn.png', 'new.jpg'] });
  });

  it('uses the picture the app shows: a drawing over a photo of a cookbook page', () => {
    const loaded = [{ id: 'r1', image_url: 'page.jpg', sketch_url: 'drawn.png', cover_shows_dish: false }];
    expect(collectionSummaries([m('c', 'r1')], new Map(), loaded).get('c')?.pictures).toEqual(['drawn.png']);
  });
});
