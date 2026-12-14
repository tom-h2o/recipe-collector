/**
 * The prompt for a picture of a dish. A style says only how a picture is
 * painted (an epoch, never a painter's name in the app); where and how the
 * dish is seen is the scene (`recipe_scenes`, written per recipe); what the
 * dish looks like is `recipes.dish_look` (0084) and up to three raw
 * ingredients laid beside it are `recipes.sketch_ingredients` (0091).
 * Shared because the server sends the prompt to the image model and Admin
 * shows it per recipe with Copy, to try in an image model by hand.
 *
 * Pop Art and Modern each have variants, one of which a scene gets by a hash
 * of its id, so the same scene is always painted the same way. Creative has
 * no text of its own: its prompt is written per scene by a language model
 * (api/_lib/scenes.ts) and only the closing paragraph is fixed here.
 *
 * `marker` (the first style) is no longer offered, but a stored `marker` and a
 * file name carrying it are still read, for pictures made before.
 */

export type PictureStyleId = 'baroque' | 'impressionism' | 'cezanne' | 'cubism' | 'pop' | 'modern' | 'surprise';

export interface PictureVariant {
  id: string;
  /** English, translated in the app (src/i18n/de). */
  label: string;
  style: string;
  /** The picture has no place of its own: the scene gives the viewpoint and the moment only. */
  flatGround: boolean;
}

export interface PictureStyle {
  id: PictureStyleId;
  /** An epoch, never a painter. English, translated in the app (src/i18n/de). */
  label: string;
  /** How every picture is made, whatever the dish. Empty when `variants` carry it, and for Creative. */
  style: string;
  variants?: readonly PictureVariant[];
  /** How the ingredients beside the dish are made: "…, smaller and <beside>: …". */
  beside: string;
  /** The prompt's last sentences. */
  last: string;
}

const NO_TEXT = 'No text, no letters, no numbers, no labels or printing on packaging, no people, no hands.';
// Not "No other objects": it follows the scene and what lies beside the dish, which it must not take away.
const LAST = 'Nothing else in the picture beyond what is described. Landscape, 4:3.';

const BAROQUE: PictureStyle = {
  id: 'baroque',
  label: 'Baroque',
  style: `An oil painting in the manner of Willem Claesz. Heda's Dutch breakfast still lifes of the 1630s.
- A nearly monochrome, tonal palette of silvery greys, olive greens, warm browns and muted golds; the food the warmest thing in the picture.
- Smooth, fine brushwork with no visible strokes; light and shadow strongly modelled, gleaming highlights and crisp reflections on pewter, glass and silver.
- Deep shadows and muted, glowing tones; a calm, solemn mood.
- ${NO_TEXT}`,
  beside: 'painted the same way, as in a still life',
  last: LAST,
};

const IMPRESSIONISM: PictureStyle = {
  id: 'impressionism',
  label: 'Impressionism',
  style: `An oil painting in the manner of Édouard Manet's late still lifes.
- Quick, fluid, loose brushstrokes laid wet into wet; each form suggested in a few confident strokes rather than drawn in detail.
- Fresh, luminous colour; touches of pure black used as a colour; whites with a hint of pink and pale green.
- A simple, uncluttered arrangement.
- ${NO_TEXT}`,
  beside: 'painted the same way, as in a still life',
  last: LAST,
};

const CEZANNE: PictureStyle = {
  id: 'cezanne',
  label: 'Post-Impressionism',
  style: `An oil painting in the manner of Paul Cézanne's still lifes.
- Short, parallel, slanting brushstrokes laid side by side in small patches of colour; the shapes are built from colour, not from outlines, with a few dark blue contour lines left visible.
- Palette of warm ochres, oranges, earthy greens, deep Prussian blue and greyish whites.
- Solid, slightly heavy, geometric forms, flattened as if seen from two angles at once.
- ${NO_TEXT}`,
  beside: 'painted the same way, as in a still life',
  last: LAST,
};

const CUBISM: PictureStyle = {
  id: 'cubism',
  label: 'Cubism',
  style: `A synthetic cubist painting in the manner of Juan Gris's still lifes of the 1910s and 1920s.
- The dish and the things around it broken into clear, flat, interlocking planes and seen from several angles at once: the top and the side shown together in one image.
- Crisp geometric shapes with clean edges; flat areas of colour with little shading; a few planes filled with wood grain or a simple pattern.
- A calm palette of deep blues, warm browns, ochres, greys and black, with a few clear whites.
- The dish still recognisable at first glance.
- ${NO_TEXT} No newspaper.`,
  beside: 'painted the same way, broken into planes',
  last: LAST,
};

const POP: PictureStyle = {
  id: 'pop',
  label: 'Pop Art',
  style: '',
  variants: [
    {
      id: 'frosting',
      label: 'Frosting',
      flatGround: false,
      style: `A painting in American Pop Art style of the early 1960s, in which cakes and diner food are painted as bright, glorified objects.
- Thick, creamy, buttery oil paint laid on like frosting, the brushstrokes following the shape of the food.
- Bright, sunny colours; strong, clear light; the edges of the food and its shadows outlined with thin halos of pure blue, orange and turquoise.
- The dish shown simply, like an item in a display case.
- ${NO_TEXT}`,
    },
    {
      id: 'screen-print',
      label: 'Screen print',
      flatGround: true,
      style: `A Pop Art screen print from the 1960s.
- Flat areas of bold, unmixed colour (hot pink, orange, turquoise, lemon yellow), printed slightly out of register over the black outlines, as in a silkscreen.
- Strong black outlines and a few flat shadows; no brushstrokes, no gradients.
- The dish shown as a single iconic object.
- ${NO_TEXT} No brand names, no logos.`,
    },
    {
      id: 'sculpture',
      label: 'Sculpture',
      flatGround: true,
      style: `A photograph of a Pop Art sculpture of the 1960s, in a white gallery.
- The dish as an oversized soft sculpture, several metres long, sewn from stuffed canvas and glossy vinyl, slightly slumped, with visible stitched seams, resting on a low plinth.
- Bright, slightly exaggerated colours; clean white walls, a pale concrete floor, even gallery lighting with soft shadows.
- Seen at eye level from a little distance, so that its size is felt; no visitors in the room.
- ${NO_TEXT} No wall labels.`,
    },
  ],
  beside: 'made the same way',
  last: LAST,
};

const MODERN: PictureStyle = {
  id: 'modern',
  label: 'Modern',
  style: '',
  variants: [
    {
      id: 'abstract',
      label: 'Abstract',
      flatGround: true,
      style: `An abstract painting in the spirit of mid-20th-century geometric abstraction.
- The dish reduced to a few bold, simple shapes: rectangles, circles, arcs and stripes; no realistic detail, no depth.
- Large flat fields of strong colour taken from the dish's own colours, with one accent of cobalt blue, crisp edges, a little visible canvas texture.
- A balanced, asymmetric composition with plenty of open space; the dish should still be guessable from its shapes and colours.
- ${NO_TEXT}`,
    },
    {
      id: 'illustration',
      label: 'Illustration',
      flatGround: true,
      style: `A contemporary editorial illustration, as in a modern food magazine.
- Flat, simplified shapes without outlines, a subtle grain or risograph texture, a few soft gradients.
- A limited, fresh palette taken from the dish's own colours, with off-white.
- Playful and graphic, with long shadows.
- ${NO_TEXT}`,
    },
  ],
  beside: 'made the same way',
  last: LAST,
};

/** Written per scene by a language model, so it has no text here (api/_lib/scenes.ts). */
const SURPRISE: PictureStyle = {
  id: 'surprise',
  label: 'Creative',
  style: '',
  beside: '',
  last: '',
};

/** The styles in the order they are offered. */
export const PICTURE_STYLES: readonly PictureStyle[] = [BAROQUE, IMPRESSIONISM, CEZANNE, CUBISM, POP, MODERN, SURPRISE];

export const PICTURE_STYLE_IDS: readonly PictureStyleId[] = PICTURE_STYLES.map((s) => s.id);

/** The painted style, and the style of every picture made before the choice existed. */
export const DEFAULT_SKETCH_STYLE: PictureStyleId = 'cezanne';

/** Whether this is a style the app offers: false for `marker`, the retired first style. */
export function isPictureStyle(id: unknown): id is PictureStyleId {
  return typeof id === 'string' && PICTURE_STYLES.some((s) => s.id === id);
}

/**
 * Random (migration 0095): a person's own setting, never a style a picture is
 * painted in, so isPictureStyle() is false for it. Every recipe without a
 * style of its own shows one of the seven, drawn per recipe by
 * picture_view() from the person's `settings.sketch_seed`. Only a person's
 * own row may hold it; the admin's default (row 1) is always a style.
 */
export const RANDOM_STYLE = 'random' as const;

/** What a person's own `settings.sketch_style` may hold: a style, or Random. */
export type StyleSetting = PictureStyleId | typeof RANDOM_STYLE;

export function isStyleSetting(id: unknown): id is StyleSetting {
  return id === RANDOM_STYLE || isPictureStyle(id);
}

/**
 * The style a picture was made in, from its file name:
 * `sketches/<recipe id>-<style>-<8 hex>.<ext>`. `marker` for a file with no
 * style in its name (the first pictures) and for any word that is not one of
 * ours, such as the last group of a recipe id when there is no style: a
 * picture of unknown origin is read as the legacy one.
 */
export function styleOfFile(url: string): string {
  const match = /-([^-/]+)-[0-9a-f]{8}\.[a-z0-9]+(?:[?#].*)?$/i.exec(url);
  const word = match?.[1];
  return word && (isPictureStyle(word) || word === 'marker') ? word : 'marker';
}

/**
 * FNV-1a, 32 bits, then murmur3's finaliser: the same text gives the same
 * number on server and browser. FNV-1a alone mixes its low bits poorly, and a
 * remainder by 4, 5 or 6 reads only those: 300 recipes got 149 settings.
 */
export function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** The variant a scene is painted in for a style that has some, else null. Stable per scene. */
export function variantFor(styleId: PictureStyleId, sceneId: string): string | null {
  const variants = PICTURE_STYLES.find((s) => s.id === styleId)?.variants;
  if (!variants?.length) return null;
  return variants[hash(`${sceneId}:variant`) % variants.length].id;
}

/** "a", "a and b", "a, b and c". */
function listed(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

export interface PicturePromptInput {
  style: PictureStyleId;
  /** A variant id of that style; missing or unknown is the style's first. */
  variant?: string | null;
  /** Where and how the dish is seen: a scene's text. */
  scene: string;
  dishLook: string;
  ingredients?: readonly string[] | null;
}

/** The full prompt for one dish in one painted style; Creative has no fixed prompt and throws. */
export function picturePrompt(input: PicturePromptInput): string {
  const style = PICTURE_STYLES.find((s) => s.id === input.style);
  if (!style || style.id === 'surprise') throw new Error('Creative has no prompt of its own: it is written per scene.');
  const variant = style.variants ? style.variants.find((v) => v.id === input.variant) ?? style.variants[0] : null;
  const how = variant?.style ?? style.style;
  const scene = [`The scene: ${input.scene.trim()}`, variant?.flatGround ? "Keep the scene's viewpoint and moment; leave out its place." : null]
    .filter(Boolean).join(' ');
  const beside = (input.ingredients ?? []).map((i) => i.trim()).filter(Boolean);
  const ending = beside.length
    ? `Beside the dish, smaller and ${style.beside}: ${listed(beside)}. Laid loosely next to the dish, not on it. ${style.last}`
    : style.last;
  return [how, scene, `The dish: ${input.dishLook.trim()}`, ending].join('\n\n');
}

/** The fixed last paragraph of a Creative text. */
export function surpriseTail(): string {
  return `${NO_TEXT} Landscape, 4:3.`;
}

/**
 * The places the first pictures were set in (a still life after Cézanne, one
 * table, cloth, wall and light per recipe, picked by its id). A scene made
 * from such a picture keeps that text, and repainting it uses it again.
 */
const LEGACY_SETTING = {
  surface: [
    'a plain wooden table',
    'a dark wooden sideboard',
    'a worn kitchen table of light wood',
    'a small round table',
    'a stone ledge',
    'a rough table of dark, knotted wood',
  ],
  cloth: [
    'a white tablecloth with soft, heavy folds',
    'a blue-and-ochre patterned cloth, half pulled back',
    'no cloth',
    'a green-grey cloth draped over one edge',
    'a white cloth bunched up at the back',
  ],
  background: [
    'a muted blue-grey wall',
    'a warm ochre wall',
    'a deep green curtain',
    'a pale terracotta wall',
    'a dark brown panelled wall',
    'a pale wall with the edge of a window frame',
  ],
  light: [
    'in soft daylight from the left',
    'in warm afternoon light from the right',
    'in even, slightly grey daylight',
    'in low light from the left, with long soft shadows',
  ],
} as const;

/** The legacy setting sentence for a recipe, the same every time. */
export function legacySetting(recipeId: string): string {
  const pick = (name: keyof typeof LEGACY_SETTING) => LEGACY_SETTING[name][hash(`${recipeId}:${name}`) % LEGACY_SETTING[name].length];
  return `The dish stands on ${pick('surface')}, with ${pick('cloth')}, in front of ${pick('background')}, ${pick('light')}.`;
}
