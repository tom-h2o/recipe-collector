import { useState } from 'react';
import { TagIcon, tagClass, tagLabel } from '@/lib/tags';
import { Star, Loader2, Clock, ExternalLink, Share2, ChefHat } from 'lucide-react';
import { parseIngredients } from '@/lib/recipeUtils';
import { dateLocale, tn, useT } from '@/i18n';
import type { Recipe } from '@/types';
import { recipePicture } from '../../shared/recipePicture';
import { YieldIcon } from '@/components/recipe/YieldIcon';
import { yieldShort } from '@/lib/yieldUnits';
import { cookedAgoShort } from '@/lib/cookedAgo';

interface Props {
  recipe: Recipe;
  isProcessing: boolean;
  /** Sent from the iPhone Shortcut and not opened yet. */
  isNew?: boolean;
  /** Filter chips in use, so a tag that is one of them shows as pressed. */
  activeFilters: readonly string[];
  translation?: { title: string; description: string | null; ingredients?: Array<{ amount: string; name: string; details?: string }> } | null;
  translationLoading?: boolean;
  onOpen: (r: Recipe) => void;
  onToggleFavourite: (r: Recipe, e: React.MouseEvent) => void;
  onFilterChange: (tag: string) => void;
}

export function RecipeCard({ recipe, isProcessing, isNew = false, activeFilters, translation, translationLoading, onOpen, onToggleFavourite, onFilterChange }: Props) {
  const parsed = translation?.ingredients ? translation.ingredients : parseIngredients(recipe.ingredients);
  const t = useT();
  const [imgError, setImgError] = useState(false);
  const totalTime = (recipe.prep_time_mins ?? 0) + (recipe.cook_time_mins ?? 0);
  const picture = imgError ? null : recipePicture(recipe);
  const hasPicture = Boolean(picture);

  return (
    <div
      onClick={() => onOpen(recipe)}
      data-pressable="surface"
      className="recipe-card cursor-pointer overflow-hidden flex flex-col group rounded-xl bg-white dark:bg-card transition-shadow duration-300"
    >
      {/*
        The picture. Without one, a phone (one card per row) gets a short band
        with the first letter: at 4:3 the letter filled most of the screen and
        only one recipe fitted on it. From `sm` the cards sit side by side and
        keep 4:3, so a row's titles line up whether or not each has a photo.
      */}
      <div
        data-card-picture={picture?.kind ?? 'placeholder'}
        className={`${hasPicture ? 'aspect-[4/3]' : 'aspect-[3/1] sm:aspect-[4/3]'} w-full overflow-hidden bg-sk-surface-low dark:bg-muted relative rounded-xl`}
      >
        {hasPicture ? (
          <img
            src={picture!.url}
            loading="lazy"
            decoding="async"
            alt={recipe.title}
            className="w-full h-full object-cover transition-transform group-hover:scale-105 duration-500"
            onError={() => setImgError(true)}
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-sk-primary-fixed to-sk-surface-low dark:from-muted dark:to-muted">
            <span className="text-5xl sm:text-6xl font-serif font-normal text-sk-primary/30 dark:text-primary/20 select-none">
              {recipe.title?.[0]?.toUpperCase() ?? '?'}
            </span>
          </div>
        )}
        {/* Hover overlay */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex items-end justify-center pb-4">
          <span className="font-sans text-white text-sm font-semibold px-4 py-1.5 rounded-full border border-white/30 bg-white/15 backdrop-blur-sm">
            {t('View Recipe')}
          </span>
        </div>
        {/* Favourite button */}
        <button
          onClick={(e) => onToggleFavourite(recipe, e)}
          className="absolute top-2 right-2 p-2 rounded-full glass glass-control transition-transform hover:scale-110"
          title={recipe.is_favourite ? t('Unfavourite') : t('Favourite')}
        >
          <Star className={`w-4 h-4 ${recipe.is_favourite ? 'fill-sk-primary text-sk-primary dark:fill-primary dark:text-primary' : 'text-sk-outline dark:text-muted-foreground'}`} />
        </button>
        {/*
          Publicly shared. Without this the only way to find out which recipes
          have a live link is to open each one's menu in turn, which is no way
          to keep track of what you have put on the internet.
        */}
        <div className="absolute top-2 left-2 flex flex-col items-start gap-1">
          {isNew && (
            <div
              title={t('Sent from your iPhone and not opened yet')}
              className="flex items-center gap-1 bg-amber-500/95 text-white text-[10px] font-bold uppercase tracking-wide px-2 py-1 rounded-full font-sans"
            >
              {t('New')}
            </div>
          )}
          {recipe.public_share_token && (
            <div
              title={t('This recipe has a public link anyone can open')}
              className="flex items-center gap-1 bg-sk-primary/90 dark:bg-primary/90 text-white dark:text-primary-foreground text-[10px] font-semibold px-2 py-1 rounded-full font-sans backdrop-blur-sm"
            >
              <Share2 className="w-3 h-3" aria-hidden="true" /> {t('Shared')}
            </div>
          )}
        </div>
        {/* Processing badge */}
        {(isProcessing || translationLoading) && (
          <div className="absolute bottom-2.5 left-2.5 flex items-center gap-1.5 bg-black/70 backdrop-blur-sm text-white text-[10px] font-semibold px-2.5 py-1 rounded-full font-sans">
            <Loader2 className="w-3 h-3 animate-spin" />
            {isProcessing ? t('Processing…') : t('Translating…')}
          </div>
        )}
      </div>

      {/* Card body */}
      <div className="flex flex-col flex-1 px-4 pt-4 pb-3 gap-3">
        {/* Title + description */}
        <div>
          <h3 className="font-serif text-lg font-bold leading-snug line-clamp-1 text-sk-on-surface dark:text-foreground">
            {translation?.title ?? recipe.title}
          </h3>
          <p className="font-sans text-sm text-sk-on-surface-variant dark:text-muted-foreground mt-1 line-clamp-2 leading-relaxed">
            {(translation ? translation.description : recipe.description) || t('No description provided.')}
          </p>
        </div>

        {/* Ingredients: one quiet line of text, "+N more" in the same voice.
            They were grey pills with a green "+N more", which read as a tag. */}
        {parsed.length > 0 && (
          <div>
            <p className="font-sans text-[10px] font-semibold uppercase tracking-widest text-sk-outline dark:text-muted-foreground mb-1">
              {tn(parsed.length, '{n} Ingredient', '{n} Ingredients')}
            </p>
            <p className="font-sans text-[13px] leading-relaxed text-sk-on-surface-variant dark:text-muted-foreground line-clamp-2">
              {parsed.slice(0, 5).map((ing) => ing.name).join(' · ')}
              {parsed.length > 5 && <span className="text-sk-outline dark:text-muted-foreground/80">{t(' · +{n} more', { n: parsed.length - 5 })}</span>}
            </p>
          </div>
        )}

        {/* Tags: small labels; tapping one filters the vault by it. */}
        {recipe.tags?.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mt-auto">
            {recipe.tags.map((tag) => (
                <button
                  type="button"
                  key={tag}
                  onClick={(e) => { e.stopPropagation(); onFilterChange(tag); }}
                  aria-pressed={activeFilters.includes(tag)}
                  className={tagClass(activeFilters.includes(tag))}
                >
                  <TagIcon tag={tag} className="w-3 h-3 shrink-0" />
                  {tagLabel(tag)}
                </button>
            ))}
          </div>
        )}
      </div>

      {/* Footer — tonal background, no border. Where a phone has no room for
          everything on one line, source and date go to a second one: with the
          day it was last cooked, "4 Port." broke in two and the day was cut. */}
      <div data-card-foot className="px-4 py-3 bg-sk-surface-low dark:bg-muted rounded-b-xl flex flex-wrap justify-between items-center gap-x-3 gap-y-1.5">
        <div className="flex items-center gap-3 whitespace-nowrap">
          {recipe.servings ? (
            <span data-foot-item className="flex items-center gap-1.5 text-xs font-sans font-semibold text-sk-on-surface-variant dark:text-muted-foreground">
              <YieldIcon unit={recipe.yield_unit} className="w-3.5 h-3.5" /> {yieldShort(recipe.servings, recipe.yield_unit)}
            </span>
          ) : null}
          {totalTime > 0 && (
            <span data-foot-item className="flex items-center gap-1 text-xs font-sans font-semibold text-sk-on-surface-variant dark:text-muted-foreground">
              <Clock className="w-3.5 h-3.5" /> {t('{n}m', { n: totalTime })}
            </span>
          )}
          {/* The reader's own last day cooking it (0097); nothing when never, so the card does not nag. */}
          {recipe.last_cooked && (
            <span data-cooked-ago data-foot-item className="flex items-center gap-1 text-xs font-sans font-semibold text-sk-on-surface-variant dark:text-muted-foreground">
              <ChefHat className="w-3.5 h-3.5 shrink-0" aria-hidden="true" /> {cookedAgoShort(recipe.last_cooked)}
            </span>
          )}
        </div>
        <div className="flex min-w-0 items-center gap-2 whitespace-nowrap">
          {recipe.source_name && (
            <span data-foot-item className="flex items-center gap-1 text-[10px] font-sans font-semibold text-sk-outline dark:text-muted-foreground min-w-0">
              <ExternalLink className="w-3 h-3 shrink-0" />
              <span className="max-w-[140px] truncate">{recipe.source_name}</span>
            </span>
          )}
          <p data-foot-item className="text-xs font-sans font-semibold text-sk-outline dark:text-muted-foreground">
            {new Date(recipe.created_at).toLocaleDateString(dateLocale())}
          </p>
        </div>
      </div>
    </div>
  );
}
