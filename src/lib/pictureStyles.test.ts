import { describe, it, expect, afterEach } from 'vitest';
import { setLanguagePreference } from '@/i18n';
import { PICTURE_STYLES } from '../../shared/sketchPrompt';
import type { LinkedPerson, SceneWithPictures } from '@/types';
import {
  LABELS_FOR_TESTS, OFFERED_STYLES, collageOf, creatorName, peopleNames, recipeAsSeen, sceneTitle,
  styleAndVariant, styleEntry, styleLabel, stylesOfScene, variantLabel, variantsOf,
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
});
