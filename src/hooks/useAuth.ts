import { useState, useEffect } from 'react';
import type { User } from '@supabase/supabase-js';
import { emailLink, openedFromExpiredLink, openedFromInviteLink, openedFromRecoveryLink, supabase, takeEmailLinkFromAddress } from '@/lib/supabase';
import { isExpiredLinkHash } from '@/lib/recoveryLink';
import { describeAuthError, isConnectionError } from '@/lib/authErrors';
import type { EmailLink } from '@/lib/recoveryLink';
import { describeClosedSignup, isSignupOpen } from '@/lib/signupOpen';
import { clearPrivateCaches } from '@/lib/clearPrivateCaches';
import { msg } from '@/i18n';

export function useAuth() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  // From the link itself, not only the event: see src/lib/recoveryLink.ts.
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(openedFromRecoveryLink || openedFromInviteLink);
  // An invited person has no password yet; the same form, worded as a welcome.
  const [isInvite, setIsInvite] = useState(openedFromInviteLink || emailLink?.type === 'invite');
  // A link from one of our emails that the person has not redeemed yet.
  const [pendingLink, setPendingLink] = useState<EmailLink | null>(emailLink);
  // A link that was used up or has expired: said on the sign-in screen.
  const [linkExpired, setLinkExpired] = useState(openedFromExpiredLink);

  useEffect(() => {
    // onAuthStateChange is the single source of truth for initial state.
    // It always fires INITIAL_SESSION (or PASSWORD_RECOVERY) on mount before
    // any async getUser() call could resolve — eliminating the race condition
    // where loading was set false before PASSWORD_RECOVERY fired.
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') {
        setIsPasswordRecovery(true);
      } else if (event === 'SIGNED_OUT' || event === 'USER_UPDATED') {
        // Only these end recovery: the new password was set, or the person
        // left. SIGNED_IN, INITIAL_SESSION and TOKEN_REFRESHED all arrive
        // around a recovery link, in no fixed order, and INITIAL_SESSION
        // clearing it is what sent the link straight to the vault.
        setIsPasswordRecovery(false);
      }
      // Also when the session ends without the button (expired, or signed out
      // in another tab): the offline copy is the previous person's.
      if (event === 'SIGNED_OUT') void clearPrivateCaches();
      setUser(session?.user ?? null);
      setLoading(false);
    });

    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    // A link from an email can arrive in a tab where the app already runs:
    // the address changes only after the `#`, so nothing loads again and the
    // check at load (src/lib/supabase.ts) never sees it. A page restored from
    // the back-forward cache does not run its scripts again either.
    function readAddress() {
      if (isExpiredLinkHash(window.location.hash)) {
        try { window.history.replaceState(null, '', window.location.pathname); } catch { /* stays */ }
        setPendingLink(null);
        setLinkExpired(true);
        return;
      }
      const link = takeEmailLinkFromAddress();
      if (!link) return;
      setPendingLink(link);
      setIsInvite(link.type === 'invite');
      setLinkExpired(false);
    }
    function onPageShow(event: PageTransitionEvent) {
      if (event.persisted) readAddress();
    }
    window.addEventListener('hashchange', readAddress);
    window.addEventListener('popstate', readAddress);
    window.addEventListener('pageshow', onPageShow);
    return () => {
      window.removeEventListener('hashchange', readAddress);
      window.removeEventListener('popstate', readAddress);
      window.removeEventListener('pageshow', onPageShow);
    };
  }, []);

  async function signInWithEmail(email: string): Promise<{ error: string | null }> {
    const { error } = await supabase.auth.signInWithOtp({
      email,
      // A magic link signs up whoever asks for one unless told not to. While
      // the app is invitation only it must never make an account.
      options: { emailRedirectTo: window.location.origin, shouldCreateUser: isSignupOpen() },
    });
    if (error) return { error: isConnectionError(error) ? describeAuthError(error) : describeClosedSignup(error.message) };
    return { error: null };
  }

  async function signInWithPassword(email: string, password: string): Promise<{ error: string | null }> {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) return { error: describeAuthError(error) };
    if (!data.session) return { error: msg('Sign in failed — please try again or use a magic link.') };
    return { error: null };
  }

  async function signUpWithPassword(email: string, password: string): Promise<{ error: string | null; needsConfirmation?: boolean }> {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { emailRedirectTo: window.location.origin },
    });
    if (error) return { error: isConnectionError(error) ? describeAuthError(error) : describeClosedSignup(error.message) };
    // session is null when email confirmation is required
    const needsConfirmation = !data.session;
    return { error: null, needsConfirmation };
  }

  async function sendPasswordReset(email: string): Promise<{ error: string | null }> {
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: window.location.origin,
    });
    if (error) return { error: describeAuthError(error) };
    return { error: null };
  }

  async function updatePassword(newPassword: string): Promise<{ error: string | null }> {
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) return { error: describeAuthError(error) };
    setIsPasswordRecovery(false);
    return { error: null };
  }

  /**
   * Redeems the link from the email: only now, on the person's own press, is
   * the single-use token spent (see recoveryLink.ts). An invitation or a reset
   * goes on to the set-password form, which the caller is already showing.
   */
  async function redeemLink(): Promise<{ error: string | null }> {
    if (!pendingLink) return { error: null };
    const { tokenHash, type } = pendingLink;
    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
    if (error && isConnectionError(error)) {
      // The server was never reached, so the token is unspent: keep the link
      // and let the person press again. Calling it expired here is what told
      // someone on 2026-11-30 that a working invitation had run out.
      return { error: describeAuthError(error) };
    }
    if (error) {
      // The server refused it: this link will not work again.
      setPendingLink(null);
      setIsPasswordRecovery(false);
      setLinkExpired(true);
      return { error: msg('This link no longer works: it was already used, or it has expired.') };
    }
    if (type === 'invite' || type === 'recovery') {
      setIsInvite(type === 'invite');
      setIsPasswordRecovery(true);
    }
    setPendingLink(null);
    setLinkExpired(false);
    return { error: null };
  }

  async function resendConfirmation(email: string): Promise<{ error: string | null }> {
    const { error } = await supabase.auth.resend({ type: 'signup', email });
    if (error) return { error: describeAuthError(error) };
    return { error: null };
  }

  async function signOut() {
    await supabase.auth.signOut();
    await clearPrivateCaches();
  }

  return {
    user, loading, isPasswordRecovery, isInvite, pendingLink, linkExpired,
    redeemLink, signInWithEmail, signInWithPassword, signUpWithPassword,
    sendPasswordReset, updatePassword, resendConfirmation, signOut,
  };
}
