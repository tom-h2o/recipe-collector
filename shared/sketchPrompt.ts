/**
 * The prompt for a picture of a dish: a style the admin chooses for every
 * picture (`settings.sketch_style`, migration 0092; Admin → System), the
 * dish's own look (`recipes.dish_look`, 0084), up to three raw ingredients
 * laid beside it (`recipes.sketch_ingredients`, 0091) and, for a painted
 * style, where it stands. Shared because the server sends it to the image
 * model (api/_lib/sketch.ts) and Admin shows it per recipe with Copy, to try
 * in an image model by hand.
 *
 * The ingredients are what a cookbook photo lays beside a dish to say what
 * kind it is: in black marker a chocolate mousse is a blob in a glass until a
 * broken bar of chocolate lies next to it.
 *
 * The setting is put together per recipe from one choice of each part
 * (surface, cloth, background, light), picked by the recipe's id: every
 * picture is painted the same way, but not on the same table in front of the
 * same wall. Picked, not left to the image model, which given the same style
 * paints the same room every time; and not asked of a language model, which
 * would cost a call per picture and has favourites of its own. The same
 * recipe gets the same setting each time it is drawn, so the copied prompt is
 * the prompt that is sent.
 */

export interface SketchSetting {
  surface: readonly string[];
  cloth: readonly string[];
  background: readonly string[];
  light: readonly string[];
}

export interface SketchStyle {
  id: string;
  /** Shown in Admin → System; English, translated in the app (src/i18n/de/admin.ts). */
  label: string;
  /** How every picture is made, whatever the dish. */
  style: string;
  /** Where the dish stands; none for a style drawn on empty paper. */
  setting?: SketchSetting;
  /**
   * Ink on paper: the server lays every picture on exactly this paper with
   * this ink (api/_lib/evenPaper.ts), since an image model gives each one a
   * paper of its own. #RRGGBB.
   */
  onPaper?: { paper: string; ink: string };
  /** How the ingredients beside the dish are made: "…, smaller and <beside>: …". */
  beside: string;
  /** The prompt's last sentence. */
  last: string;
}

const MARKER: SketchStyle = {
  id: 'marker',
  label: 'Black marker on paper',
  style: `A very simple drawing, like a quick doodle on a kitchen notepad.
- Drawn with a thick black felt-tip marker: bold, confident, slightly wobbly lines of one weight.
- On plain, light cream paper of one even colour: evenly lit, no shadows, no paper texture, no darker edges.
- Simple shapes, almost an icon, no shading, no hatching, no colour fills.
- No text, no letters, no numbers, no labels or printing on packaging, no people, no hands, no table or background.
- The dish centred, seen from slightly above, with plenty of empty paper around it. Landscape, 4:3.`,
  // A light cream, and the app's own dark text colour (--sk-on-surface).
  // The prompt asks for that paper in words, not as a colour code: image
  // models keep to neither, and a code in a prompt can come back written in
  // the picture. So the colour is set afterwards, on the server.
  onPaper: { paper: '#F2EBDC', ink: '#1B1C1A' },
  beside: 'drawn the same way, as in a cookbook photo',
  last: 'Nothing else in the picture.',
};

// Chosen by the owner on 2026-12-12, and the default.
const CEZANNE: SketchStyle = {
  id: 'cezanne',
  label: 'Still life after Cézanne',
  style: `An oil painting in the manner of Paul Cézanne's still lifes.
- Short, parallel, slanting brushstrokes laid side by side in small patches of colour; the shapes are built from colour, not from outlines, with a few dark blue contour lines left visible.
- Palette of warm ochres, oranges, earthy greens, deep Prussian blue and greyish whites.
- Solid, slightly heavy, geometric forms; the surface the dish stands on tilted a little towards the viewer, as if seen from two angles at once.
- No text, no letters, no numbers, no labels or printing on packaging, no people, no hands.
- The dish in the centre, seen from slightly above. Landscape, 4:3.`,
  setting: {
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
  },
  beside: 'painted the same way, as in a still life',
  last: 'No other objects.',
};

export const SKETCH_STYLES: readonly SketchStyle[] = [CEZANNE, MARKER];

/**
 * Until the admin chooses another (and before migration 0092): the painted
 * style, the owner's choice. The marker was the first style.
 */
export const DEFAULT_SKETCH_STYLE = CEZANNE.id;

export function isSketchStyle(id: unknown): id is string {
  return typeof id === 'string' && SKETCH_STYLES.some((s) => s.id === id);
}

/** The style with this id; anything else is the default. */
export function sketchStyleFor(id: unknown): SketchStyle {
  return SKETCH_STYLES.find((s) => s.id === id) ?? CEZANNE;
}

/**
 * FNV-1a, 32 bits, then murmur3's finaliser: the same text gives the same
 * number on server and browser. FNV-1a alone mixes its low bits poorly, and a
 * remainder by 4, 5 or 6 reads only those: 300 recipes got 149 settings.
 */
function hash(text: string): number {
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

/**
 * Where the dish stands in this recipe's picture, or null for a style that
 * has no setting. Each part is picked on its own, from the recipe's id.
 */
export function settingFor(style: SketchStyle, recipeId: string): string | null {
  const parts = style.setting;
  if (!parts) return null;
  const pick = (name: keyof SketchSetting) => parts[name][hash(`${recipeId}:${name}`) % parts[name].length];
  return `The dish stands on ${pick('surface')}, with ${pick('cloth')}, in front of ${pick('background')}, ${pick('light')}.`;
}

/** "a", "a and b", "a, b and c". */
function listed(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

export interface SketchPromptOptions {
  /** A style id; missing or unknown is the default. */
  style?: unknown;
  /** Picks the setting, for a style that has one. */
  recipeId?: string;
  /** The setting as written, in place of the one the id picks (Admin → Prompts). */
  setting?: string;
}

/** The full prompt for one dish, with the ingredients to lay beside it if any. */
export function sketchPrompt(
  dishLook: string,
  ingredients: readonly string[] | null = null,
  options: SketchPromptOptions = {},
): string {
  const style = sketchStyleFor(options.style);
  const beside = (ingredients ?? []).map((i) => i.trim()).filter(Boolean);
  const setting = style.setting
    ? options.setting ?? (options.recipeId ? settingFor(style, options.recipeId) : null)
    : null;
  const ending = beside.length
    ? `Beside the dish, smaller and ${style.beside}: ${listed(beside)}. Laid loosely next to the dish, not on it. ${style.last}`
    : style.last;
  return [style.style, `The dish: ${dishLook.trim()}`, setting, ending].filter(Boolean).join('\n\n');
}
