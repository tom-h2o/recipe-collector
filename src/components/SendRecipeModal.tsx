import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, EyeOff, Pencil, Send } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Sheet } from '@/components/Sheet';
import type { Contact } from '@/types';
import { cleanNickname, MAX_NICKNAME, peopleToOffer, type Person } from '@/lib/contactPeople';
import { tn, useT } from '@/i18n';

/** What is being sent: one recipe, or a whole collection (migration 0089). */
export type SendSubject =
  | { kind: 'recipe'; title: string }
  | { kind: 'collection'; title: string; count: number };

interface Props {
  subject: SendSubject;
  contacts: Contact[];
  isOpen: boolean;
  onClose: () => void;
  onSend: (recipientEmail: string) => Promise<boolean>;
  /** Opened over the open recipe, which is a dialog itself. */
  nested?: boolean;
  /** A name of one's own for a person; null goes back to theirs. */
  onRenameContact?: (id: string, nickname: string | null) => Promise<boolean>;
  /** Take a person out of the suggestions, or (Undo) put them back. */
  onHideContact?: (id: string, hidden: boolean) => Promise<boolean>;
}

/**
 * The avatar's colour, chosen by the address so a person keeps theirs. Three
 * of the app's tonal pairs, legible in both themes (the tokens swap roles in
 * dark mode).
 */
const TONES = [
  'bg-sk-primary-fixed text-sk-on-primary-fixed',
  'bg-sk-secondary-container text-sk-on-surface',
  'bg-sk-surface-highest text-sk-on-surface-variant',
];

/**
 * Sending a recipe or a whole collection to someone. It opens on the people
 * one has shared with before (migration 0090: a share between the two was
 * accepted, either way round), as avatars with their names, the most recent
 * first; a tap chooses one. Anyone else by their address, in the field below.
 * Until 0090 the form opened on an empty address field, and the addresses
 * sent to before appeared only once a letter was typed.
 *
 * A bottom sheet on a phone, as a share sheet is; over the open recipe it is
 * nested in the recipe's dialog, so every way out leaves the recipe open.
 */
export function SendRecipeModal({ subject, contacts, isOpen, onClose, onSend, nested, onRenameContact, onHideContact }: Props) {
  const t = useT();
  const isCollection = subject.kind === 'collection';
  const people = useMemo(() => peopleToOffer(contacts), [contacts]);
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [renaming, setRenaming] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setEmail('');
      setChosenId(null);
      setRenaming(false);
    }
  }, [isOpen]);

  useEffect(() => {
    if (renaming) nameRef.current?.select();
  }, [renaming]);

  // Someone taken out of the row while chosen is no longer chosen.
  const chosen = people.find((p) => p.id === chosenId) ?? null;
  const recipient = chosen ? chosen.email : email.trim();

  function choose(p: Person) {
    setRenaming(false);
    if (chosenId === p.id) { setChosenId(null); return; }
    setChosenId(p.id);
    setEmail('');
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!recipient || isSubmitting) return;
    setIsSubmitting(true);
    try {
      const ok = await onSend(recipient);
      if (ok) onClose();
    } finally {
      setIsSubmitting(false);
    }
  }

  function startRename(p: Person) {
    setNameDraft(p.fullName === p.email ? '' : p.fullName);
    setRenaming(true);
  }

  async function saveName(p: Person) {
    if (!onRenameContact) return;
    const ok = await onRenameContact(p.id, cleanNickname(nameDraft));
    if (ok) setRenaming(false);
  }

  async function stopSuggesting(p: Person) {
    if (!onHideContact) return;
    setChosenId(null);
    setRenaming(false);
    const ok = await onHideContact(p.id, true);
    if (ok) {
      toast(t('{name} is no longer suggested.', { name: p.label }), {
        action: { label: t('Undo'), onClick: () => { void onHideContact(p.id, false); } },
      });
    }
  }

  const description = (
    // A long name gives way; a collection's size stays in view.
    <span className="flex min-w-0">
      <span className="truncate">{subject.title}</span>
      {subject.kind === 'collection' && (
        <span className="shrink-0 whitespace-pre">{` · ${tn(subject.count, '{n} recipe', '{n} recipes')}`}</span>
      )}
    </span>
  );

  const smallAction = 'inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-medium bg-sk-surface-low dark:bg-muted text-sk-on-surface dark:text-foreground hover:bg-sk-surface-container dark:hover:bg-muted/80 transition-colors';

  return (
    <Sheet
      open={isOpen}
      onClose={onClose}
      title={isCollection ? t('Send collection') : t('Send recipe')}
      description={description}
      // With nobody to choose from, the address is what is needed; with
      // people, a keyboard sliding up would cover them.
      initialFocus={people.length === 0 ? emailRef : undefined}
      nested={nested}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {people.length > 0 && (
          <div>
            <p id="send-people-label" className="text-sm font-medium text-sk-on-surface-variant dark:text-muted-foreground">
              {t('Send to')}
            </p>
            {/* Sideways when there are more than fit, to the sheet's edges. */}
            <div
              role="group"
              aria-labelledby="send-people-label"
              data-testid="send-people"
              className="-mx-5 mt-2 flex gap-1 overflow-x-auto scrollbar-none px-4 pb-1"
            >
              {people.map((p) => {
                const isChosen = p.id === chosenId;
                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={isChosen}
                    aria-label={p.fullName === p.email ? p.email : `${p.fullName}, ${p.email}`}
                    title={p.email}
                    onClick={() => choose(p)}
                    data-pressable="surface"
                    className="flex w-[76px] shrink-0 flex-col items-center gap-1.5 rounded-2xl px-1 pt-1.5 pb-1"
                  >
                    <span
                      aria-hidden="true"
                      className={`relative flex h-14 w-14 items-center justify-center rounded-full text-lg font-semibold transition-shadow ${TONES[p.tone]} ${isChosen ? 'ring-2 ring-sk-primary ring-offset-2 ring-offset-white dark:ring-offset-card' : ''}`}
                    >
                      {p.initials}
                      {isChosen && (
                        <span className="absolute -bottom-0.5 -right-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-sk-primary text-white dark:text-sk-on-primary-fixed ring-2 ring-white dark:ring-card">
                          <Check className="h-3 w-3" strokeWidth={3} />
                        </span>
                      )}
                    </span>
                    <span aria-hidden="true" className={`w-full truncate text-center text-xs text-sk-on-surface dark:text-foreground ${isChosen ? 'font-semibold' : ''}`}>
                      {p.label}
                    </span>
                    {p.detail && (
                      <span aria-hidden="true" className="-mt-1 w-full truncate text-center text-[10px] leading-tight text-sk-on-surface-variant dark:text-muted-foreground">
                        {p.detail}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {chosen && !renaming && (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span className="min-w-0 basis-full truncate text-xs text-sk-on-surface-variant dark:text-muted-foreground" data-testid="send-chosen-address">
                  {t('To {email}', { email: chosen.email })}
                </span>
                {onRenameContact && (
                  <button type="button" onClick={() => startRename(chosen)} className={smallAction}>
                    <Pencil className="h-3.5 w-3.5" />
                    {t('Rename')}
                  </button>
                )}
                {onHideContact && (
                  <button type="button" onClick={() => void stopSuggesting(chosen)} className={smallAction}>
                    <EyeOff className="h-3.5 w-3.5" />
                    {t('Stop suggesting')}
                  </button>
                )}
              </div>
            )}

            {chosen && renaming && (
              <div className="mt-3 space-y-2">
                <Label htmlFor="contact-name" className="text-xs font-medium text-sk-on-surface-variant dark:text-muted-foreground">
                  {t('Your name for {email}', { email: chosen.email })}
                </Label>
                <div className="flex gap-2">
                  <Input
                    ref={nameRef}
                    id="contact-name"
                    value={nameDraft}
                    maxLength={MAX_NICKNAME}
                    onChange={(e) => setNameDraft(e.target.value)}
                    // Enter saves the name; it must never send the recipe.
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') { e.preventDefault(); void saveName(chosen); }
                      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setRenaming(false); }
                    }}
                    autoComplete="off"
                    className="min-w-0 flex-1"
                  />
                  <Button type="button" size="sm" onClick={() => void saveName(chosen)} className="h-9 bg-sk-primary hover:bg-sk-primary-container dark:bg-primary dark:hover:bg-primary/90 text-white dark:text-primary-foreground border-0">
                    {t('Save')}
                  </Button>
                  <Button type="button" size="sm" variant="outline" onClick={() => setRenaming(false)} className="h-9">
                    {t('Cancel')}
                  </Button>
                </div>
                <p className="text-xs text-sk-on-surface-variant dark:text-muted-foreground">
                  {t('Only you see this name. Leave it empty for the name from their account.')}
                </p>
              </div>
            )}
          </div>
        )}

        <div className="space-y-1.5">
          <Label htmlFor="recipient-email" className="font-medium text-sk-on-surface-variant dark:text-muted-foreground">
            {people.length > 0 ? t('Or another email address') : t('Recipient email')}
          </Label>
          <Input
            ref={emailRef}
            id="recipient-email"
            type="email"
            inputMode="email"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              // Typing an address means that address, not the person chosen.
              if (e.target.value) setChosenId(null);
            }}
            placeholder="friend@example.com"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            // Lighter than the app's placeholder, which beside a chosen
            // person read as an address already filled in.
            className="placeholder:text-sk-outline dark:placeholder:text-muted-foreground/80"
          />
        </div>

        <p className="text-xs text-sk-on-surface-variant dark:text-muted-foreground">
          {isCollection
            ? t('The recipient will see this collection in their inbox and can add it to their own, with copies of your recipes in it. Recipes from connected accounts stay behind.')
            : t('The recipient will see this recipe in their inbox and can choose to add it to their recipes.')}
        </p>

        <div className="flex gap-2">
          <Button type="button" variant="outline" onClick={onClose} className="flex-1 h-10">
            {t('Cancel')}
          </Button>
          <Button
            type="submit"
            disabled={isSubmitting || !recipient}
            className="flex-1 h-10 bg-sk-primary hover:bg-sk-primary-container dark:bg-primary dark:hover:bg-primary/90 text-white dark:text-primary-foreground border-0"
          >
            <Send className="w-4 h-4 mr-2" />
            {isSubmitting ? t('Sending…') : t('Send')}
          </Button>
        </div>
      </form>
    </Sheet>
  );
}
