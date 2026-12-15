import { describe, it, expect, afterEach } from 'vitest';
import { setLanguagePreference } from '@/i18n';
import { PICTURE_STYLES, RANDOM_STYLE } from '../../shared/sketchPrompt';
import type { LinkedPerson, SceneWithPictures } from '@/types';
import {
  LABELS_FOR_TESTS, OFFERED_STYLES, collageOf, creatorName, peopleNames, previewOfScene, recipeAsSeen, sceneTitle,
  styleAndVariant, styleEntry, styleLabel, styleTiles, stylesOfScene, variantLabel, variantTiles, variantsOf,
} from './pictureStyles';

afterEach(() => setLanguagePreference('system'));

const scene = (pictures: [string, string][]): SceneWithPictures => ({
  id: 's', recipe_id: 'r', title_en: 'On the windowsill', title_de: 'Auf der Fensterbank', kind: 'scene', created_at: '', created_by: null,
  pictures: pictures.map(([id, style]) => ({ id, scene_id: 's', style, variant: null, url: `u/${id}`, created_at: '', created_by: null })),
});

const person = (over: Partial<LinkedPerson>): LinkedPerson => ({
  linkId: 'l', userId: 'u1', email: 'charlotte@example.com', label: 'charlotte@example.com', status: 'accepted',
  incoming: false, myLabelColumn: 'requester_label', ...over,
});

describe('labels', () => {
  it('repeat every style and variant of shared/sketchPrompt.ts, word for word', () => {
    for (const style of PICTURE_STYLES) {
      expect(LABELS_FOR_TESTS.STYLE_LABELS[style.id]).toBe(style.label);
      for (const variant of style.variants ?? []) expect(LABELS_FOR_TESTS.VARIANT_LABELS[variant.id]).toBe(variant.label);
    }
    expect(OFFERED_STYLES).toEqual(['baroque', 'impressionism', 'cezanne', 'cubism', 'pop', 'modern', 'surprise']);
  });

  it('name an epoch, an old marker drawing as Marker, and translate', () => {
    expect(styleLabel('cezanne')).toBe('Post-Impressionism');
    expect(styleLabel('marker')).toBe('Marker');
    expect(styleLabel('unknown')).toBe('unknown');
    expect(styleAndVariant('pop', 'screen-print')).toBe('Pop Art · Screen print');
    expect(styleAndVariant('baroque', null)).toBe('Baroque');
    setLanguagePreference('de');
    expect(styleLabel('baroque')).toBe('Barock');
    expect(variantLabel('frosting')).toBe('Zuckerguss');
    expect(variantLabel('abstract')).toBe('Abstrakt');
  });

  it('offer variants only for Pop Art and Modern', () => {
    expect(variantsOf('pop')).toEqual(['frosting', 'screen-print', 'sculpture']);
    expect(variantsOf('modern')).toEqual(['abstract', 'illustration']);
    expect(variantsOf('cezanne')).toEqual([]);
    expect(variantsOf('marker')).toEqual([]);
  });
});

describe('scenes', () => {
  it('give their title in the app language', () => {
    expect(sceneTitle(scene([]))).toBe('On the windowsill');
    setLanguagePreference('de');
    expect(sceneTitle(scene([]))).toBe('Auf der Fensterbank');
  });

  it('list their styles in order, a marker drawing last', () => {
    expect(stylesOfScene(scene([['1', 'marker'], ['2', 'pop'], ['3', 'baroque']]))).toEqual(['baroque', 'pop', 'marker']);
  });

  it('make a collage of four at most, the style seen first and the picture each person sees', () => {
    const s = scene([['a', 'baroque'], ['b', 'cezanne'], ['c', 'pop'], ['d', 'pop'], ['e', 'cubism'], ['f', 'modern']]);
    expect(collageOf(s)).toEqual(['u/a', 'u/b', 'u/e', 'u/c']);
    expect(collageOf(s, { pop: 'd' }, 'pop')).toEqual(['u/d', 'u/a', 'u/b', 'u/e']);
  });
});

/** A scene of pictures given as [id, style, variant?], oldest first. */
const painted = (pictures: [string, string, string?][]): SceneWithPictures => ({
  ...scene([]),
  pictures: pictures.map(([id, style, variant], i) => ({
    id, scene_id: 's', style, variant: variant ?? null, url: `u/${id}`, created_at: `2026-12-13T10:0${i}:00Z`, created_by: null,
  })),
});

describe('the overview\'s tiles', () => {
  it('styleTiles marks waiting and missing styles and uses the chosen picture', () => {
    const s = painted([['b1', 'baroque'], ['c1', 'cezanne'], ['pop1', 'pop', 'frosting'], ['pop2', 'pop', 'screen-print'], ['m1', 'marker'], ['cu1', 'cubism']]);
    const tiles = styleTiles(s, { pop: 'pop2' }, ['impressionism', 'cubism']);
    // The seven offered styles in order; a marker drawing is no tile.
    expect(tiles.map((tile) => tile.style)).toEqual(['baroque', 'impressionism', 'cezanne', 'cubism', 'pop', 'modern', 'surprise']);
    expect(tiles.map((tile) => [tile.style, tile.picture?.id ?? null, tile.state])).toEqual([
      ['baroque', 'b1', 'painted'],
      ['impressionism', null, 'waiting'],
      ['cezanne', 'c1', 'painted'],
      // Painted wins over a job still waiting (painted at once meanwhile).
      ['cubism', 'cu1', 'painted'],
      ['pop', 'pop2', 'painted'],
      ['modern', null, 'missing'],
      ['surprise', null, 'missing'],
    ]);
    // With no choice, the oldest; a chosen id that is not in the scene is ignored.
    expect(styleTiles(s, {}, []).find((tile) => tile.style === 'pop')?.picture?.id).toBe('pop1');
    expect(styleTiles(s, { pop: 'gone' }, []).find((tile) => tile.style === 'pop')?.picture?.id).toBe('pop1');
  });

  it('variantTiles lists every Pop Art variant with null for the missing; Creative lists its pictures; Baroque with one picture lists none', () => {
    const s = painted([['f', 'pop', 'frosting'], ['sc', 'pop', 'sculpture'], ['i1', 'surprise'], ['i2', 'surprise'], ['b1', 'baroque']]);
    expect(variantTiles(s, 'pop').map((tile) => [tile.variant, tile.picture?.id ?? null])).toEqual([
      ['frosting', 'f'], ['screen-print', null], ['sculpture', 'sc'],
    ]);
    expect(variantTiles(s, 'modern').map((tile) => [tile.variant, tile.picture])).toEqual([['abstract', null], ['illustration', null]]);
    expect(variantTiles(s, 'surprise').map((tile) => [tile.variant, tile.picture?.id])).toEqual([[null, 'i1'], [null, 'i2']]);
    expect(variantTiles(s, 'baroque')).toEqual([]);
    // Two pictures of a style without variants (painted again before 2026-12-14): both.
    const twice = painted([['b1', 'baroque'], ['b2', 'baroque']]);
    expect(variantTiles(twice, 'baroque').map((tile) => tile.picture?.id)).toEqual(['b1', 'b2']);
    // Creative with no idea yet: nothing to list.
    expect(variantTiles(twice, 'surprise')).toEqual([]);
  });

  it('previewOfScene prefers the wanted style, else the oldest picture', () => {
    // Listed out of order on purpose: the oldest is found by age, not by position.
    const s = painted([['c1', 'cezanne'], ['pop1', 'pop', 'frosting'], ['pop2', 'pop', 'sculpture'], ['b1', 'baroque']]);
    s.pictures = [s.pictures[3], s.pictures[2], s.pictures[0], s.pictures[1]];
    // The wanted style's oldest picture (the choice of another scene is not known here).
    expect(previewOfScene(s, 'pop')?.id).toBe('pop1');
    expect(previewOfScene(s, 'baroque')?.id).toBe('b1');
    // Not in the scene: the scene's oldest picture, whatever its style.
    expect(previewOfScene(s, 'cubism')?.id).toBe('c1');
    expect(previewOfScene(s, '')?.id).toBe('c1');
    // A scene with no picture: nothing to show.
    expect(previewOfScene(painted([]), 'pop')).toBeNull();
  });
});

describe('the recipe as seen', () => {
  it('takes the painting from the view once it is read, and keeps its own fields until then', () => {
    const recipe = { id: 'r', painting: 'old', painting_over_photo: null };
    expect(recipeAsSeen(recipe, null)).toBe(recipe);
    const view = {
      scene_id: 's', style: 'baroque', wanted_style: 'baroque', own_style: 'cezanne', recipe_style: 'baroque',
      picture_id: 'p', url: 'new', variant: null, shown: {}, painting_over_photo: true, photo_url: 'mine.jpg', owner_painting_over_photo: null,
    };
    expect(recipeAsSeen(recipe, view)).toEqual({ id: 'r', painting: 'new', painting_over_photo: true, cover_photo: 'mine.jpg' });
  });
});

describe('who made a scene', () => {
  it('is named from the connections: the name given, else the address before the @', () => {
    expect(peopleNames([
      person({ userId: 'u1', label: 'Charlotte' }),
      person({ userId: 'u2', email: 'max@example.com', label: 'max@example.com' }),
      person({ userId: 'u3', label: 'Pending', status: 'pending' }),
      person({ userId: null, label: 'No account' }),
    ])).toEqual({ u1: 'Charlotte', u2: 'max' });
  });

  it('is not named for the viewer, the server, or an account not among the connections', () => {
    const names = { u1: 'Charlotte' };
    expect(creatorName('u1', 'me', names)).toBe('Charlotte');
    expect(creatorName('me', 'me', names)).toBeNull();
    expect(creatorName(null, 'me', names)).toBeNull();
    expect(creatorName('deleted-account', 'me', names)).toBeNull();
  });
});

describe('the art lexicon', () => {
  it('every offered style has an epoch and a text, every style but Creative names painters, and all of it has German', () => {
    for (const id of OFFERED_STYLES) {
      const e = styleEntry(id);
      expect(e.era.length).toBeGreaterThan(3);
      expect(e.text.length).toBeGreaterThan(40);
      if (id === 'surprise') expect(e.known).toBeNull();
      else expect(e.known).toMatch(/^Best-known (painters|artists): /);
    }
    expect(styleLabel('surprise')).toBe('Creative');
    setLanguagePreference('de');
    expect(styleLabel('surprise')).toBe('Kreativ');
    for (const id of OFFERED_STYLES) {
      const e = styleEntry(id);
      expect(e.era).not.toMatch(/^around|^20th/);
      expect(e.text).not.toMatch(/^(The|Dark|Quick|Short|Everyday|Two|For every) /);
      if (id !== 'surprise') expect(e.known).toMatch(/^Bekannte (Maler|Künstler): /);
    }
    expect(styleEntry('baroque').era).toBe('um 1600–1750');
  });

  it('styleEntry gives Random an era and a text, and German for both', () => {
    expect(styleLabel(RANDOM_STYLE)).toBe('Random');
    expect(styleEntry(RANDOM_STYLE)).toEqual({
      era: 'a different style for every recipe',
      text: 'Every recipe you have not chosen a style for shows a style picked at random, Creative included. Shuffle again deals them out anew.',
      known: null,
    });
    // Random is a setting, never a style a picture is painted in.
    expect(OFFERED_STYLES).not.toContain(RANDOM_STYLE);
    setLanguagePreference('de');
    expect(styleLabel(RANDOM_STYLE)).toBe('Zufällig');
    expect(styleEntry(RANDOM_STYLE)).toEqual({
      era: 'jedes Rezept ein anderer Stil',
      text: 'Jedes Rezept, für das du keinen eigenen Stil gewählt hast, zeigt einen zufällig gewählten Stil, auch Kreativ. „Neu mischen“ verteilt die Stile neu.',
      known: null,
    });
  });
});
