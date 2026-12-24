import { useCallback, useRef, useState } from 'react';
import {
  LogOut, KeyRound, Eye, EyeOff, X, Download, Trash2, Sparkles, MessageSquare,
  Settings, Sun, Moon, ShieldCheck, UserRound, ChevronRight, Compass, Info, Snowflake } from 'lucide-react';
import { toast } from 'sonner';
import type { User as SupabaseUser } from '@supabase/supabase-js';
import { useAuth } from '@/hooks/useAuth';
import { useChristmas } from '@/hooks/useChristmas';
import { supabase } from '@/lib/supabase';
import { apiFetch } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { AnchoredMenu } from '@/components/AnchoredMenu';
import { Label } from '@/components/ui/label';
import { FeedbackDialog } from '@/components/FeedbackDialog';
import { AboutSheet } from '@/components/AboutSheet';
import { Sheet } from '@/components/Sheet';
import { cn } from '@/lib/utils';
import { displayNameOf, initialsOf, MAX_NAME_LENGTH } from '@/lib/displayName';
import { msg, tn, translateMessage, useT } from '@/i18n';
import { rich } from '@/i18n/rich';

interface Props {
  user: SupabaseUser;
  /**
   * Where the avatar sits. `header`: top right on a computer, opening a menu
   * under it. `tab`: the last tab of the phone's bottom bar ("You"), opening
   * a sheet. Both offer the same entries.
   */
  variant: 'header' | 'tab';
  onSignOut: () => void;
  onOpenSettings: () => void;
  /** The guide for someone new: Home Screen, first recipe, Shortcuts. */
  onOpenFirstSteps?: () => void;
  onOpenWhatsNew?: () => void;
  /** Dot on the avatar and the menu entry when there are unread release notes. */
  hasUnreadReleases?: boolean;
  /** The view on screen, added to a feedback report. */
  currentView?: string;
  isAdmin?: boolean;
  onOpenAdmin?: () => void;
  isDark: boolean;
  onToggleTheme: () => void;
}

const ROW = 'w-full flex items-center gap-3 px-3 min-h-11 rounded-xl text-sm font-sans text-sk-on-surface dark:text-foreground hover:bg-sk-surface-low dark:hover:bg-muted transition-colors text-left';
const ROW_ICON = 'w-4 h-4 shrink-0 text-sk-outline dark:text-muted-foreground';

function SwitchKnob({ on }: { on: boolean }) {
  return (
    <span aria-hidden="true" className={`relative h-6 w-10 shrink-0 rounded-full transition-colors ${on ? 'bg-sk-primary dark:bg-primary' : 'bg-sk-outline-variant dark:bg-muted'}`}>
      <span className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-4' : ''}`} />
    </span>
  );
}

/**
 * The account: who is signed in, and everything that is about the person or
 * the app rather than about recipes (Settings, light or dark, the admin
 * dashboard, release notes, feedback, export, password, sign-out).
 *
 * These used to be spread over the top bar (theme, Settings, avatar) and the
 * tab bars (Admin), which left a phone's top bar with five buttons beside the
 * name. They are one list now, reached from the avatar.
 */
export function UserMenu({
  user, variant, onSignOut, onOpenSettings, onOpenFirstSteps, onOpenWhatsNew, hasUnreadReleases = false, currentView,
  isAdmin = false, onOpenAdmin, isDark, onToggleTheme,
}: Props) {
  const t = useT();
  const { updatePassword } = useAuth();
  const { season: christmasSeason, on: christmas, setOn: setChristmas } = useChristmas();
  // The word typed to confirm deleting the account, in the app's language.
  const confirmWord = t('delete##the word to type');
  const [open, setOpen] = useState(false);
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showFeedback, setShowFeedback] = useState(false);
  const [showAbout, setShowAbout] = useState(false);
  const [showExport, setShowExport] = useState(false);
  const [showName, setShowName] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const [isSavingName, setIsSavingName] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const anchor = useRef<HTMLButtonElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const close = useCallback(() => setOpen(false), []);

  /** Closes the list, then does the thing: no entry leaves the list open behind it. */
  const go = (action: () => void) => () => { setOpen(false); action(); };

  function openChangePassword() {
    setNewPassword('');
    setError(null);
    setShowPassword(false);
    setShowChangePassword(true);
  }

  function openDeleteConfirm() {
    setDeleteConfirmText('');
    setShowDeleteConfirm(true);
  }

  function openName() {
    setNameDraft(displayNameOf(user));
    setNameError(null);
    setShowName(true);
  }

  async function handleSaveName(e: React.FormEvent) {
    e.preventDefault();
    setIsSavingName(true);
    setNameError(null);
    try {
      // Kept on the account itself (user metadata), so it follows the person
      // to every device. USER_UPDATED then hands useAuth the new user.
      const { error: failure } = await supabase.auth.updateUser({ data: { full_name: nameDraft.trim() } });
      if (failure) { setNameError(t('The name could not be saved. Please try again.')); return; }
      toast.success(nameDraft.trim() ? t('Name saved.') : t('Name removed.'));
      setShowName(false);
    } catch {
      setNameError(t('The name could not be saved. Please try again.'));
    } finally {
      setIsSavingName(false);
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setIsSubmitting(true);
    setError(null);
    try {
      const { error } = await updatePassword(newPassword);
      if (error) { setError(error); return; }
      toast.success(t('Password updated!'));
      setShowChangePassword(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : msg('Something went wrong.'));
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleExportRecipes() {
    setShowExport(false);
    const id = toast.loading(t('Exporting recipes…'));
    try {
      const { data, error } = await supabase
        .from('recipes')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: true });
      if (error) throw error;

      const json = JSON.stringify(data, null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `speisekammer-recipes-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success(tn(data?.length ?? 0, 'Exported {n} recipe', 'Exported {n} recipes'), { id });
    } catch (err) {
      toast.error(err instanceof Error ? translateMessage(err.message) : t('Export failed'), { id });
    }
  }

  async function handleDeleteAccount() {
    setIsDeleting(true);
    try {
      const res = await apiFetch('/api/account', { method: 'DELETE' });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Failed to delete account');
      }
      toast.success(t('Account deleted.'));
      onSignOut();
    } catch (err) {
      toast.error(translateMessage(err instanceof Error ? err.message : msg('Failed to delete account')));
    } finally {
      setIsDeleting(false);
      setShowDeleteConfirm(false);
    }
  }

  const avatarUrl: string | undefined = user.user_metadata?.avatar_url;
  const displayName = displayNameOf(user);
  const email = user.email ?? '';
  const initials = initialsOf(user);
  const viaGoogle = user.app_metadata?.provider === 'google';

  const avatar = avatarUrl ? (
    <img src={avatarUrl} alt="" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
  ) : (
    <span className="w-full h-full bg-sk-primary text-white dark:text-primary-foreground font-bold flex items-center justify-center">
      {initials}
    </span>
  );
  const label = hasUnreadReleases ? t('Account menu, new updates available') : t('Account menu');

  const entries = (
    <>
      {/* Who is signed in. Not a button: it used to be drawn as one. */}
      <div className="flex items-center gap-3 pl-3 pr-12 pt-1 pb-3">
        <div className="shrink-0 w-11 h-11 rounded-full overflow-hidden text-base">{avatar}</div>
        <div className="min-w-0">
          {displayName && (
            <p className="text-sm font-semibold text-sk-on-surface dark:text-foreground truncate">{displayName}</p>
          )}
          <p className="text-xs text-sk-on-surface-variant dark:text-muted-foreground truncate">{email}</p>
          {viaGoogle && (
            <p className="text-xs text-sk-on-surface-variant dark:text-muted-foreground">{t('Signed in with Google')}</p>
          )}
        </div>
      </div>

      <div className="border-t border-sk-outline-variant/40 dark:border-border pt-1.5">
        <button type="button" onClick={go(openName)} className={ROW}>
          <UserRound className={ROW_ICON} />
          <span className="flex-1">{t('Your name')}</span>
          <span className="max-w-[45%] truncate text-sk-on-surface-variant dark:text-muted-foreground">{displayName || t('Add')}</span>
          <ChevronRight className="w-4 h-4 shrink-0 text-sk-outline-variant dark:text-muted-foreground/50" aria-hidden="true" />
        </button>
        <button type="button" onClick={go(onOpenSettings)} className={ROW} title={t('Settings')}>
          <Settings className={ROW_ICON} />
          {t('Settings')}
        </button>
        {/* Stays open: the change is visible behind it, and may be undone at once. */}
        <button
          type="button"
          role="switch"
          aria-checked={isDark}
          onClick={onToggleTheme}
          className={ROW}
          title={isDark ? t('Switch to light mode') : t('Switch to dark mode')}
        >
          {isDark ? <Moon className={ROW_ICON} /> : <Sun className={ROW_ICON} />}
          <span className="flex-1">{t('Dark mode')}</span>
          <SwitchKnob on={isDark} />
        </button>
        {/* Only from the first Sunday of Advent to 6 January. */}
        {christmasSeason && (
          <button type="button" role="switch" aria-checked={christmas} onClick={() => setChristmas(!christmas)} className={ROW}>
            <Snowflake className={ROW_ICON} />
            <span className="flex-1">{t('Christmas mood')}</span>
            <SwitchKnob on={christmas} />
          </button>
        )}
        {isAdmin && onOpenAdmin && (
          <button type="button" onClick={go(onOpenAdmin)} className={ROW}>
            <ShieldCheck className={ROW_ICON} />
            {t('Admin')}
          </button>
        )}
      </div>

      <div className="mt-1.5 border-t border-sk-outline-variant/40 dark:border-border pt-1.5">
        {onOpenFirstSteps && (
          <button type="button" onClick={go(onOpenFirstSteps)} className={ROW}>
            <Compass className={ROW_ICON} />
            {t('First steps')}
          </button>
        )}
        {onOpenWhatsNew && (
          <button type="button" onClick={go(onOpenWhatsNew)} className={ROW}>
            <Sparkles className={ROW_ICON} />
            <span className="flex-1">{t("What's new")}</span>
            {hasUnreadReleases && (
              <span className="w-2 h-2 rounded-full bg-sk-primary shrink-0" aria-label={t('unread updates')} />
            )}
          </button>
        )}
        <button type="button" onClick={go(() => setShowAbout(true))} className={ROW}>
          <Info className={ROW_ICON} />
          {t('About Speisekammer')}
        </button>
        <button type="button" onClick={go(() => setShowFeedback(true))} className={ROW}>
          <MessageSquare className={ROW_ICON} />
          {t('Send feedback')}
        </button>
        <button type="button" onClick={go(() => setShowExport(true))} className={ROW}>
          <Download className={ROW_ICON} />
          {t('Export recipes')}
        </button>
        <button type="button" onClick={go(openChangePassword)} className={ROW}>
          <KeyRound className={ROW_ICON} />
          {t('Change password')}
        </button>
      </div>

      <div className="mt-1.5 border-t border-sk-outline-variant/40 dark:border-border pt-1.5">
        <button type="button" onClick={go(onSignOut)} className={ROW}>
          <LogOut className={ROW_ICON} />
          {t('Sign out')}
        </button>
        <button type="button" onClick={go(openDeleteConfirm)} className={cn(ROW, 'text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20')}>
          <Trash2 className="w-4 h-4 shrink-0" />
          {t('Delete account')}
        </button>
      </div>
    </>
  );

  return (
    <>
      {variant === 'header' ? (
        <div className="relative hidden lg:block">
          <button
            ref={anchor}
            onClick={() => setOpen((v) => !v)}
            className="relative flex items-center justify-center w-10 h-10 rounded-full overflow-hidden text-sm ring-2 ring-transparent hover:ring-sk-primary transition-all focus:outline-none focus-visible:ring-sk-primary"
            aria-label={label}
            aria-expanded={open}
          >
            {avatar}
          </button>
          {hasUnreadReleases && (
            // Outside the button so `overflow-hidden` on the avatar cannot clip it.
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-sk-primary ring-2 ring-white dark:ring-zinc-900"
            />
          )}
          {/* Through AnchoredMenu (a portal), not inside the header: the header
              is glass itself, and a backdrop-filter inside another one can only
              blur what lies within its parent. */}
          <AnchoredMenu
            open={open}
            onClose={close}
            anchorRef={anchor}
            className="w-72 glass glass-menu rounded-2xl p-2 animate-in fade-in zoom-in-95 duration-200"
          >
            {entries}
          </AnchoredMenu>
        </div>
      ) : (
        <>
          {/* A tab like the others, so it takes its share of the bar. It is
              "current" while the admin dashboard is open, which is reached
              from here. */}
          <button
            onClick={() => setOpen(true)}
            aria-label={label}
            aria-haspopup="dialog"
            aria-current={currentView === 'admin' ? 'page' : undefined}
            // Like the other tabs: fades when pressed, does not shrink.
            data-pressable="surface"
            className={`relative z-10 flex flex-col items-center justify-center gap-0.5 flex-1 min-w-0 rounded-full transition-colors ${
              currentView === 'admin' ? 'text-sk-primary dark:text-primary' : 'text-sk-on-surface-variant dark:text-muted-foreground'
            }`}
          >
            <span className="relative block w-5 h-5">
              <span className="block w-full h-full rounded-full overflow-hidden text-[10px] leading-none">{avatar}</span>
              {hasUnreadReleases && (
                <span aria-hidden="true" className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full bg-sk-primary ring-2 ring-white dark:ring-zinc-900" />
              )}
            </span>
            <span className="text-[10px] font-semibold font-sans">{t('You')}</span>
          </button>
          <Sheet open={open} onClose={close} title={t('You')} hideTitle className="[&>div:last-child]:px-2">
            {entries}
          </Sheet>
        </>
      )}

      <AboutSheet open={showAbout} onClose={() => setShowAbout(false)} />

      <FeedbackDialog isOpen={showFeedback} onClose={() => setShowFeedback(false)} view={currentView} />

      <Sheet
        open={showName}
        onClose={() => setShowName(false)}
        title={t('Your name')}
        description={t('Shown in your account and used for the letters on your avatar.')}
        initialFocus={nameInput}
      >
        <form onSubmit={handleSaveName} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor={`display-name-${variant}`} className="font-sans font-semibold text-sk-on-surface-variant dark:text-muted-foreground text-xs uppercase tracking-widest">
              {t('Name')}
            </Label>
            <Input
              id={`display-name-${variant}`}
              ref={nameInput}
              value={nameDraft}
              onChange={(e) => { setNameDraft(e.target.value); setNameError(null); }}
              maxLength={MAX_NAME_LENGTH}
              autoComplete="name"
              placeholder={t('e.g. Anna Schmidt')}
              className="bg-sk-surface-highest dark:bg-input border-0 focus-visible:ring-sk-primary/30 rounded-xl"
            />
          </div>
          {nameError && <p role="alert" className="text-sm text-destructive">{nameError}</p>}
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={() => setShowName(false)} className="flex-1 rounded-full">{t('Cancel')}</Button>
            <Button type="submit" disabled={isSavingName} className="flex-1 rounded-full bg-sk-primary hover:bg-sk-primary-container text-white dark:text-primary-foreground border-0">
              {isSavingName ? t('Saving…') : t('Save')}
            </Button>
          </div>
        </form>
      </Sheet>

      <Sheet
        open={showExport}
        onClose={() => setShowExport(false)}
        title={t('Export your recipes?')}
        description={t('Downloads one file (JSON) with all your own recipes: text, tags, nutrition and notes. Photo files are not in it, only their addresses.')}
      >
        <div className="flex gap-2">
          <Button type="button" variant="outline" onClick={() => setShowExport(false)} className="flex-1 rounded-full">{t('Cancel')}</Button>
          <Button type="button" onClick={handleExportRecipes} className="flex-1 rounded-full bg-sk-primary hover:bg-sk-primary-container text-white dark:text-primary-foreground border-0">
            {t('Export')}
          </Button>
        </div>
      </Sheet>

      {/* Change password modal */}
      {showChangePassword && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <div className="w-full max-w-sm bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-xl p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-50">{t('Change password')}</h2>
              <button
                onClick={() => setShowChangePassword(false)}
                aria-label={t('Close')}
                className="p-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors text-zinc-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleChangePassword} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="new-password" className="font-semibold text-zinc-700 dark:text-zinc-300">{t('New password')}</Label>
                <div className="relative">
                  <Input
                    id="new-password"
                    type={showPassword ? 'text' : 'password'}
                    value={newPassword}
                    onChange={(e) => { setNewPassword(e.target.value); setError(null); }}
                    placeholder={t('Min. 8 characters')}
                    required
                    minLength={8}
                    autoComplete="new-password"
                    autoFocus
                    className={`pr-10 ${error ? 'border-red-400 focus-visible:ring-red-400' : ''}`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? t('Hide password') : t('Show password')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              {error && (
                <p className="text-sm text-red-600 dark:text-red-400">{translateMessage(error)}</p>
              )}
              <div className="flex gap-2">
                <Button type="button" variant="outline" onClick={() => setShowChangePassword(false)} className="flex-1">
                  {t('Cancel')}
                </Button>
                <Button type="submit" disabled={isSubmitting} className="flex-1 bg-sk-primary hover:bg-sk-primary-container text-white dark:text-primary-foreground border-0">
                  {isSubmitting ? t('Saving…') : t('Save password')}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete account confirmation modal */}
      {showDeleteConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <div className="w-full max-w-sm bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-xl p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-red-600 dark:text-red-400">{t('Delete account')}</h2>
              <button
                onClick={() => setShowDeleteConfirm(false)}
                aria-label={t('Close')}
                className="p-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors text-zinc-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              {t('This will permanently delete your account and all your recipes, meal plans, and settings. This cannot be undone.')}
            </p>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              {rich(t, 'Type <word>{word}</word> to confirm.', {
                word: (text) => <span className="font-mono font-bold text-zinc-900 dark:text-zinc-100">{text}</span>,
              }, { word: confirmWord })}
            </p>
            <Input
              value={deleteConfirmText}
              onChange={(e) => setDeleteConfirmText(e.target.value)}
              placeholder={confirmWord}
              autoFocus
            />
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={() => setShowDeleteConfirm(false)} className="flex-1">
                {t('Cancel')}
              </Button>
              <Button
                type="button"
                disabled={deleteConfirmText.trim().toLowerCase() !== confirmWord || isDeleting}
                onClick={handleDeleteAccount}
                className="flex-1 bg-red-600 hover:bg-red-700 text-white border-0"
              >
                {isDeleting ? t('Deleting…') : t('Delete account')}
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
