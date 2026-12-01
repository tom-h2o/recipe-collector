import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowUp, Loader2, RotateCcw } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { Sheet } from '@/components/Sheet';
import { chipClass } from '@/lib/tags';
import { getLanguage, msg, translateMessage, useT } from '@/i18n';

/**
 * Mirrors of the server's limits (`MAX_QUESTION`, `MAX_FOLLOW_UPS` in
 * api/_lib/schemas.ts), as plain numbers because `src` does not import from
 * `api`. The schema is what enforces them; these only keep the form from
 * sending what would be refused.
 */
export const MAX_QUESTION_LENGTH = 500;
/** One question, then this many follow-ups: the server takes five earlier turns. */
export const MAX_QUESTIONS = 6;

interface Turn {
  question: string;
  answer: string;
}

/**
 * Starting points, tapped into the field rather than sent: the first two need
 * the ingredient, and the others are easier to adjust than to retype.
 * `fill` ending in a colon is completed by the cook.
 */
const STARTERS: { label: string; fill: string; open: boolean }[] = [
  { label: msg('Missing ingredient'), fill: msg("I don't have this"), open: true },
  { label: msg('Only frozen'), fill: msg('I only have this frozen'), open: true },
  { label: msg('Make ahead'), fill: msg('Can I prepare this ahead?'), open: false },
  { label: msg('Vegetarian'), fill: msg('How do I make this vegetarian?'), open: false },
];

/**
 * An answer as paragraphs and lists. The prompt asks for plain text, with
 * lines starting "- " for a list; those become a real list (a hanging indent
 * reads better than a hyphen at the start of a wrapped line). Nothing else is
 * interpreted: no HTML, no Markdown.
 */
function AnswerText({ text }: { text: string }) {
  const blocks: { list: boolean; lines: string[] }[] = [];
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) { blocks.push({ list: false, lines: [] }); continue; }
    const item = /^[-•*]\s+/.test(line);
    const last = blocks[blocks.length - 1];
    const content = item ? line.replace(/^[-•*]\s+/, '') : line;
    if (last && last.list === item && last.lines.length) last.lines.push(content);
    else blocks.push({ list: item, lines: [content] });
  }
  return (
    <>
      {blocks.filter((b) => b.lines.length).map((block, i) => block.list ? (
        <ul key={i} className="list-disc pl-5 space-y-1 [&:not(:first-child)]:mt-2">
          {block.lines.map((line, j) => <li key={j}>{line}</li>)}
        </ul>
      ) : (
        <p key={i} className="[&:not(:first-child)]:mt-2">{block.lines.join('\n')}</p>
      ))}
    </>
  );
}

interface Props {
  open: boolean;
  onClose: () => void;
  recipeId: string;
  /** The servings on screen, when the recipe has a number: the answer's amounts follow them. */
  servings?: number;
}

/**
 * "Ask about this recipe": a question to the AI, which is given the recipe as
 * stored, the servings on screen and the conversation so far
 * (`POST /api/scale` with `action: 'ask'`).
 *
 * The conversation lives in this component's state only. It survives closing
 * and reopening the sheet while the recipe stays open (the parent keys it by
 * recipe id) and is gone with the recipe. Nothing is written anywhere; like
 * every AI call it is logged on the server and counts toward the allowance.
 */
export function AskRecipeSheet({ open, onClose, recipeId, servings }: Props) {
  const t = useT();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const lastAnswer = useRef<HTMLDivElement>(null);
  const request = useRef<AbortController | null>(null);

  // Closing the sheet abandons a question still on its way: the answer would
  // arrive into a conversation nobody is looking at.
  useEffect(() => {
    if (!open) request.current?.abort();
  }, [open]);
  useEffect(() => () => request.current?.abort(), []);

  // Bring a new answer into view from its first line, not its last.
  useEffect(() => {
    if (turns.length) lastAnswer.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  }, [turns.length]);

  const full = turns.length >= MAX_QUESTIONS;

  async function ask(e?: FormEvent) {
    e?.preventDefault();
    const question = draft.trim();
    if (!question || busy || full) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch('/api/scale', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'ask',
          recipeId,
          question,
          servings,
          language: getLanguage(),
          history: turns,
        }),
        signal: controller.signal,
      });
      const data = await res.json().catch(() => ({})) as { answer?: string; error?: string };
      if (!res.ok || !data.answer) throw new Error(data.error ? translateMessage(data.error) : t('Could not get an answer. Please try again.'));
      setTurns((prev) => [...prev, { question, answer: data.answer as string }]);
      setDraft('');
    } catch (err: unknown) {
      if (controller.signal.aborted) return;
      setError(err instanceof Error && err.message && err.name !== 'TypeError' ? err.message : t('Could not get an answer. Please try again.'));
    } finally {
      if (request.current === controller) {
        request.current = null;
        setBusy(false);
      }
    }
  }

  function applyStarter(starter: (typeof STARTERS)[number]) {
    setDraft(starter.open ? `${t(starter.fill)}: ` : t(starter.fill));
    setError(null);
    input.current?.focus();
  }

  function startOver() {
    request.current?.abort();
    setTurns([]);
    setDraft('');
    setError(null);
    setBusy(false);
    input.current?.focus();
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t('Ask about this recipe')}
      description={t('Missing an ingredient, only have it frozen, a step went wrong? The AI knows this recipe.')}
      initialFocus={input}
      className="sm:max-w-lg"
    >
      {turns.length > 0 && (
        <ol aria-label={t('Conversation')} className="space-y-5 mb-5">
          {turns.map((turn, i) => (
            <li key={i} className="space-y-2">
              <p className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md px-3.5 py-2 bg-sk-primary-fixed/50 dark:bg-primary/20 text-sm font-sans text-sk-on-surface dark:text-foreground whitespace-pre-line break-words">
                <span className="sr-only">{t('Your question')}: </span>{turn.question}
              </p>
              <div
                ref={i === turns.length - 1 ? lastAnswer : undefined}
                data-testid="ask-answer"
                aria-label={t('Answer')}
                className="text-[15px] leading-relaxed font-sans text-sk-on-surface dark:text-foreground whitespace-pre-line break-words scroll-mt-4"
              >
                <AnswerText text={turn.answer} />
              </div>
            </li>
          ))}
        </ol>
      )}

      <div aria-live="polite">
        {busy && (
          <p className="mb-4 flex items-center gap-2 text-sm font-sans text-sk-on-surface-variant dark:text-muted-foreground">
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> {t('Thinking…')}
          </p>
        )}
      </div>

      {error && !busy && (
        <p role="alert" className="mb-4 p-3 rounded-xl bg-destructive/8 border border-destructive/20 text-sm text-destructive">{error}</p>
      )}

      {full ? (
        <p className="text-sm font-sans text-sk-on-surface-variant dark:text-muted-foreground">
          {t('That is as far as one conversation goes. Start a new one to ask more.')}
        </p>
      ) : (
        <form onSubmit={ask} className="flex gap-2">
          <input
            ref={input}
            value={draft}
            onChange={(e) => { setDraft(e.target.value); setError(null); }}
            maxLength={MAX_QUESTION_LENGTH}
            aria-label={turns.length ? t('Your follow-up question') : t('Your question')}
            placeholder={turns.length ? t('Ask a follow-up…') : t('e.g. Can I use yoghurt instead of cream?')}
            enterKeyHint="send"
            autoComplete="off"
            className="flex-1 min-w-0 h-11 px-4 rounded-full border-0 bg-sk-surface-highest dark:bg-input text-sk-on-surface dark:text-foreground text-sm font-sans focus:outline-none focus:ring-2 focus:ring-sk-primary/25 dark:focus:ring-primary/25 transition placeholder:text-sk-outline dark:placeholder:text-muted-foreground"
          />
          <button
            type="submit"
            disabled={busy || !draft.trim()}
            aria-label={t('Send question')}
            className="h-11 w-11 shrink-0 rounded-full flex items-center justify-center bg-sk-primary hover:bg-sk-primary-container dark:bg-primary dark:hover:bg-primary/90 text-white dark:text-primary-foreground disabled:opacity-40 transition-colors"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <ArrowUp className="w-4 h-4" aria-hidden="true" />}
          </button>
        </form>
      )}

      {turns.length === 0 && (
        <div className="mt-3 flex flex-wrap gap-2" aria-label={t('Ideas')} role="group">
          {STARTERS.map((starter) => (
            <button key={starter.label} type="button" onClick={() => applyStarter(starter)} className={chipClass(false)}>
              {t(starter.label)}
            </button>
          ))}
        </div>
      )}

      <div className="mt-4 pb-1 flex items-start justify-between gap-3">
        <p className="text-xs font-sans text-sk-outline dark:text-muted-foreground">
          {t('Each question counts as one AI call. The conversation is not saved.')}
        </p>
        {turns.length > 0 && (
          <button
            type="button"
            onClick={startOver}
            className="shrink-0 inline-flex items-center gap-1 text-xs font-semibold font-sans text-sk-primary dark:text-primary hover:underline underline-offset-2"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" /> {t('New conversation')}
          </button>
        )}
      </div>
    </Sheet>
  );
}
