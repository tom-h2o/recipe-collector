import { describe, expect, it } from 'vitest';
import { AuthApiError, AuthRetryableFetchError } from '@supabase/supabase-js';
import { CONNECTION_MESSAGE, describeAuthError, isConnectionError } from './authErrors';

describe('a sign-in step that did not reach the server', () => {
  it('is told apart from a refusal', () => {
    expect(isConnectionError(new AuthRetryableFetchError('Load failed (abc.supabase.co)', 0))).toBe(true);
    expect(isConnectionError(new AuthRetryableFetchError('Bad Gateway', 502))).toBe(true);
    expect(isConnectionError(new TypeError('Failed to fetch'))).toBe(true);
    expect(isConnectionError(new TypeError('NetworkError when attempting to fetch resource.'))).toBe(true);
    expect(isConnectionError(new AuthApiError('Invalid login credentials', 400, 'invalid_credentials'))).toBe(false);
    expect(isConnectionError(new AuthApiError('Email link is invalid or has expired', 403, 'otp_expired'))).toBe(false);
    expect(isConnectionError(null)).toBe(false);
  });

  it('is said in our words; a refusal keeps the server\'s', () => {
    expect(describeAuthError(new AuthRetryableFetchError('Load failed (abc.supabase.co)', 0))).toBe(CONNECTION_MESSAGE);
    expect(describeAuthError(new AuthApiError('Invalid login credentials', 400, 'invalid_credentials'))).toBe('Invalid login credentials');
    expect(describeAuthError('nonsense')).toBe('Something went wrong. Please try again.');
  });
});
