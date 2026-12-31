import { cn } from '@/lib/utils';
import { perYieldText } from '@/lib/yieldUnits';
import type { ReactNode } from 'react';
import { Clock, ExternalLink } from 'lucide-react';
import type { Nutrition } from '@/types';
import { useT } from '@/i18n';
import { cookTimeLabel } from '@/lib/cookLabel';
import { hasGroups, ingredientSections, sectionHeading } from '@/lib/ingredientGroups';

/**
 * The pieces a recipe is drawn from, shared by the recipe drawer
 * (`RecipeDetail`) and the admin's view of someone's recipe
 * (`AdminRecipeView`). They used to exist only inside the drawer, so the admin
 * view borrowed the public share page instead, pitch to strangers included.
 * Restyle a piece here and both change together.
 */

/** The picture across the top, or the title's first letter on a soft gradient. */
/**
 * The picture at the top of a recipe. Without a photo it is a short band with
 * the first letter, at every width: a full-height placeholder pushed the title
 * and the ingredients half a phone screen down for a letter.
 */
export function RecipeHero({ imageUrl, title, className, label }: {
  imageUrl?: string | null;
  title: string;
  className?: string;
  /** Laid over the picture's lower edge: what the picture is, when that is worth saying (StyleLabel). */
  label?: ReactNode;
}) {
  return (
    <div
      data-hero={imageUrl ? 'photo' : 'placeholder'}
      className={cn('w-full h-32 sm:h-44 md:h-64 overflow-hidden shrink-0 rounded-t-3xl relative', className, !imageUrl && 'h-24 sm:h-28 md:h-32')}
    >
      {imageUrl ? (
        <img src={imageUrl} className="w-full h-full object-cover" alt={title} />
      ) : (
        <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-sk-primary-fixed via-sk-surface-low to-sk-surface-highest dark:from-primary/20 dark:via-muted dark:to-muted">
          <span className="text-6xl sm:text-7xl font-serif font-normal text-sk-primary/20 dark:text-primary/15 select-none leading-none">
            {title?.[0]?.toUpperCase() ?? '?'}
          </span>
        </div>
      )}
      {imageUrl && label}
    </div>
  );
}

/**
 * Ingredients, method and nutrition. From `md` the ingredients and the
 * nutrition share the left column beside the method; below it, one column in
 * the order a cook needs them: ingredients, then the steps, then nutrition.
 * The nutrition used to sit under the ingredients on a phone too, so the
 * steps began after four tiles of numbers. The method spans both rows and the
 * second row is `1fr`, so a long method does not open a gap between the
 * ingredients and the nutrition.
 */
export function RecipeColumns({ ingredients, method, nutrition }: { ingredients: ReactNode; method: ReactNode; nutrition?: ReactNode }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-7 md:grid-rows-[auto_1fr] gap-x-8 gap-y-8 md:gap-y-0">
      <div data-recipe-part="ingredients" className="md:col-span-3 min-w-0">{ingredients}</div>
      <div data-recipe-part="method" className="md:col-span-4 md:row-span-2 min-w-0">{method}</div>
      {nutrition && <div data-recipe-part="nutrition" className="md:col-span-3 min-w-0 -mt-4 md:mt-0">{nutrition}</div>}
    </div>
  );
}

/** The small capitals over Ingredients, Instructions and the like. */
export function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <h3 className="font-sans text-xs font-semibold uppercase tracking-widest text-sk-outline dark:text-muted-foreground mb-4">
      {children}
    </h3>
  );
}

/** A faint rule between the sections below the method. */
export function SectionRule({ className = 'mb-6' }: { className?: string }) {
  return <div className={`h-px bg-gradient-to-r from-transparent via-sk-outline-variant/20 to-transparent ${className}`} />;
}

/**
 * An amount that may wrap, but never between its number and its unit: "800 g"
 * stays whole, "4 Scheiben (à 180 g)" breaks before the bracket.
 */
function wrappableAmount(amount: string): string {
  return amount.replace(/^(\S+) (\S+)/, '$1\u00A0$2');
}

type IngredientRow = { amount?: string | null; asWritten?: string | null; estimated?: boolean; name: string; details?: string | null; group?: string | null };

/**
 * Ingredients as tonal rows, amount first; no dividers. The amount column is
 * a fixed share of the width and wraps: it was `nowrap`, and on a narrow
 * phone a long amount pushed the names past the table's edge, where the
 * rounded card cut them off.
 */
function IngredientRows({ rows }: { rows: IngredientRow[] }) {
  const t = useT();
  return (
    <div className="rounded-xl overflow-hidden bg-sk-surface-low dark:bg-muted">
      <table className="w-full table-fixed text-sm">
        <tbody>
          {rows.map((ing, i) => (
            <tr key={i} className={i % 2 === 0 ? 'bg-sk-surface-low dark:bg-muted' : 'bg-white dark:bg-card/50'}>
              <td className="py-2.5 pl-4 pr-2 align-top font-semibold font-sans text-sk-primary dark:text-primary break-words w-[36%]">
                {ing.amount ? wrappableAmount(ing.amount) : '—'}
                {ing.asWritten && (
                  <span data-as-written className="block text-xs font-normal text-sk-on-surface-variant dark:text-muted-foreground">
                    {ing.asWritten}
                  </span>
                )}
                {ing.estimated && (
                  <span data-ai-estimate className="block text-xs font-normal italic text-sk-on-surface-variant dark:text-muted-foreground">
                    {t('AI estimate')}
                  </span>
                )}
              </td>
              <td className="py-2.5 pl-2 pr-4 align-top font-sans text-sk-on-surface dark:text-foreground break-words">
                {ing.name}
                {ing.details ? <span className="text-sk-on-surface-variant dark:text-muted-foreground">, {ing.details}</span> : ''}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * A recipe divided into parts (dough, filling, crumble) gets a heading per
 * part over its own rows; one that is not looks exactly as it always did.
 * The heading is the amounts' green, in their font, lined up with them and
 * followed by a hairline: in the serif it read as a stray note beside the
 * list rather than a heading of it.
 */
export function IngredientTable({ ingredients }: { ingredients: IngredientRow[] }) {
  const t = useT();
  if (!hasGroups(ingredients)) return <IngredientRows rows={ingredients} />;
  const sections = ingredientSections(ingredients);
  return (
    <div className="space-y-4" data-ingredient-sections>
      {sections.map((section, s) => {
        const heading = sectionHeading(section, sections, t('Other ingredients'));
        return (
        <section key={s} aria-label={heading}>
          <h4 className="flex items-center gap-3 px-4 mb-2 font-sans text-[15px] font-semibold leading-snug text-sk-primary dark:text-primary">
            {heading}
            <span aria-hidden="true" className="h-px flex-1 bg-current opacity-25" />
          </h4>
          <IngredientRows rows={section.items.map((item) => item.ingredient)} />
        </section>
        );
      })}
    </div>
  );
}

/**
 * Four tiles, per serving (or per piece, loaf… as the recipe counts, 0088). Never multiplied when the recipe is scaled: the
 * figures are per serving (NUTRITION_TEMPLATE has the model divide by the
 * number of servings), and a serving does not change with the size of the
 * batch. Scaling them once made 8 servings report twice the calories each.
 */
export function NutritionTiles({ nutrition, yieldUnit }: { nutrition: Nutrition; yieldUnit?: unknown }) {
  const t = useT();
  const fmt = (v: number) => Math.round(v);
  return (
    <div className="mt-4">
      <p className="font-sans text-[10px] font-semibold uppercase tracking-widest text-sk-outline dark:text-muted-foreground mb-2">
        {perYieldText(yieldUnit)}
      </p>
      <div className="grid grid-cols-2 gap-2">
        {[
          { label: t('Calories'), value: fmt(nutrition.calories), unit: 'kcal' },
          { label: t('Protein'), value: fmt(nutrition.protein_g), unit: 'g' },
          { label: t('Carbs'), value: fmt(nutrition.carbs_g), unit: 'g' },
          { label: t('Fat'), value: fmt(nutrition.fat_g), unit: 'g' },
        ].map((stat) => (
          <div key={stat.label} className="rounded-xl p-2.5 text-center bg-sk-surface-low dark:bg-muted">
            <div className="font-sans text-lg font-bold text-sk-primary dark:text-primary">
              {stat.value}<span className="text-xs font-medium ml-0.5 text-sk-on-surface-variant">{stat.unit}</span>
            </div>
            <div className="font-sans text-[10px] uppercase tracking-widest font-semibold text-sk-outline dark:text-muted-foreground mt-0.5">{stat.label}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** The method, one numbered circle per step; a leading "Step 3:" is dropped, the circle says it. */
export function StepList({ steps }: { steps: string[] }) {
  return (
    <ol className="space-y-5">
      {steps.map((step, i) => (
        <li key={i} className="flex gap-4">
          <span className="shrink-0 w-7 h-7 rounded-full bg-sk-primary-fixed dark:bg-primary/20 text-sk-on-primary-fixed dark:text-primary flex items-center justify-center text-sm font-bold font-sans mt-0.5">
            {i + 1}
          </span>
          <p className="font-sans text-sk-on-surface dark:text-foreground leading-relaxed">
            {step.replace(/^step\s*\d+[.:)]\s*/i, '')}
          </p>
        </li>
      ))}
    </ol>
  );
}

/**
 * Prep and cook time, whichever are known; nothing when neither is. The second
 * says "Bake" for a recipe tagged Baking (`cookTimeLabel`).
 */
export function RecipeTimes({ prep, cook, tags }: { prep?: number | null; cook?: number | null; tags?: readonly string[] | null }) {
  const t = useT();
  const hasPrep = prep != null && prep > 0;
  const hasCook = cook != null && cook > 0;
  if (!hasPrep && !hasCook) return null;
  return (
    <div className="inline-flex items-center gap-1.5 text-sm font-sans text-sk-on-surface-variant dark:text-muted-foreground">
      <Clock className="w-4 h-4" />
      {hasPrep && <span>{t('Prep {n}m', { n: prep })}</span>}
      {hasPrep && hasCook && <span className="text-sk-outline-variant">·</span>}
      {hasCook && <span>{t(cookTimeLabel({ tags }), { n: cook })}</span>}
    </div>
  );
}

/** The site's name, or failing that its host, for a link back to where the recipe came from. */
function sourceLabel(sourceUrl?: string | null, sourceName?: string | null): string | null {
  if (sourceName) return sourceName;
  if (!sourceUrl) return null;
  try {
    return new URL(sourceUrl).hostname.replace(/^www\./, '');
  } catch {
    return sourceUrl;
  }
}

/** Where the recipe came from: a link when there is an address, plain text when only a name. */
export function SourceLink({ sourceUrl, sourceName }: { sourceUrl?: string | null; sourceName?: string | null }) {
  const label = sourceLabel(sourceUrl, sourceName);
  if (!label) return null;
  return sourceUrl ? (
    <a href={sourceUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-sm font-sans text-sk-outline hover:text-sk-primary dark:hover:text-primary transition-colors">
      <ExternalLink className="w-3.5 h-3.5" />
      {label}
    </a>
  ) : (
    <span className="inline-flex items-center gap-1.5 text-sm font-sans text-sk-outline">
      <ExternalLink className="w-3.5 h-3.5" />
      {label}
    </span>
  );
}
