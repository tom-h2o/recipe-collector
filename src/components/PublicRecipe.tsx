import { useEffect, useMemo, useState } from 'react';
import { Flame, Printer, Minus, Plus, RotateCcw, ArrowRight, Languages, Thermometer } from 'lucide-react';
import { RecipeColumns, RecipeHero, SectionLabel, IngredientTable, NutritionTiles, StepList, RecipeTimes, SourceLink } from '@/components/recipe/RecipeParts';
import { parseIngredients } from '@/lib/recipeUtils';
import { shownAmount } from '@/lib/amounts';
import { withGroupFrom } from '@/lib/ingredientGroups';
import { convertTemperaturesInText } from '@/lib/temperatureUtils';
import { CookMode } from '@/components/CookMode';
import { SpeisekammerLogo } from '@/components/SpeisekammerLogo';
import { usePrintTitle } from '@/hooks/usePrintTitle';
import { supabase } from '@/lib/supabase';
import { LANGUAGES } from '@/lib/constants';
import { APP_NAME, AUTHOR_NAME, AUTHOR_URL, CAPABILITY_GROUPS, capabilityText } from '@/lib/appInfo';
import { getLanguage, useT } from '@/i18n';
import { yieldText } from '@/lib/yieldUnits';
import { YieldIcon } from '@/components/recipe/YieldIcon';
import { cookButtonLabel } from '@/lib/cookLabel';
import { rich } from '@/i18n/rich';
import { isSignupOpen } from '@/lib/signupOpen';
import type { CookShown, Ingredient, Recipe } from '@/types';
import { recipePicture } from '../../shared/recipePicture';

/**
 * A handful of highlights for the guest, taken from the same list the About
 * page renders so the two cannot drift. One per group, which keeps the pitch
 * short and still covers the span of the app.
 */
const HIGHLIGHTS = CAPABILITY_GROUPS.map((g) => g.items[0]);

interface SharedTranslation {
  language_code: string;
  title: string;
  description: string | null;
  instructions: string;
  ingredients: Ingredient[];
}

interface SharedImage {
  url: string;
  source: string;
  sort_order: number;
}

interface Props {
  recipe: Recipe;
  /**
   * The share token, when this page was reached through a public link. The
   * gallery and the cached translations hang off it; the legacy /recipe/:id
   * route has no token and simply goes without them.
   */
  shareToken?: string | null;
}

/**
 * The page behind a public share link. Rendered for visitors with no account,
 * so everything here must work without auth: scaling, unit conversion and
 * cook mode are client-side maths, and the translations are ones the owner
 * already paid for, read straight from the cache.
 *
 * No AI endpoint is reachable from this page. They all require a Bearer token
 * and are rate-limited per user, so a guest can read a translation that exists
 * but can never cause one to be made.
 */
export function PublicRecipe({ recipe, shareToken }: Props) {
  const t = useT();
  const signupOpen = isSignupOpen();
  const baseServings = recipe.original_servings || recipe.servings || 1;
  const [servings, setServings] = useState(baseServings);
  const [isCookMode, setIsCookMode] = useState(false);
  const [unit, setUnit] = useState<'C' | 'F'>('C');
  const [language, setLanguage] = useState<string | null>(null);
  const [translations, setTranslations] = useState<SharedTranslation[]>([]);
  const [images, setImages] = useState<SharedImage[]>([]);
  const [activeImage, setActiveImage] = useState(0);

  // The gallery and the cached translations, both keyed on the share token.
  useEffect(() => {
    if (!shareToken) return;
    let cancelled = false;

    supabase.rpc('get_shared_recipe_images', { p_token: shareToken }).then(({ data }) => {
      if (!cancelled && Array.isArray(data)) setImages(data as SharedImage[]);
    });
    supabase.rpc('get_shared_recipe_translations', { p_token: shareToken }).then(({ data }) => {
      if (!cancelled && Array.isArray(data)) setTranslations(data as SharedTranslation[]);
    });

    return () => { cancelled = true; };
  }, [shareToken]);

  const active = useMemo(
    () => translations.find((tr) => tr.language_code === language) ?? null,
    [translations, language],
  );

  const scale = servings / baseServings;
  const isScaled = servings !== baseServings;

  const title = active?.title ?? recipe.title;
  const description = active?.description ?? recipe.description;

  // The number is the original's in every language (src/lib/amounts.ts), and
  // a guest sees cups, ounces and pounds in metric, marked with ≈.
  const displayIngredients = useMemo(() => {
    const original = parseIngredients(recipe.ingredients);
    const base = parseIngredients(active?.ingredients ?? recipe.ingredients);
    return base.map((i, index) => {
      const own = original[index];
      const shown = shownAmount({
        original: own?.amount ?? i.amount ?? '',
        translated: active ? i.amount : undefined,
        name: `${own?.name ?? ''} ${i.name}`,
        details: `${own?.details ?? ''} ${i.details ?? ''}`,
        scale,
        to: active?.language_code ?? getLanguage(),
        system: 'metric',
        cupGrams: own?.cup_grams,
      });
      return {
        ...i,
        group: own ? withGroupFrom(i, own) : (i.group ?? ''),
        amount: shown.amount,
        ...(shown.asWritten ? { asWritten: shown.asWritten } : {}),
        ...(shown.estimated ? { estimated: true } : {}),
        details: i.details ? convertTemperaturesInText(i.details, unit) : i.details,
      };
    });
  }, [active, recipe.ingredients, scale, unit]);

  const instructions = convertTemperaturesInText(active?.instructions ?? recipe.instructions, unit) ?? '';
  const steps = instructions.split(/\n+/).map((s) => s.trim()).filter(Boolean);

  // Browsers name a "Save as PDF" file after the tab, so without this a guest's
  // export arrives called "Speisekammer — Your recipes, in one place.pdf".
  usePrintTitle(title);

  // Cook mode is handed what this page shows, scaled, translated and
  // unit-converted; otherwise stepping into it silently reverts all three.
  const cookShown: CookShown = { title, ingredients: displayIngredients, instructions };

  // A drawing first when the cover is not the dish (a handwritten card, 0085);
  // the photos follow it.
  const picture = recipePicture(recipe);
  const sketchFirst = picture?.kind === 'sketch' ? [{ url: picture.url, source: 'upload', sort_order: -1 }] : [];
  const heroImages = images.length > 0
    ? [...sketchFirst, ...images]
    : (picture ? [{ url: picture.url, source: 'upload', sort_order: 0 }] : []);
  const hero = heroImages[Math.min(activeImage, heroImages.length - 1)];
  const offeredLanguages = LANGUAGES.filter((l) => translations.some((tr) => tr.language_code === l.code));

  const chip = (on: boolean) => `px-3 py-1.5 rounded-full text-sm font-sans font-semibold transition-colors ${
    on
      ? 'bg-sk-primary-fixed/50 dark:bg-primary/20 text-sk-primary dark:text-primary'
      : 'text-sk-on-surface-variant dark:text-muted-foreground hover:text-sk-primary dark:hover:text-primary'
  }`;

  return (
    <>
    {/* Drawn from the same parts as the recipe inside the app (RecipeParts):
        the picture, serif title, one labelled Cook button, ingredient table,
        nutrition tiles and numbered steps. It used to be a layout of its own,
        whose title and buttons shared one row: on a phone the title pushed
        Cook and Print off the right edge. */}
    <article className="max-w-3xl mx-auto bg-white dark:bg-card rounded-3xl overflow-hidden shadow-ambient ring-1 ring-sk-outline-variant/30 dark:ring-border print:shadow-none print:ring-0 print:w-full break-inside-avoid">
      <RecipeHero imageUrl={hero?.url} title={title} />
      {heroImages.length > 1 && (
        <div className="print:hidden flex gap-2 px-4 sm:px-6 md:px-10 pt-3 overflow-x-auto scrollbar-none">
          {heroImages.map((img, idx) => (
            <button
              key={img.url}
              onClick={() => setActiveImage(idx)}
              aria-label={t('Show photo {n}', { n: idx + 1 })}
              aria-current={idx === activeImage}
              className={`shrink-0 rounded-xl overflow-hidden border-2 transition-colors ${
                idx === activeImage ? 'border-sk-primary dark:border-primary' : 'border-transparent hover:border-sk-outline-variant'
              }`}
            >
              <img src={img.url} className="w-14 h-14 object-cover" alt="" />
            </button>
          ))}
        </div>
      )}

      <div className="p-4 sm:p-6 md:p-10 space-y-6 sm:space-y-8">
        <header className="space-y-3">
          <h1 className="font-serif text-2xl sm:text-3xl md:text-[2.25rem] font-bold tracking-tight text-sk-on-surface dark:text-foreground leading-tight break-words">
            {title}
          </h1>

          {/* The actions on a row of their own, under the title. */}
          <div className="print:hidden flex items-center gap-2 flex-wrap pt-1">
            <button
              onClick={() => setIsCookMode(true)}
              className="inline-flex items-center gap-2 pl-4 pr-5 py-2.5 rounded-full bg-sk-primary hover:bg-sk-primary-container dark:bg-primary dark:hover:bg-primary/90 text-white dark:text-primary-foreground font-semibold font-sans text-sm transition-colors"
            >
              <Flame className="w-4 h-4" /> {t(cookButtonLabel(recipe))}
            </button>
            <button
              onClick={() => window.print()}
              aria-label={t('Print this recipe')}
              title={t('Print this recipe')}
              className="p-2.5 rounded-full text-sk-on-surface-variant dark:text-muted-foreground hover:text-sk-primary dark:hover:text-primary hover:bg-sk-surface-low dark:hover:bg-muted transition-colors"
            >
              <Printer className="w-5 h-5" />
            </button>
            <button
              onClick={() => setUnit((u) => (u === 'C' ? 'F' : 'C'))}
              aria-label={unit === 'C' ? t('Show temperatures in Fahrenheit') : t('Show temperatures in Celsius')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full text-sm font-sans font-semibold text-sk-on-surface-variant dark:text-muted-foreground hover:text-sk-primary dark:hover:text-primary hover:bg-sk-surface-low dark:hover:bg-muted transition-colors"
            >
              <Thermometer className="w-4 h-4" /> °{unit}
            </button>
          </div>

          {/* Servings and what is known about the recipe. Printed output keeps
              whatever the reader chose. */}
          <div className="flex items-center gap-x-3 gap-y-2 flex-wrap pt-1">
            <div className="inline-flex items-center gap-2 bg-sk-primary-fixed/30 dark:bg-primary/15 rounded-full px-2 py-1 text-sm font-sans font-semibold text-sk-primary dark:text-primary">
              <YieldIcon unit={recipe.yield_unit} className="w-4 h-4 ml-1" />
              <button
                onClick={() => setServings((s) => Math.max(1, s - 1))}
                disabled={servings <= 1}
                aria-label={t('Fewer servings')}
                className="print:hidden w-7 h-7 inline-flex items-center justify-center rounded-full bg-white/70 dark:bg-card/60 hover:bg-white dark:hover:bg-card disabled:opacity-40 transition-colors"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span aria-live="polite" className="px-1">{yieldText(servings, recipe.yield_unit)}</span>
              <button
                onClick={() => setServings((s) => s + 1)}
                aria-label={t('More servings')}
                className="print:hidden w-7 h-7 inline-flex items-center justify-center rounded-full bg-white/70 dark:bg-card/60 hover:bg-white dark:hover:bg-card transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
            {isScaled && (
              <button
                onClick={() => setServings(baseServings)}
                className="print:hidden inline-flex items-center gap-1.5 text-sm font-sans font-medium text-sk-on-surface-variant dark:text-muted-foreground hover:text-sk-primary dark:hover:text-primary transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" /> {t('Reset to {n}', { n: baseServings })}
              </button>
            )}
            <RecipeTimes prep={recipe.prep_time_mins} cook={recipe.cook_time_mins} tags={recipe.tags} />
            <SourceLink sourceUrl={recipe.source_url} sourceName={recipe.source_name} />
          </div>

          {offeredLanguages.length > 0 && (
            <div className="print:hidden flex items-center gap-1 flex-wrap">
              <Languages className="w-4 h-4 mr-1 text-sk-outline dark:text-muted-foreground" aria-hidden="true" />
              <button onClick={() => setLanguage(null)} className={chip(language === null)}>{t('Original')}</button>
              {offeredLanguages.map((l) => (
                <button key={l.code} onClick={() => setLanguage(l.code)} className={chip(language === l.code)}>
                  {l.flag} {l.label}
                </button>
              ))}
            </div>
          )}

          {description && (
            <p className="font-serif text-base font-normal text-sk-on-surface-variant dark:text-muted-foreground leading-relaxed pt-1 italic">
              {description}
            </p>
          )}
        </header>

        <RecipeColumns
          ingredients={<>
            <SectionLabel>{t('Ingredients')}</SectionLabel>
            <IngredientTable ingredients={displayIngredients} />
          </>}
          method={<>
            <SectionLabel>{t('Instructions')}</SectionLabel>
            <StepList steps={steps} />
          </>}
          /* Per serving, so deliberately not scaled. */
          nutrition={recipe.nutrition && <NutritionTiles nutrition={recipe.nutrition} yieldUnit={recipe.yield_unit} />}
        />
      </div>

      <CookMode recipe={recipe} shown={cookShown} isOpen={isCookMode} onClose={() => setIsCookMode(false)} />
    </article>

    {/*
      The pitch. print:hidden throughout — someone printing this wants the
      recipe for the kitchen wall, not an advert for the app.
    */}
    <aside aria-label={t('About this app')} className="print:hidden max-w-3xl mx-auto mt-6 sm:mt-10 space-y-6">
      <div className="bg-white dark:bg-card ring-1 ring-sk-outline-variant/30 dark:ring-border rounded-3xl p-5 sm:p-8 md:p-10 space-y-6 sm:space-y-8">
        <div className="space-y-3">
          <div className="flex items-center gap-3">
            <SpeisekammerLogo size={32} />
            <h2 className="wordmark text-3xl text-sk-primary dark:text-primary">
              {APP_NAME}
            </h2>
          </div>
          <p className="font-sans text-sm sm:text-base text-sk-on-surface-variant dark:text-muted-foreground leading-relaxed">
            {t('Someone sent you this from their Speisekammer. It is where they keep every recipe worth cooking twice — pulled in from links, cookbook photos and PDFs, then searchable, scalable and ready for the week ahead.')}
            {signupOpen ? ` ${t('You can have one too.')}` : ''}
          </p>
        </div>

        <ul className="grid sm:grid-cols-2 gap-x-8 gap-y-5">
          {HIGHLIGHTS.map((item) => {
            const Icon = item.icon;
            const { title: itemTitle, blurb } = capabilityText(item, t);
            return (
              <li key={item.title} className="flex gap-3">
                <span className="shrink-0 w-9 h-9 rounded-full bg-sk-primary-fixed/50 dark:bg-primary/15 flex items-center justify-center">
                  <Icon className="w-4 h-4 text-sk-primary dark:text-primary" />
                </span>
                <div className="space-y-0.5 min-w-0">
                  <h3 className="font-sans text-sm font-semibold text-sk-on-surface dark:text-foreground leading-snug">{itemTitle}</h3>
                  <p className="font-sans text-sm text-sk-on-surface-variant dark:text-muted-foreground leading-relaxed">{blurb}</p>
                </div>
              </li>
            );
          })}
        </ul>

        <div className="flex flex-col sm:flex-row gap-3 pt-1">
          {signupOpen && (
            <a
              href="/"
              className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full bg-sk-primary hover:bg-sk-primary-container dark:bg-primary dark:hover:bg-primary/90 text-white dark:text-primary-foreground font-sans text-sm font-semibold text-center transition-colors"
            >
              {t('Create a free account')} <ArrowRight className="w-4 h-4" />
            </a>
          )}
          <a
            href="/about"
            className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full ring-1 ring-sk-outline-variant dark:ring-border font-sans text-sm font-semibold text-center text-sk-on-surface dark:text-foreground hover:text-sk-primary dark:hover:text-primary transition-colors"
          >
            {t('See everything it does')}
          </a>
        </div>
      </div>

      <p className="text-center text-xs font-sans text-sk-on-surface-variant dark:text-muted-foreground pb-[calc(1rem+var(--safe-bottom))]">
        {rich(t, '{app} is designed and built by <author>{name}</author>.', {
          author: (name) => (
            <a
              href={AUTHOR_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-sk-on-surface dark:text-foreground hover:text-sk-primary dark:hover:text-primary hover:underline"
            >
              {name}
            </a>
          ),
        }, { app: APP_NAME, name: AUTHOR_NAME })}
      </p>
    </aside>
    </>
  );
}
