import { useState, useRef, useEffect } from 'react';
import { Send, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogDescription, DialogOverlay, DialogPortal, DialogTitle } from '@/components/ui/dialog';
import type { Recipe, Contact } from '@/types';
import { useT } from '@/i18n';

interface Props {
  recipe: Recipe;
  contacts: Contact[];
  isOpen: boolean;
  onClose: () => void;
  onSend: (recipe: Recipe, recipientEmail: string) => Promise<boolean>;
}

export function SendRecipeModal({ recipe, contacts, isOpen, onClose, onSend }: Props) {
  const t = useT();
  const [email, setEmail] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setEmail('');
      setError(null);
      setShowSuggestions(false);
    }
  }, [isOpen]);

  const suggestions = email.length >= 1
    ? contacts.filter((c) => c.contact_email.includes(email.toLowerCase())).slice(0, 5)
    : [];

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!email.trim()) return;
    setError(null);
    setIsSubmitting(true);
    try {
      const ok = await onSend(recipe, email.trim());
      if (ok) onClose();
    } finally {
      setIsSubmitting(false);
    }
  }

  // A real dialog rather than a fixed overlay, because it opens on top of the
  // recipe drawer, which is one. As a plain overlay it could only work with
  // the recipe closed first: the drawer's dialog swallowed clicks on the email
  // field, and Escape closed the recipe underneath while this stayed open.
  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open) onClose(); }}>
      {/* A dialog nested in another does not get a backdrop of its own unless
          asked. Without one the form floats on an undimmed recipe, and a click
          beside it lands on nothing. */}
      <DialogPortal>
        <DialogOverlay forceRender className="bg-black/40" />
      </DialogPortal>
      <DialogContent
        showCloseButton={false}
        initialFocus={inputRef}
        className="w-[calc(100%-2rem)] sm:max-w-sm bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-xl p-6 gap-5"
      >
        <div className="flex items-center justify-between">
          <div className="min-w-0">
            <DialogTitle className="text-lg font-bold text-zinc-900 dark:text-zinc-50">{t('Send recipe')}</DialogTitle>
            <DialogDescription className="text-sm text-zinc-500 dark:text-zinc-400 mt-0.5 truncate max-w-[220px]">{recipe.title}</DialogDescription>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('Close')}
            className="p-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors text-zinc-400"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5 relative">
            <Label htmlFor="recipient-email" className="font-semibold text-zinc-700 dark:text-zinc-300">
              {t('Recipient email')}
            </Label>
            <Input
              ref={inputRef}
              id="recipient-email"
              type="email"
              value={email}
              onChange={(e) => { setEmail(e.target.value); setError(null); setShowSuggestions(true); }}
              onFocus={() => setShowSuggestions(true)}
              onBlur={() => setTimeout(() => setShowSuggestions(false), 150)}
              placeholder="friend@example.com"
              required
              autoComplete="off"
              className={error ? 'border-red-400 focus-visible:ring-red-400' : ''}
            />
            {/* Contact autocomplete */}
            {showSuggestions && suggestions.length > 0 && (
              <div className="absolute top-full left-0 right-0 mt-1 bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl shadow-lg z-10 overflow-hidden">
                {suggestions.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onMouseDown={() => { setEmail(c.contact_email); setShowSuggestions(false); }}
                    className="w-full text-left px-3 py-2.5 text-sm text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-700 transition-colors"
                  >
                    {c.contact_email}
                  </button>
                ))}
              </div>
            )}
          </div>

          {error && (
            <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
          )}

          <p className="text-xs text-sk-on-surface-variant dark:text-muted-foreground">
            {t('The recipient will see this recipe in their inbox and can choose to add it to their recipes.')}
          </p>

          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={onClose} className="flex-1">
              {t('Cancel')}
            </Button>
            <Button
              type="submit"
              disabled={isSubmitting}
              className="flex-1 bg-sk-primary hover:bg-sk-primary-container dark:bg-primary dark:hover:bg-primary/90 text-white dark:text-primary-foreground border-0"
            >
              <Send className="w-4 h-4 mr-2" />
              {isSubmitting ? t('Sending…') : t('Send')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
