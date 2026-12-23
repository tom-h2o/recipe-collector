import { createPortal } from 'react-dom';
import { parseIngredients } from '@/lib/recipeUtils';
import { ingredientSections, sectionHeading } from '@/lib/ingredientGroups';
import type { Recipe, ShownIngredient } from '@/types';
import { withAsWritten } from '@/lib/amounts';
import { useT } from '@/i18n';
import { nutritionPerYieldText, yieldText } from '@/lib/yieldUnits';
import { cookTimePrintLabel } from '@/lib/cookLabel';

interface Props {
  recipe: Recipe;
  /** Ingredients as currently shown — scaled, translated, or AI-adjusted. */
  ingredients: ShownIngredient[];
  /** Servings the ingredients above correspond to, not the stored value. */
  servings: number;
  title?: string;
  description?: string | null;
  instructions?: string;
}

/**
 * The page that comes out of the printer, and out of "Save as PDF".
 *
 * A separate sheet rather than print rules over the drawer. Printing the drawer
 * gave a rounded card floating on a blurred backdrop, a decorative gradient
 * taking the top third, and the servings +/- buttons rendered as dead controls —
 * and taming that with `print:` utilities means every future style change to the
 * drawer can silently break the printed page. This markup exists only to be
 * printed, so what it produces is what it will keep producing.
 *
 * Portalled to <body> so it sits outside the dialog, which is what lets the
 * print rules in index.css hide everything else with a single selector.
 */
export function RecipePrintSheet({ recipe, ingredients, servings, title, description, instructions }: Props) {
  const t = useT();
  const list = ingredients.length ? ingredients : parseIngredients(recipe.ingredients);
  const steps = (instructions ?? recipe.instructions ?? '')
    .split(/\n+/)
    .map((s) => s.trim().replace(/^step\s*\d+[.:)]\s*/i, ''))
    .filter(Boolean);

  const totalMins = (recipe.prep_time_mins ?? 0) + (recipe.cook_time_mins ?? 0);
  const sections = ingredientSections(list);

  return createPortal(
    <article className="print-sheet" aria-hidden="true">
      <h1 className="print-sheet-title">{title || recipe.title}</h1>

      {(description ?? recipe.description) && (
        <p className="print-sheet-description">{description ?? recipe.description}</p>
      )}

      <p className="print-sheet-meta">
        {yieldText(servings, recipe.yield_unit)}
        {recipe.prep_time_mins ? ` · ${t('Prep {n} min', { n: recipe.prep_time_mins })}` : ''}
        {recipe.cook_time_mins ? ` · ${t(cookTimePrintLabel(recipe), { n: recipe.cook_time_mins })}` : ''}
        {totalMins > 0 ? ` · ${t('Total {n} min', { n: totalMins })}` : ''}
      </p>

      <section className="print-sheet-section">
        <h2 className="print-sheet-heading">{t('Ingredients')}</h2>
        {sections.map((section, s) => {
          const heading = sectionHeading(section, sections, t('Other ingredients'));
          return (
          <div key={s} className="print-sheet-part">
            {heading && <h3 className="print-sheet-part-heading">{heading}</h3>}
            <ul className="print-sheet-ingredients">
              {section.items.map(({ ingredient: ing, index }) => (
                <li key={index}>
                  {ing.amount ? <strong>{withAsWritten(ing)} </strong> : null}
                  {ing.name}
                  {ing.details ? `, ${ing.details}` : ''}
                </li>
              ))}
            </ul>
          </div>
          );
        })}
      </section>

      <section className="print-sheet-section">
        <h2 className="print-sheet-heading">{t('Instructions')}</h2>
        <ol className="print-sheet-steps">
          {steps.map((step, i) => <li key={i}>{step}</li>)}
        </ol>
      </section>

      {recipe.nutrition && (
        <section className="print-sheet-section">
          <h2 className="print-sheet-heading">{nutritionPerYieldText(recipe.yield_unit)}</h2>
          <table className="print-sheet-nutrition">
            <tbody>
              <tr><th>{t('Calories')}</th><td>{recipe.nutrition.calories} kcal</td></tr>
              <tr><th>{t('Protein')}</th><td>{recipe.nutrition.protein_g} g</td></tr>
              <tr><th>{t('Carbs')}</th><td>{recipe.nutrition.carbs_g} g</td></tr>
              <tr><th>{t('Fat')}</th><td>{recipe.nutrition.fat_g} g</td></tr>
              <tr><th>{t('Fibre')}</th><td>{recipe.nutrition.fiber_g} g</td></tr>
            </tbody>
          </table>
        </section>
      )}

      {(recipe.source_name || recipe.source_url) && (
        <p className="print-sheet-source">
          {/* On paper a link is only useful if it is written out. */}
          {t('Source: {source}', { source: recipe.source_name || recipe.source_url || '' })}
          {recipe.source_name && recipe.source_url ? ` — ${recipe.source_url}` : ''}
        </p>
      )}
    </article>,
    document.body,
  );
}
