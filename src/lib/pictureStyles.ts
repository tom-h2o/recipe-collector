import { getLanguage, msg, t } from '@/i18n';
import { PICTURE_STYLES, type PictureStyleId } from '../../shared/sketchPrompt';
import type { LinkedPerson, PictureView, Recipe, SceneWithPictures } from '@/types';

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
  surprise: msg('Surprise me'),
  // The first style, no longer offered: pictures made in it stay as earlier scenes.
  marker: msg('Marker'),
};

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
