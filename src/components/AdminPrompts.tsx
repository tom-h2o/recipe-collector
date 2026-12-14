import { useCallback, useEffect, useState } from 'react';
import { Check, ChevronDown, Copy, Loader2, RefreshCw } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { AI_TASKS, MODEL_OPTIONS } from '@/lib/constants';
import { PROMPT_LABELS } from '@/lib/promptLabels';
import type { AiTask } from '@/types';
import { useT } from '@/i18n';

/**
 * Admin → Prompts: every prompt the app sends, as the server makes it
 * (GET /api/account?tab=prompts, api/_lib/promptCatalog.ts), with the model
 * each task runs on. Read-only: prompts are changed in the code.
 */

interface PromptRun {
  task: AiTask;
  model: string;
  reasoning: 'on' | 'lowered';
}

export interface PromptEntry {
  id: string;
  endpoints: string[];
  runs: PromptRun[];
  text: string;
}

/** «…» is what the endpoint fills in: drawn as a highlighted slot. */
function PromptText({ text }: { text: string }) {
  const parts = text.split(/(«[^»]*»)/);
  return (
    <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-zinc-700 dark:text-zinc-300">
      {parts.map((part, i) => (part.startsWith('«') && part.endsWith('»')
        ? <mark key={i} className="rounded px-1 bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200">{part}</mark>
        : part))}
    </pre>
  );
}

function modelName(id: string): string {
  return MODEL_OPTIONS.find((m) => m.id === id)?.name ?? id;
}

function PromptCard({ entry }: { entry: PromptEntry }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const label = PROMPT_LABELS[entry.id];
  const panelId = `prompt-${entry.id}`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(entry.text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard refused (an insecure context, a denied permission): the text is on screen to select.
    }
  };

  return (
    <section aria-label={label ? t(label.title) : entry.id} className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls={panelId}
        className="w-full flex items-start gap-3 px-4 sm:px-5 py-4 text-left hover:bg-zinc-50 dark:hover:bg-zinc-800/30 transition-colors"
      >
        <div className="min-w-0 flex-1 space-y-1.5">
          <h3 className="font-semibold text-zinc-900 dark:text-zinc-50">{label ? t(label.title) : entry.id}</h3>
          {label && <p className="text-sm text-zinc-500 dark:text-zinc-400">{t(label.when)}</p>}
          <div className="flex flex-wrap gap-1.5 pt-0.5">
            {entry.runs.length === 0 && (
              <span className="inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                {entry.id === 'repair'
                  ? t('Model of the call it repairs')
                  // A picture's prompt goes to the image model chosen in Admin → System.
                  : entry.id.startsWith('picture-') ? t('Image model') : t('Every model')}
              </span>
            )}
            {entry.runs.map((run) => {
              const task = AI_TASKS.find((a) => a.task === run.task);
              return (
                <span key={run.task} className="inline-flex flex-wrap items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-sk-primary/10 text-sk-primary dark:bg-primary/15 dark:text-primary">
                  {task ? t(task.label) : run.task} · {modelName(run.model)}
                  {run.reasoning === 'lowered' && <span className="font-normal opacity-80">· {t('reasoning lowered')}</span>}
                </span>
              );
            })}
          </div>
        </div>
        <ChevronDown aria-hidden="true" className={`mt-1 h-4 w-4 shrink-0 text-zinc-400 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div id={panelId} className="border-t border-zinc-100 dark:border-zinc-800 px-4 sm:px-5 py-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {entry.endpoints.length > 0 && <>{t('Logged as')} <span className="font-mono">{entry.endpoints.join(', ')}</span> · </>}
              {t('{n} characters', { n: entry.text.length.toLocaleString() })}
            </p>
            <Button variant="outline" size="sm" onClick={copy} className="gap-1.5">
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? t('Copied') : t('Copy')}
            </Button>
          </div>
          <div className="rounded-xl bg-zinc-50 dark:bg-zinc-950/40 p-3 sm:p-4">
            <PromptText text={entry.text} />
          </div>
        </div>
      )}
    </section>
  );
}

export function AdminPrompts() {
  const t = useT();
  const [prompts, setPrompts] = useState<PromptEntry[] | null>(null);
  const [error, setError] = useState(false);

  const load = useCallback(async () => {
    setError(false);
    try {
      const res = await apiFetch('/api/account?tab=prompts');
      if (!res.ok) throw new Error(String(res.status));
      const data = await res.json();
      setPrompts(Array.isArray(data.prompts) ? data.prompts : []);
    } catch {
      setError(true);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  if (error) {
    return (
      <div role="alert" className="space-y-3 py-10 text-center">
        <p className="text-sm text-zinc-500 dark:text-zinc-400">{t('The prompts could not be loaded.')}</p>
        <Button variant="outline" size="sm" onClick={load} className="gap-1.5">
          <RefreshCw className="w-3.5 h-3.5" /> {t('Retry')}
        </Button>
      </div>
    );
  }

  if (!prompts) {
    return <p className="py-10 text-center text-sm text-zinc-400"><Loader2 className="w-4 h-4 animate-spin inline mr-2" />{t('Loading…')}</p>;
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-zinc-500 dark:text-zinc-400 max-w-3xl">
        {t('The exact text each task sends to the AI, with the model it runs on. Highlighted «…» marks what the app fills in: the recipe, the page, what the person typed. Temperatures are shown in °C; someone who chose °F gets °F. Prompts are changed in the code (api/_lib/prompts.ts), not here.')}
      </p>
      <div className="space-y-3">
        {prompts.map((entry) => <PromptCard key={entry.id} entry={entry} />)}
      </div>
    </div>
  );
}
