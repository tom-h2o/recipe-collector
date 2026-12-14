import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SKETCH_STYLE, PICTURE_STYLES, PICTURE_STYLE_IDS, isPictureStyle, legacySetting, picturePrompt, styleOfFile, surpriseTail, variantFor,
} from '../../shared/sketchPrompt';
import { de } from '../../src/i18n/de';

const NO_TEXT = 'No text, no letters, no numbers, no labels or printing on packaging, no people, no hands';
const PAINTED = PICTURE_STYLE_IDS.filter((id) => id !== 'surprise');

describe('the styles', () => {
  it('offers the seven styles in order, the Cézanne id kept and the default', () => {
    expect(PICTURE_STYLE_IDS).toEqual(['baroque', 'impressionism', 'cezanne', 'cubism', 'pop', 'modern', 'surprise']);
    expect(DEFAULT_SKETCH_STYLE).toBe('cezanne');
    expect(isPictureStyle('cezanne')).toBe(true);
    expect(isPictureStyle('marker')).toBe(false);
    expect(isPictureStyle(undefined)).toBe(false);
  });

  it('names no protected artist, and no painter in a label', () => {
    const all = PICTURE_STYLES.flatMap((s) => [s.style, ...(s.variants ?? []).map((v) => v.style)]).join('\n');
    for (const name of ['Warhol', 'Thiebaud', 'Oldenburg', 'Lichtenstein', 'Hockney']) expect(all).not.toContain(name);
    for (const s of PICTURE_STYLES) {
      expect(s.label).not.toMatch(/Heda|Manet|Cézanne|Gris/);
      for (const v of s.variants ?? []) expect(v.label).not.toMatch(/Heda|Manet|Cézanne|Gris/);
    }
  });

  it('has a German label for every style', () => {
    for (const s of PICTURE_STYLES) expect(de[s.label], s.label).toBeTruthy();
  });

  it('gives variants to Pop Art and Modern only', () => {
    for (const s of PICTURE_STYLES) {
      expect(s.variants?.map((v) => v.id), s.id).toEqual(
        s.id === 'pop' ? ['frosting', 'screen-print', 'sculpture'] : s.id === 'modern' ? ['abstract', 'illustration'] : undefined,
      );
    }
    const flat = PICTURE_STYLES.flatMap((s) => s.variants ?? []).filter((v) => v.flatGround).map((v) => v.id);
    expect(flat.sort()).toEqual(['abstract', 'illustration', 'screen-print', 'sculpture']);
  });
});

describe('picturePrompt', () => {
  it.each(PAINTED)('%s keeps the no-text rule and ends 4:3', (id) => {
    const p = picturePrompt({ style: id, variant: variantFor(id, 'scene-1'), scene: 'From directly above.', dishLook: 'A loaf.', ingredients: ['a banana'] });
    expect(p).toContain(NO_TEXT);
    expect(p.trim().endsWith('Landscape, 4:3.')).toBe(true);
    expect(p).toContain('The scene: From directly above.');
    expect(p).toContain('The dish: A loaf.');
    expect(p).toContain('a banana');
    // What lies beside the dish is described before the ending, which must not forbid it.
    expect(p).not.toMatch(/no other objects/i);
    expect(p).toContain('Nothing else in the picture beyond what is described.');
  });

  it.each(PICTURE_STYLES.flatMap((s) => (s.variants ?? []).map((v) => [s.id, v.id] as const)))('%s / %s keeps the no-text rule', (style, variant) => {
    const p = picturePrompt({ style, variant, scene: 'S.', dishLook: 'D.' });
    expect(p).toContain(NO_TEXT);
    expect(p.endsWith('Landscape, 4:3.')).toBe(true);
  });

  it('puts the style, the scene, the dish and what lies beside it in that order', () => {
    const parts = picturePrompt({ style: 'baroque', scene: ' A low table. ', dishLook: ' A loaf. ', ingredients: [' a banana ', '', 'two walnuts'] }).split('\n\n');
    expect(parts[0]).toMatch(/^An oil painting in the manner of Willem Claesz\. Heda/);
    expect(parts[1]).toBe('The scene: A low table.');
    expect(parts[2]).toBe('The dish: A loaf.');
    expect(parts[3]).toBe('Beside the dish, smaller and painted the same way, as in a still life: a banana and two walnuts. Laid loosely next to the dish, not on it. Nothing else in the picture beyond what is described. Landscape, 4:3.');
    expect(parts).toHaveLength(4);
  });

  it('leaves the beside sentence out without ingredients', () => {
    const parts = picturePrompt({ style: 'cubism', scene: 'S.', dishLook: 'D.', ingredients: [] }).split('\n\n');
    expect(parts.at(-1)).toBe('Nothing else in the picture beyond what is described. Landscape, 4:3.');
  });

  it('keeps the viewpoint and moment only for a variant with a flat ground', () => {
    const line = "Keep the scene's viewpoint and moment; leave out its place.";
    expect(picturePrompt({ style: 'pop', variant: 'screen-print', scene: 'S.', dishLook: 'D.' })).toContain(line);
    expect(picturePrompt({ style: 'modern', variant: 'abstract', scene: 'S.', dishLook: 'D.' })).toContain(line);
    expect(picturePrompt({ style: 'pop', variant: 'frosting', scene: 'S.', dishLook: 'D.' })).not.toContain(line);
    expect(picturePrompt({ style: 'baroque', scene: 'S.', dishLook: 'D.' })).not.toContain(line);
  });

  it('describes the sculpture without naming an artist, and the style texts carry no setting', () => {
    expect(picturePrompt({ style: 'pop', variant: 'sculpture', scene: 'S.', dishLook: 'D.' })).toMatch(/white gallery.+soft sculpture.+plinth/s);
    // The scene decides the place and the viewpoint; a style says only how it is painted.
    const texts = PICTURE_STYLES.flatMap((s) => [s.style, ...(s.variants ?? []).filter((v) => v.id !== 'sculpture').map((v) => v.style)]);
    for (const t of texts) expect(t).not.toMatch(/tablecloth|wooden|curtain|marker|doodle|background|viewpoint|from slightly above|from above|table|ground|frontal|perspective|from one side|from a window/i);
  });

  it('refuses Surprise me, whose prompt is written per scene', () => {
    expect(() => picturePrompt({ style: 'surprise', scene: 'S.', dishLook: 'D.' })).toThrow();
  });

  it('ends a Surprise me text with the fixed paragraph', () => {
    expect(surpriseTail()).toBe(`${NO_TEXT}. Landscape, 4:3.`);
  });
});

describe('variantFor', () => {
  it('is null for a style without variants', () => {
    expect(variantFor('baroque', 's')).toBeNull();
    expect(variantFor('surprise', 's')).toBeNull();
  });

  it('picks one of the variants, the same for the same scene, all of them over many scenes', () => {
    expect(['frosting', 'screen-print', 'sculpture']).toContain(variantFor('pop', 's'));
    expect(variantFor('pop', 's')).toBe(variantFor('pop', 's'));
    expect(new Set(Array.from({ length: 60 }, (_, i) => variantFor('pop', `scene-${i}`))).size).toBe(3);
    expect(new Set(Array.from({ length: 60 }, (_, i) => variantFor('modern', `scene-${i}`))).size).toBe(2);
  });
});

describe('styleOfFile', () => {
  const UUID = 'f9652c1e-fda8-4e72-843d-28309de9dd66';
  const BASE = 'https://x.supabase.co/storage/v1/object/public/recipe-images/sketches';

  it('reads the style from a real file name', () => {
    expect(styleOfFile(`${BASE}/${UUID}-cezanne-1a2b3c4d.png`)).toBe('cezanne');
    expect(styleOfFile(`sketches/${UUID}-cezanne-1a2b3c4d.png`)).toBe('cezanne');
    expect(styleOfFile(`${BASE}/${UUID}-baroque-1a2b3c4d.jpg`)).toBe('baroque');
    expect(styleOfFile(`${BASE}/${UUID}-marker-1a2b3c4d.png`)).toBe('marker');
    expect(styleOfFile(`${BASE}/${UUID}-cezanne-1a2b3c4d.png?v=2`)).toBe('cezanne');
  });

  it('is marker when there is no style in the name', () => {
    expect(styleOfFile(`sketches/${UUID}-1a2b3c4d.png`)).toBe('marker');
    expect(styleOfFile('https://x/…/sketches/abc-1a2b3c4d.png')).toBe('marker');
    expect(styleOfFile('https://x/photo.jpg')).toBe('marker');
  });

  it('is marker for a word that is none of ours, such as a uuid group made of letters', () => {
    expect(styleOfFile('sketches/f9652c1e-fda8-4e72-843d-abcdefabcdef-1a2b3c4d.png')).toBe('marker');
    expect(styleOfFile(`sketches/${UUID}-watercolour-1a2b3c4d.png`)).toBe('marker');
  });
});

describe('legacySetting', () => {
  it('is the Cézanne setting of a recipe, the same every time', () => {
    const id = 'f9652c1e-fda8-4e72-843d-28309de9dd66';
    expect(legacySetting(id)).toMatch(/^The dish stands on .+, with .+, in front of .+\.$/);
    expect(legacySetting(id)).toBe(legacySetting(id));
  });

  it('varies between recipes', () => {
    const ids = Array.from({ length: 300 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`);
    expect(new Set(ids.map(legacySetting)).size).toBeGreaterThan(200);
  });
});
