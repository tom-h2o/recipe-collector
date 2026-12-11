import { Cake, CakeSlice, Cookie, Package, Users, Wheat, type LucideProps } from 'lucide-react';
import { yieldUnitOf } from '../../../shared/yieldUnits';

const ICONS = { servings: Users, pieces: Cookie, loaf: Wheat, cake: Cake, tray: CakeSlice, jar: Package } as const;

/**
 * The picture beside a recipe's number: people for servings, a cookie for
 * pieces and so on, so "50" beside it does not read as fifty people.
 */
export function YieldIcon({ unit, ...props }: { unit: unknown } & LucideProps) {
  const Icon = ICONS[yieldUnitOf(unit)];
  return <Icon aria-hidden="true" {...props} />;
}
