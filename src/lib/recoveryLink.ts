/**
 * A password-reset email links back to the app with the recovery session in
 * the hash (Supabase's implicit flow): `#access_token=…&type=recovery&…`.
 *
 * useAuth starts in recovery mode from this, instead of waiting for the
 * PASSWORD_RECOVERY event. That event is sent from a setTimeout inside the
 * client's initialisation, and INITIAL_SESSION from the subscriber's own async
 * path, so they arrive in no fixed order; INITIAL_SESSION used to clear
 * recovery mode, and the reset link then opened the vault instead of "Set New
 * Password" (found by tests/e2e/authFlows.spec.ts). An error redirect (expired
 * link) carries no access token and is not recovery.
 */
export function isRecoveryHash(hash: string): boolean {
  return linkType(hash) === 'recovery';
}

/**
 * An invitation (Supabase → Authentication → Users → Invite user) arrives the
 * same way with `type=invite`. It signs the person in to an account that has
 * no password yet, so they are asked to choose one, like after a reset;
 * otherwise their next sign-in would have to be a magic link or a reset.
 */
export function isInviteHash(hash: string): boolean {
  return linkType(hash) === 'invite';
}

function linkType(hash: string): string | null {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  return params.get('access_token') ? params.get('type') : null;
}

/**
 * The links in our own email templates (supabase/templates/) carry a token for
 * the app to redeem, not a finished session:
 * `https://<app>/#token_hash=…&type=invite`.
 *
 * Supabase's default link went to its own server, which redeemed the token on
 * the first GET and redirected. Anything that fetched the link used it up: an
 * invitation sent to a web.de address was opened twice within two seconds
 * (2026-11-29, in the Auth log), the first request took the token, and the
 * person found the plain sign-in page. Here a fetch only gets the app's HTML;
 * the token is redeemed when a person presses the button on the page (see
 * useAuth.redeemLink), which a link checker does not do.
 *
 * In the hash, like Supabase's own tokens: it is not sent to the server, so it
 * is in no access log, and Sentry already cuts the hash off every address.
 * A query string is read as well, in case a mail program moves it there.
 */
export type EmailLinkType = 'invite' | 'recovery' | 'email' | 'email_change';
export interface EmailLink {
  tokenHash: string;
  type: EmailLinkType;
  /**
   * The address the link was sent to, for the set-password form to show
   * (`&email=` in the invitation and reset templates). Display only: the token
   * alone decides which account is signed in, so a changed address in the
   * link changes nothing but the text. Links in older emails have none.
   */
  email?: string;
}

const LINK_TYPES: Record<string, EmailLinkType> = {
  invite: 'invite',
  recovery: 'recovery',
  email: 'email',
  // The names Supabase used before `email`; a template may still say them.
  magiclink: 'email',
  signup: 'email',
  email_change: 'email_change',
};

export function readEmailLink(hash: string, search = ''): EmailLink | null {
  for (const part of [hash.replace(/^#/, ''), search.replace(/^\?/, '')]) {
    const params = new URLSearchParams(part);
    const tokenHash = params.get('token_hash');
    const type = LINK_TYPES[params.get('type') ?? ''];
    // Supabase's token hashes are hex or base64url; anything else is not one.
    if (tokenHash && type && /^[A-Za-z0-9_-]{16,}$/.test(tokenHash)) {
      const email = readAddress(params.get('email'));
      return email ? { tokenHash, type, email } : { tokenHash, type };
    }
  }
  return null;
}

/**
 * An address as the template wrote it. Supabase may or may not encode it, and
 * a `+` that was not encoded comes out of URLSearchParams as a space; an
 * address never holds a space, so it is turned back.
 */
function readAddress(value: string | null): string | undefined {
  const email = value?.trim().replace(/ /g, '+');
  if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return undefined;
  return email;
}

/**
 * Supabase's own redirect after a link that no longer works:
 * `#error=access_denied&error_code=otp_expired&…`. Links sent before the
 * templates changed still arrive this way.
 */
export function isExpiredLinkHash(hash: string): boolean {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  return !params.get('access_token') && (params.get('error_code') === 'otp_expired' || params.get('error') === 'access_denied');
}
