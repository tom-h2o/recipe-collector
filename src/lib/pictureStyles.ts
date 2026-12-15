import { getLanguage, msg, t } from '@/i18n';
import { PICTURE_STYLES, RANDOM_STYLE, type PictureStyleId, type StyleSetting } from '../../shared/sketchPrompt';
import type { LinkedPerson, PictureView, Recipe, ScenePicture, SceneWithPictures } from '@/types';

/**
 * How the app names the styles of pictures and what is shown with them
 * (migration 0093). A style is named by its epoch, never by a painter. The
 * styles and their variants live in shared/sketchPrompt.ts, which the server
 * reads too and so cannot mark its text for translation; the labels are
 * repeated here with msg(), and src/lib/pictureStyles.test.ts holds the two
 * lists equal.
 */

const STYLE_LABELS: Record<string, string> = {
  baroque: msg('Baroque'),
  impressionism: msg('Impressionism'),
  cezanne: msg('Post-Impressionism'),
  cubism: msg('Cubism'),
  pop: msg('Pop Art'),
  modern: msg('Modern'),
  surprise: msg('Creative'),
  // The first style, no longer offered: pictures made in it stay as earlier scenes.
  marker: msg('Marker'),
  // Not a style but a setting (Settings' last row): every recipe gets one of the seven.
  [RANDOM_STYLE]: msg('Random'),
};

/** What the lexicon says of a style: its epoch, what its pictures look like and who is best known for it. English marked for translation; shown through styleEntry(). */
const STYLE_ENTRIES: Record<string, { era: string; text: string; known: string | null }> = {
  baroque: {
    era: msg('around 1600–1750'),
    text: msg('Dark, calm still lifes in oil, like the Dutch breakfast pieces of the 17th century: muted tones, deep shadows, gleaming silver, pewter and glass. The pictures here follow Willem Claesz. Heda.'),
    known: msg('Best-known painters: Rembrandt, Peter Paul Rubens, Johannes Vermeer, Caravaggio'),
  },
  impressionism: {
    era: msg('around 1860–1890'),
    text: msg('Quick, loose brushstrokes, bright light and fresh colours; things are suggested rather than drawn in detail. The pictures here follow the late still lifes of Édouard Manet.'),
    known: msg('Best-known painters: Claude Monet, Pierre-Auguste Renoir, Edgar Degas, Édouard Manet'),
  },
  cezanne: {
    era: msg('around 1880–1905'),
    text: msg('Short, slanting brushstrokes in small patches of colour, warm earth tones and solid, almost geometric shapes, as if seen from two sides at once. The pictures here follow the still lifes of Paul Cézanne.'),
    known: msg('Best-known painters: Paul Cézanne, Vincent van Gogh, Paul Gauguin, Georges Seurat'),
  },
  cubism: {
    era: msg('around 1907–1925'),
    text: msg('The dish broken into flat, interlocking planes and shown from several sides at once, in calm blues, browns and ochres. The pictures here follow the still lifes of Juan Gris.'),
    known: msg('Best-known painters: Pablo Picasso, Georges Braque, Juan Gris, Fernand Léger'),
  },
  pop: {
    era: msg('around 1955–1970'),
    text: msg('Everyday things made big and bold. Each scene gets one of three kinds: cake in paint as thick as frosting, a screen print in bright flat colours, or a giant soft sculpture in a gallery.'),
    known: msg('Best-known artists: Andy Warhol, Roy Lichtenstein, Wayne Thiebaud, Claes Oldenburg'),
  },
  modern: {
    era: msg('20th century to today'),
    text: msg('Two kinds: reduced to a few bold shapes and fields of colour, as in geometric abstraction, or a flat, playful illustration as in a food magazine today.'),
    known: msg('Best-known painters: Piet Mondrian, Josef Albers, Ellsworth Kelly'),
  },
  surprise: {
    era: msg('different every time'),
    text: msg('For every picture the AI comes up with an idea of its own, the style included. Anything can happen, surprises too.'),
    known: null,
  },
  [RANDOM_STYLE]: {
    era: msg('a different style for every recipe'),
    text: msg('Every recipe you have not chosen a style for shows a style picked at random, Creative included. Shuffle again deals them out anew.'),
    known: null,
  },
};

/** A style's epoch, text and best-known painters in the app's language (known is null for Creative and Random, which have no painters). */
export function styleEntry(id: StyleSetting): { era: string; text: string; known: string | null } {
  const e = STYLE_ENTRIES[id];
  return { era: t(e.era), text: t(e.text), known: e.known ? t(e.known) : null };
}

/**
 * A new deal for Random: a positive 31-bit integer for `settings.sketch_seed`,
 * which picture_view() draws each recipe's style by (migration 0095).
 */
export function newStyleSeed(): number {
  return 1 + Math.floor(Math.random() * (2 ** 31 - 1));
}

const VARIANT_LABELS: Record<string, string> = {
  frosting: msg('Frosting'),
  'screen-print': msg('Screen print'),
  sculpture: msg('Sculpture'),
  abstract: msg('Abstract'),
  illustration: msg('Illustration'),
};

/** For pictureStyles.test.ts. */
export const LABELS_FOR_TESTS = { STYLE_LABELS, VARIANT_LABELS };

/** The styles offered to paint, in order. `marker` is not among them. */
export const OFFERED_STYLES: readonly PictureStyleId[] = PICTURE_STYLES.map((s) => s.id);

/** A style's name in the app's language; an id the app does not know, as it is. */
export function styleLabel(id: string | null | undefined): string {
  if (!id) return '';
  const label = STYLE_LABELS[id];
  return label ? t(label) : id;
}

export function variantLabel(id: string | null | undefined): string {
  if (!id) return '';
  const label = VARIANT_LABELS[id];
  return label ? t(label) : id;
}

/** "Pop Art · Screen print", or the style alone. */
export function styleAndVariant(style: string | null | undefined, variant: string | null | undefined): string {
  return variant ? `${styleLabel(style)} · ${variantLabel(variant)}` : styleLabel(style);
}

/** The variant ids a style can be painted in on purpose (Pop Art, Modern); none for the others. */
export function variantsOf(style: string | null | undefined): string[] {
  return PICTURE_STYLES.find((s) => s.id === style)?.variants?.map((v) => v.id) ?? [];
}

/** A scene's short title in the app's language. */
export function sceneTitle(scene: Pick<SceneWithPictures, 'title_en' | 'title_de'>): string {
  return getLanguage() === 'de' ? scene.title_de || scene.title_en : scene.title_en || scene.title_de;
}

/** The styles a scene has a picture in: the offered ones in order, then any other (an old marker drawing). */
export function stylesOfScene(scene: SceneWithPictures): string[] {
  const have = new Set(scene.pictures.map((p) => p.style));
  return [...OFFERED_STYLES.filter((s) => have.has(s)), ...[...have].filter((s) => !(OFFERED_STYLES as readonly string[]).includes(s))];
}

/** A style's tile in the overview: painted, ordered in Batch mode and on its way, or neither. */
export type StyleTileState = 'painted' | 'waiting' | 'missing';

/**
 * The overview's row of styles: the seven offered ones in order (an earlier
 * marker drawing is not among them). Of each, the picture the person sees
 * (`chosen`, their view's `shown`), else the oldest; with none, whether a
 * batch job for it is waiting (`waiting`: the scene's waiting styles).
 */
export function styleTiles(
  scene: SceneWithPictures,
  chosen: Record<string, string> | null | undefined,
  waiting: string[],
): { style: PictureStyleId; picture: ScenePicture | null; state: StyleTileState }[] {
  return OFFERED_STYLES.map((style) => {
    const own = scene.pictures.filter((p) => p.style === style);
    const picture = own.find((p) => p.id === chosen?.[style]) ?? own[0] ?? null;
    const state: StyleTileState = picture ? 'painted' : waiting.includes(style) ? 'waiting' : 'missing';
    return { style, picture, state };
  });
}

/**
 * The row under the styles for one style of a scene. Pop Art and Modern:
 * every variant, with its picture or null where it is not painted (then any
 * picture of the style without a known variant). Creative: every idea painted
 * so far. Any other style: its pictures when there is more than one (painted
 * again before a style was painted once per scene), else none.
 */
export function variantTiles(scene: SceneWithPictures, style: PictureStyleId): { variant: string | null; picture: ScenePicture | null }[] {
  const own = scene.pictures.filter((p) => p.style === style);
  const variants = variantsOf(style);
  if (variants.length) {
    const known = variants.map((variant) => ({ variant, picture: own.find((p) => p.variant === variant) ?? null }));
    const rest = own.filter((p) => !p.variant || !variants.includes(p.variant)).map((p) => ({ variant: p.variant, picture: p }));
    return [...known, ...rest];
  }
  if (style === 'surprise' || own.length > 1) return own.map((p) => ({ variant: p.variant, picture: p }));
  return [];
}

/**
 * What a scene shows the moment it is tapped, before the choice is saved: the
 * wanted style's oldest picture (which is what anyone who has not chosen sees;
 * a choice of another scene is not known here), else the scene's oldest
 * picture. The view the server answers then replaces this guess.
 */
export function previewOfScene(scene: SceneWithPictures, wanted: string): ScenePicture | null {
  const byAge = [...scene.pictures].sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
  return byAge.find((p) => p.style === wanted) ?? byAge[0] ?? null;
}

/**
 * Up to four pictures of a scene, one per style, for a collage: the style
 * seen first, then the others in order. Of each style the picture the person
 * sees (`shown`), else the oldest, which is what anyone without a choice sees.
 */
export function collageOf(scene: SceneWithPictures, shown?: Record<string, string> | null, first?: string | null): string[] {
  const styles = stylesOfScene(scene);
  const ordered = first && styles.includes(first) ? [first, ...styles.filter((s) => s !== first)] : styles;
  return ordered.slice(0, 4).map((style) => {
    const chosen = shown?.[style] ? scene.pictures.find((p) => p.id === shown[style]) : undefined;
    return (chosen ?? scene.pictures.find((p) => p.style === style))!.url;
  });
}

/**
 * The recipe with the painting this person sees, from their view once it is
 * read: the open recipe follows a choice at once, before any list is read
 * again. Without a view (not read yet, or the table not there yet) the
 * recipe's own fields stand.
 */
export function recipeAsSeen<R extends Pick<Recipe, 'painting' | 'painting_over_photo' | 'cover_photo'>>(recipe: R, view: PictureView | null): R {
  if (!view) return recipe;
  return { ...recipe, painting: view.url, painting_over_photo: view.painting_over_photo, cover_photo: view.photo_url };
}

/**
 * The names of the people this person is connected with, by account id: the
 * name they gave them, else the part of the address before the @. The
 * browser cannot read anyone's account, so whoever made a scene is named only
 * if they are among these.
 */
export function peopleNames(people: LinkedPerson[]): Record<string, string> {
  const names: Record<string, string> = {};
  for (const person of people) {
    if (person.status !== 'accepted' || !person.userId) continue;
    const label = person.label?.trim();
    names[person.userId] = label && label.toLowerCase() !== person.email.toLowerCase() ? label : person.email.split('@')[0];
  }
  return names;
}

/** Who made a scene, for "by <name>": nobody named when it was the viewer, the server, or an account not among their connections. */
export function creatorName(createdBy: string | null | undefined, viewerId: string | null | undefined, names: Record<string, string>): string | null {
  if (!createdBy || createdBy === viewerId) return null;
  return names[createdBy] ?? null;
}
