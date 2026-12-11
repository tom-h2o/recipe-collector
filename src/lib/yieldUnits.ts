import { t, tn, msg } from '@/i18n';
import { yieldUnitOf, type YieldUnit } from '../../shared/yieldUnits';

/**
 * A recipe's number with what it counts, in the reader's language (migration
 * 0088). Servings keep the wording they always had; the other units say what
 * the recipe makes.
 */
export function yieldText(count: number, unit: unknown): string {
  switch (yieldUnitOf(unit)) {
    case 'pieces': return tn(count, 'Makes {n} piece', 'Makes {n} pieces');
    case 'loaf': return tn(count, 'Makes {n} loaf', 'Makes {n} loaves');
    case 'cake': return tn(count, 'Makes {n} cake', 'Makes {n} cakes');
    case 'tray': return tn(count, 'Makes {n} tray', 'Makes {n} trays');
    case 'jar': return tn(count, 'Makes {n} jar', 'Makes {n} jars');
    default: return tn(count, 'Serves {n}##one', 'Serves {n}');
  }
}

/** The short form on a recipe card. */
export function yieldShort(count: number, unit: unknown): string {
  switch (yieldUnitOf(unit)) {
    case 'pieces': return t('{n} pcs##card', { n: count });
    case 'loaf': return tn(count, '{n} loaf##card', '{n} loaves##card');
    case 'cake': return tn(count, '{n} cake##card', '{n} cakes##card');
    case 'tray': return tn(count, '{n} tray##card', '{n} trays##card');
    case 'jar': return tn(count, '{n} jar##card', '{n} jars##card');
    default: return t('Serves {n}##card', { n: count });
  }
}

/** The word after a number the reader changes: "4 servings", "25 pieces". */
export function yieldWord(count: number, unit: unknown): string {
  const one = count === 1;
  switch (yieldUnitOf(unit)) {
    case 'pieces': return one ? t('piece') : t('pieces');
    case 'loaf': return one ? t('loaf') : t('loaves');
    case 'cake': return one ? t('cake') : t('cakes');
    case 'tray': return one ? t('tray') : t('trays');
    case 'jar': return one ? t('jar') : t('jars');
    default: return one ? t('serving') : t('servings');
  }
}

/** A number of something with its word: "4 servings", "25 pieces". */
export function yieldCount(count: number, unit: unknown): string {
  switch (yieldUnitOf(unit)) {
    case 'pieces': return tn(count, '{n} piece', '{n} pieces');
    case 'loaf': return tn(count, '{n} loaf', '{n} loaves');
    case 'cake': return tn(count, '{n} cake', '{n} cakes');
    case 'tray': return tn(count, '{n} tray', '{n} trays');
    case 'jar': return tn(count, '{n} jar', '{n} jars');
    default: return tn(count, '{n} serving', '{n} servings');
  }
}

/**
 * The heading over the nutrition figures. They are per one of the unit: the
 * estimate divides the whole recipe by its number (NUTRITION_TEMPLATE).
 */
export function perYieldText(unit: unknown): string {
  switch (yieldUnitOf(unit)) {
    case 'pieces': return t('Per piece');
    case 'loaf': return t('Per loaf');
    case 'cake': return t('Per cake');
    case 'tray': return t('Per tray');
    case 'jar': return t('Per jar');
    default: return t('Per serving');
  }
}

/** The same heading on the printed sheet. */
export function nutritionPerYieldText(unit: unknown): string {
  switch (yieldUnitOf(unit)) {
    case 'pieces': return t('Nutrition, per piece');
    case 'loaf': return t('Nutrition, per loaf');
    case 'cake': return t('Nutrition, per cake');
    case 'tray': return t('Nutrition, per tray');
    case 'jar': return t('Nutrition, per jar');
    default: return t('Nutrition, per serving');
  }
}

/** The choices in the editor, in the order a cook thinks of them. */
export const YIELD_UNIT_OPTIONS: { value: YieldUnit; label: string }[] = [
  { value: 'servings', label: msg('Servings') },
  { value: 'pieces', label: msg('Pieces') },
  { value: 'loaf', label: msg('Loaf') },
  { value: 'cake', label: msg('Cake') },
  { value: 'tray', label: msg('Tray') },
  { value: 'jar', label: msg('Jar') },
];
