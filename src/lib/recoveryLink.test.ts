import { describe, expect, it } from 'vitest';
import { isInviteHash, isRecoveryHash } from './recoveryLink';
import { isExpiredLinkHash, readEmailLink } from './recoveryLink';

describe('isRecoveryHash', () => {
  it('recognises the link from a password-reset email', () => {
    expect(isRecoveryHash('#access_token=abc&expires_in=3600&refresh_token=r&token_type=bearer&type=recovery')).toBe(true);
    expect(isRecoveryHash('type=recovery&access_token=abc')).toBe(true);
  });

  it('is not fooled by other links or by an expired one', () => {
    expect(isRecoveryHash('')).toBe(false);
    expect(isRecoveryHash('#access_token=abc&type=magiclink')).toBe(false);
    expect(isRecoveryHash('#access_token=abc&type=signup')).toBe(false);
    // Supabase's error redirect for an expired link carries no session.
    expect(isRecoveryHash('#error=access_denied&error_code=otp_expired&type=recovery')).toBe(false);
  });
});

describe('isInviteHash', () => {
  it('recognises the link from an invitation email', () => {
    expect(isInviteHash('#access_token=abc&expires_in=3600&refresh_token=r&token_type=bearer&type=invite')).toBe(true);
  });

  it('is not a reset link, a magic link or an expired invitation', () => {
    expect(isInviteHash('#access_token=abc&type=recovery')).toBe(false);
    expect(isInviteHash('#access_token=abc&type=magiclink')).toBe(false);
    expect(isInviteHash('#error=access_denied&error_code=otp_expired&type=invite')).toBe(false);
    expect(isRecoveryHash('#access_token=abc&type=invite')).toBe(false);
  });
});

describe('a link from one of our own emails', () => {
  const TOKEN = 'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c';

  it('is read from the hash, with the kind of link', () => {
    expect(readEmailLink(`#token_hash=${TOKEN}&type=invite`)).toEqual({ tokenHash: TOKEN, type: 'invite' });
    expect(readEmailLink(`#token_hash=${TOKEN}&type=recovery`)).toEqual({ tokenHash: TOKEN, type: 'recovery' });
    expect(readEmailLink(`#token_hash=${TOKEN}&type=email_change`)).toEqual({ tokenHash: TOKEN, type: 'email_change' });
  });

  it('takes the older names for a sign-in link as one', () => {
    for (const type of ['email', 'magiclink', 'signup']) {
      expect(readEmailLink(`#token_hash=${TOKEN}&type=${type}`)?.type).toBe('email');
    }
  });

  it('is read from the query string too, in case a mail program moved it there', () => {
    expect(readEmailLink('', `?token_hash=${TOKEN}&type=invite`)).toEqual({ tokenHash: TOKEN, type: 'invite' });
  });

  it('is nothing without a token, with an unknown kind, or with something that is not a token', () => {
    expect(readEmailLink('')).toBeNull();
    expect(readEmailLink('#type=invite')).toBeNull();
    expect(readEmailLink(`#token_hash=${TOKEN}&type=admin`)).toBeNull();
    expect(readEmailLink('#token_hash=<script>alert(1)</script>&type=invite')).toBeNull();
    expect(readEmailLink('#token_hash=short&type=invite')).toBeNull();
    // Supabase's own links carry a session, not a token to redeem.
    expect(readEmailLink('#access_token=abc&type=invite')).toBeNull();
  });

  it('knows Supabase’s redirect for a link that no longer works', () => {
    expect(isExpiredLinkHash('#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired')).toBe(true);
    expect(isExpiredLinkHash('#access_token=abc&type=recovery')).toBe(false);
    expect(isExpiredLinkHash('')).toBe(false);
    expect(isExpiredLinkHash('#your-data')).toBe(false);
  });
});

describe('the address in a link from one of our emails', () => {
  const TOKEN = 'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c';

  it('is read when the template wrote it, encoded or not', () => {
    expect(readEmailLink(`#token_hash=${TOKEN}&type=invite&email=charlotte@example.de`))
      .toEqual({ tokenHash: TOKEN, type: 'invite', email: 'charlotte@example.de' });
    expect(readEmailLink(`#token_hash=${TOKEN}&type=recovery&email=charlotte%40example.de`)?.email).toBe('charlotte@example.de');
  });

  it('keeps a plus that was not encoded', () => {
    expect(readEmailLink(`#token_hash=${TOKEN}&type=invite&email=tom+test@example.de`)?.email).toBe('tom+test@example.de');
  });

  it('leaves out what is not an address, and older links have none', () => {
    expect(readEmailLink(`#token_hash=${TOKEN}&type=invite&email=nobody`)).toEqual({ tokenHash: TOKEN, type: 'invite' });
    expect(readEmailLink(`#token_hash=${TOKEN}&type=invite&email=`)).toEqual({ tokenHash: TOKEN, type: 'invite' });
    expect(readEmailLink(`#token_hash=${TOKEN}&type=invite`)).toEqual({ tokenHash: TOKEN, type: 'invite' });
  });
});
