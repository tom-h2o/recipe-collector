import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SKETCH_STYLE, SKETCH_STYLES, isSketchStyle, settingFor, sketchPrompt, sketchStyleFor,
} from '../../shared/sketchPrompt';
import { de } from '../../src/i18n/de';

const marker = sketchStyleFor('marker');
const cezanne = sketchStyleFor('cezanne');
const RECIPE = '3f0b6a52-9c1e-4d1a-8f53-2b7c9e4d1a10';
const PARTS = ['surface', 'cloth', 'background', 'light'] as const;

describe('sketchPrompt in black marker, the first style', () => {
  const MARKER = { style: 'marker' };

  it('is the style, the dish and nothing else when nothing is drawn beside it', () => {
    const expected = `${marker.style}\n\nThe dish: A bowl of soup.\n\nNothing else in the picture.`;
    expect(sketchPrompt(' A bowl of soup. ', null, MARKER)).toBe(expected);
    expect(sketchPrompt('A bowl of soup.', [], MARKER)).toBe(expected);
    expect(sketchPrompt('A bowl of soup.', ['  '], MARKER)).toBe(expected);
    // Drawn on empty paper: no setting, whatever the recipe.
    expect(sketchPrompt('A bowl of soup.', null, { ...MARKER, recipeId: RECIPE })).toBe(expected);
  });

  it('lists what lies beside the dish as a sentence', () => {
    const beside = (items: string[]) => sketchPrompt('A cake.', items, MARKER).split('\n').at(-1);
    expect(beside(['half a lemon'])).toBe('Beside the dish, smaller and drawn the same way, as in a cookbook photo: half a lemon. Laid loosely next to the dish, not on it. Nothing else in the picture.');
    expect(beside(['half a lemon', 'a sprig of thyme'])).toContain(': half a lemon and a sprig of thyme. Laid');
    expect(beside(['half a lemon', 'a sprig of thyme', 'two eggs '])).toContain(': half a lemon, a sprig of thyme and two eggs. Laid');
  });

});

// Chosen by the owner on 2026-12-12 over the black marker of the first draft.
describe('sketchPrompt as a still life after Cézanne', () => {
  it('is the default, also for an id no style has', () => {
    expect(DEFAULT_SKETCH_STYLE).toBe('cezanne');
    expect(sketchStyleFor(undefined)).toBe(cezanne);
    expect(sketchStyleFor(null)).toBe(cezanne);
    expect(sketchStyleFor('watercolour')).toBe(cezanne);
    expect(isSketchStyle('watercolour')).toBe(false);
    expect(isSketchStyle('marker')).toBe(true);
    expect(sketchPrompt('A cake.', null, { recipeId: RECIPE })).toBe(sketchPrompt('A cake.', null, { style: 'cezanne', recipeId: RECIPE }));
  });

  it('is painted, with the dish set somewhere and the ingredients painted beside it', () => {
    const prompt = sketchPrompt(' A chocolate mousse in a glass. ', ['a broken bar of dark chocolate'], { style: 'cezanne', recipeId: RECIPE });
    const parts = prompt.split('\n\n');
    expect(parts[0]).toBe(cezanne.style);
    expect(parts[0]).toMatch(/^An oil painting in the manner of Paul Cézanne's still lifes\./);
    expect(parts[1]).toBe('The dish: A chocolate mousse in a glass.');
    expect(parts[2]).toBe(settingFor(cezanne, RECIPE));
    expect(parts[3]).toBe('Beside the dish, smaller and painted the same way, as in a still life: a broken bar of dark chocolate. Laid loosely next to the dish, not on it. No other objects.');
    expect(parts).toHaveLength(4);
  });

  it('keeps the style itself free of any one table or wall', () => {
    expect(cezanne.style).not.toMatch(/tablecloth|wooden|wall|curtain|marker|doodle/);
  });

  it('puts one of each part into the setting, the same for a recipe every time', () => {
    const setting = settingFor(cezanne, RECIPE)!;
    expect(setting).toBe(settingFor(cezanne, RECIPE));
    expect(setting).toMatch(/^The dish stands on .+, with .+, in front of .+, in .+\.$/);
    for (const part of PARTS) {
      expect(cezanne.setting![part].some((choice) => setting.includes(choice)), part).toBe(true);
    }
  });

  it('varies the setting between recipes: every choice of every part turns up', () => {
    const ids = Array.from({ length: 300 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`);
    const settings = ids.map((id) => settingFor(cezanne, id)!);
    expect(new Set(settings).size).toBeGreaterThan(200);
    for (const part of PARTS) {
      for (const choice of cezanne.setting![part]) {
        expect(settings.some((s) => s.includes(choice)), choice).toBe(true);
      }
    }
  });

  it('takes a setting as written, for Admin → Prompts, and leaves it out without a recipe', () => {
    expect(sketchPrompt('A cake.', null, { style: 'cezanne', setting: '«where it stands»' }).split('\n\n')[2]).toBe('«where it stands»');
    expect(sketchPrompt('A cake.', null, { style: 'cezanne' }).split('\n\n')).toHaveLength(3);
  });
});

describe('every style', () => {
  it('has its own id, a German label, and the rules every picture needs', () => {
    expect(new Set(SKETCH_STYLES.map((s) => s.id)).size).toBe(SKETCH_STYLES.length);
    for (const style of SKETCH_STYLES) {
      expect(de[style.label], style.label).toBeTruthy();
      // Never asks for writing on a packet; always the shape the image model is asked for.
      expect(style.style).toContain('no labels or printing on packaging');
      expect(style.style).toContain('no people, no hands');
      expect(style.style.endsWith('Landscape, 4:3.')).toBe(true);
    }
  });
});
