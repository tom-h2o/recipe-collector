import { msg, t } from '../i18n';

/**
 * The supermarket aisles a generated shopping list is sorted into. The AI
 * writes these English names (SHOPPING_TEMPLATE, Step 2) and they are stored
 * in `shopping_list.category` and `pantry_items.category` as keys; what a
 * person reads is the label here, in the app's language. They used to be
 * shown as stored, so a German list had "Produce" and "Dairy & Eggs" over it.
 */
export const AISLE_LABELS: Record<string, string> = {
  'Produce': msg('Produce##aisle'),
  'Meat & Fish': msg('Meat & Fish##aisle'),
  'Dairy & Eggs': msg('Dairy & Eggs##aisle'),
  'Bakery': msg('Bakery##aisle'),
  'Pasta, Rice & Grains': msg('Pasta, Rice & Grains##aisle'),
  'Canned & Jarred': msg('Canned & Jarred##aisle'),
  'Condiments & Sauces': msg('Condiments & Sauces##aisle'),
  'Oils & Vinegars': msg('Oils & Vinegars##aisle'),
  'Spices & Herbs': msg('Spices & Herbs##aisle'),
  'Baking': msg('Baking##aisle'),
  'Frozen': msg('Frozen##aisle'),
  'Drinks': msg('Drinks##aisle'),
  'Other': msg('Other##shopping group'),
};

/** The aisle's name to show; a category the list does not know is shown as stored. */
export function aisleLabel(category: string, translate: (key: string) => string = t): string {
  const key = AISLE_LABELS[category];
  return key ? translate(key) : category;
}
