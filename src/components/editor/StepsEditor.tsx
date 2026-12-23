import { useLayoutEffect, useRef, type ChangeEvent, type Dispatch, type SetStateAction } from 'react';
import { Plus } from 'lucide-react';
import { Textarea } from '@/components/ui/textarea';
import { SortableCard } from '@/components/editor/SortableCard';
import { useSortableDrag } from '@/hooks/useSortableDrag';
import { moveItem, splitStep } from '@/lib/editorSteps';
import { useT } from '@/i18n';

interface Props {
  steps: string[];
  onChange: Dispatch<SetStateAction<string[]>>;
  /** A translation: step n stays step n of the original, only its words change. */
  fixed?: boolean;
  /** Said under the list. */
  error?: string | null;
}

/** Whether the browser grows a field with its text by itself; Safari learnt it late. */
const growsByItself = typeof CSS !== 'undefined' && !!CSS.supports?.('field-sizing', 'content');

/**
 * A recipe's steps, a field each, so that changing one word in step 5 is one
 * tap and not a search through a block of text. Enter ends a step and starts
 * the next, as it did when all steps were one text; pasting several lines
 * makes a step of each. The list is never empty: there is always a field.
 */
export function StepsEditor({ steps, onChange, fixed = false, error }: Props) {
  const t = useT();
  const list = useRef<HTMLOListElement>(null);
  // Where the cursor goes once a new step is on screen.
  const goTo = useRef<{ step: number; caret: number } | null>(null);
  const drag = useSortableDrag((from, to) => onChange((prev) => moveItem(prev, from, to)));

  useLayoutEffect(() => {
    const fields = list.current?.querySelectorAll('textarea');
    if (!fields) return;
    if (!growsByItself) {
      fields.forEach((el) => {
        el.style.height = 'auto';
        el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`;
      });
    }
    const target = goTo.current;
    if (!target) return;
    goTo.current = null;
    fields[target.step]?.focus();
    fields[target.step]?.setSelectionRange(target.caret, target.caret);
  }, [steps]);

  function insertAt(index: number) {
    goTo.current = { step: index, caret: 0 };
    onChange((prev) => [...prev.slice(0, index), '', ...prev.slice(index)]);
  }

  function handleInput(index: number, event: ChangeEvent<HTMLTextAreaElement>) {
    const { value, selectionStart } = event.target;
    if (fixed) {
      onChange((prev) => prev.map((s, i) => (i === index ? value.replace(/\s*\n\s*/g, ' ') : s)));
      return;
    }
    const lines = splitStep(value, (event.nativeEvent as InputEvent).inputType === 'insertFromPaste');
    if (lines.length > 1) {
      // The cursor stays in front of the text it was in front of.
      const last = lines[lines.length - 1];
      goTo.current = { step: index + lines.length - 1, caret: Math.max(0, last.length - (value.length - selectionStart)) };
    }
    onChange((prev) => [...prev.slice(0, index), ...lines, ...prev.slice(index + 1)]);
  }

  return (
    <div className="space-y-2">
      <ol ref={list} className={fixed ? 'space-y-2' : ''}>
        {steps.map((step, i) => (
          <SortableCard
            key={i}
            index={i}
            count={steps.length}
            menuLabel={t('Options for step {n}', { n: i + 1 })}
            fixed={fixed}
            drag={drag}
            onMove={(to) => onChange((prev) => moveItem(prev, i, to))}
            onDelete={() => onChange((prev) => (prev.length > 1 ? prev.filter((_, j) => j !== i) : ['']))}
            head={<span aria-hidden="true" className="text-sm font-semibold text-sk-primary dark:text-primary">{t('Step {n}', { n: i + 1 })}</span>}
            after={!fixed && (
              <button
                type="button"
                onClick={() => insertAt(i + 1)}
                className="relative -my-1 flex h-11 w-full items-center justify-center gap-1.5 text-xs font-medium text-sk-outline transition-colors hover:text-sk-primary dark:text-zinc-400 dark:hover:text-primary"
              >
                <Plus className="size-3.5" aria-hidden="true" /> {t('Add a step here')}
              </button>
            )}
          >
            <Textarea
              aria-label={t('Step {n}', { n: i + 1 })}
              value={step}
              onChange={(event) => handleInput(i, event)}
              onKeyDown={(event) => { if (fixed && event.key === 'Enter' && !event.nativeEvent.isComposing) event.preventDefault(); }}
              placeholder={t('What happens in this step?')}
              rows={1}
              className="[field-sizing:content] min-h-11 resize-none rounded-xl border-transparent px-3 pt-0.5 pb-3 leading-relaxed dark:border-transparent dark:bg-transparent"
            />
          </SortableCard>
        ))}
      </ol>
      {error && <p role="alert" className="rounded-xl bg-destructive/10 px-3 py-2.5 text-sm text-destructive">{error}</p>}
    </div>
  );
}
