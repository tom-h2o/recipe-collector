import { useRef, useState } from 'react';
import { Languages, X } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { IngredientRowsEditor } from '@/components/IngredientRowsEditor';
import { StepsEditor } from '@/components/editor/StepsEditor';
import { EditorJumpBar, EditorSection } from '@/components/editor/EditorSections';
import { jumpToSection } from '@/lib/jumpToSection';
import { fromSteps, toSteps } from '@/lib/editorSteps';
import { useT, translateMessage } from '@/i18n';
import type { TranslationText } from '@/hooks/useRecipeTranslations';
import type { Ingredient } from '@/types';

interface Props {
  /** The translation as the recipe shows it: parts borrowed from the original where it has none. */
  initial: TranslationText;
  /** The language's name in the app's language ("German", "Deutsch"). */
  languageName: string;
  onClose: () => void;
  /** Stores the text; rejects with words for a person when nothing was stored. */
  onSave: (text: TranslationText) => Promise<void>;
  /** Closes this editor and opens the recipe's own. */
  onEditOriginal: () => void;
}

/**
 * The editor for a stored translation: the text only (title, description,
 * ingredients and steps). Photos, tags, servings, times, notes and source
 * belong to the recipe and are edited there, which the line at the top
 * offers. Nested inside the recipe, like the recipe editor, so closing or
 * saving comes back to the recipe.
 */
export function TranslationForm({ initial, languageName, onClose, onSave, onEditOriginal }: Props) {
  const t = useT();
  const [title, setTitle] = useState(initial.title);
  const [description, setDescription] = useState(initial.description ?? '');
  const [ingredients, setIngredients] = useState<Ingredient[]>(initial.ingredients);
  const [steps, setSteps] = useState(() => toSteps(initial.instructions));
  const scroll = useRef<HTMLDivElement>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.SyntheticEvent) {
    e.preventDefault();
    // Row n here is row n of the original, and an amount is written back to it
    // by its place: a row left out would move every later one up. So none is.
    const emptyRow = ingredients.some((ing, i) => !ing.name.trim() && initial.ingredients[i]?.name.trim());
    const openedSteps = toSteps(initial.instructions);
    const emptyStep = steps.some((step, i) => !step.trim() && openedSteps[i]);
    if (emptyRow || emptyStep) {
      setError(t('Ingredients and steps cannot be left empty in a translation. To remove one, edit the original.'));
      jumpToSection(scroll.current, emptyRow ? 'ingredients' : 'instructions');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave({
        title: title.trim(),
        description: description.trim() || null,
        // Every row, in its place; a part only when there is one.
        ingredients: ingredients
          .map(({ group, ...rest }) => (group?.trim() ? { ...rest, group: group.trim() } : rest)),
        instructions: fromSteps(steps),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? translateMessage(err.message) : t('The translation could not be saved.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent showCloseButton={false} className="sm:max-w-[580px] overflow-hidden rounded-2xl w-[95vw] sm:w-full bg-white dark:bg-zinc-900 shadow-2xl border border-zinc-200 dark:border-zinc-800 p-0 flex flex-col max-h-[var(--dialog-max-h)]">
        <button
          type="button"
          onClick={onClose}
          className="absolute top-3 right-3 z-20 p-2.5 rounded-full bg-black/40 hover:bg-black/60 backdrop-blur-sm text-white transition-colors shadow-md ring-1 ring-white/20"
          title={t('Close')}
          aria-label={t('Close')}
        ><X className="w-4 h-4" /></button>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 overflow-hidden">
          <div ref={scroll} className="overflow-y-auto flex-1 px-4 pb-6 sm:px-6">
            <DialogHeader className="pt-5">
              <DialogTitle className="text-2xl font-bold pr-10">{t('Edit translation')}</DialogTitle>
            </DialogHeader>
            <div className="mt-3 flex items-start gap-2 rounded-xl bg-sk-primary-fixed/40 dark:bg-primary/15 px-3 py-2.5 text-sm text-sk-on-surface dark:text-foreground">
              <Languages className="w-4 h-4 mt-0.5 shrink-0 text-sk-primary dark:text-primary" aria-hidden="true" />
              <div className="space-y-1">
                <DialogDescription className="text-sm text-sk-on-surface dark:text-foreground">{t('You are editing the {language} translation.', { language: languageName })}</DialogDescription>
                <p className="text-xs text-sk-on-surface-variant dark:text-muted-foreground">
                  {t('Photos, tags, servings and times belong to the recipe itself.')}{' '}
                  <button type="button" onClick={onEditOriginal} className="font-semibold text-sk-primary dark:text-primary underline underline-offset-2">
                    {t('Edit the original')}
                  </button>
                </p>
              </div>
            </div>
            <EditorJumpBar
              scrollRef={scroll}
              sections={[
                { id: 'basics', label: t('Basics') },
                { id: 'ingredients', label: t('Ingredients') },
                { id: 'instructions', label: t('Instructions') },
              ]}
            />
            <EditorSection id="basics" title={t('Basics')}>
              <div className="space-y-1.5">
                <Label htmlFor="translation-title" className="font-semibold text-zinc-700 dark:text-zinc-300">{t('Title')}</Label>
                <Input id="translation-title" value={title} onChange={(e) => setTitle(e.target.value)} required className="h-10" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="translation-description" className="font-semibold text-zinc-700 dark:text-zinc-300">{t('Description (optional)')}</Label>
                <Textarea id="translation-description" value={description} onChange={(e) => setDescription(e.target.value)} className="min-h-[70px]" />
              </div>
            </EditorSection>
            <EditorSection
              id="ingredients"
              title={t('Ingredients')}
              hint={
                <p data-amounts-note className="text-xs text-zinc-500 dark:text-zinc-400">
                  {t('Amounts are the recipe\'s own: a change here applies in every language.')}
                </p>
              }
            >
              <IngredientRowsEditor ingredients={ingredients} onChange={setIngredients} fixedRows />
            </EditorSection>
            <EditorSection id="instructions" title={t('Instructions')}>
              <StepsEditor steps={steps} onChange={setSteps} fixed />
            </EditorSection>
          </div>
          <div className="shrink-0 space-y-3 border-t border-zinc-200 dark:border-zinc-800 px-4 py-3 sm:px-6 sm:py-4">
            {error && <p role="alert" className="rounded-xl bg-destructive/10 px-3 py-2.5 text-sm text-destructive">{error}</p>}
            <Button type="submit" disabled={saving} className="w-full h-11 rounded-full font-semibold text-base bg-sk-primary hover:bg-sk-primary-container text-white dark:text-primary-foreground border-0">
              {saving ? t('Saving...') : t('Save translation')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
