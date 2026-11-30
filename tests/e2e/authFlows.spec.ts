import { test, expect, type Page } from '@playwright/test';
import { MOCK_USER, authStorageKey, installMockBackend } from './support/mockBackend';
import { openAccount } from './support/nav';

/**
 * Signing in, signing up and getting back into an account (AuthGate, useAuth).
 *
 * Every other spec starts with a session already in localStorage, so until
 * this file nothing tested the way in at all. Supabase Auth is answered here
 * the way GoTrue answers it (same paths, same bodies, errors as
 * `{ code, error_code, msg }`), so the real supabase-js client in the app does
 * the work: what is asserted is what a person sees, and what was sent.
 *
 * Errors must appear in the form they belong to, never only as a toast
 * (CLAUDE.md, AuthGate). The recovery link must open "Set New Password", not
 * the vault: useAuth deliberately does not clear recovery mode on the
 * SIGNED_IN that follows PASSWORD_RECOVERY.
 */

const EMAIL = 'cook@example.com';
const PASSWORD = 'correct horse battery';

interface AuthCall {
  method: string;
  path: string;
  query: URLSearchParams;
  body: Record<string, unknown> | null;
}

interface Behaviour {
  /** What a password sign-in answers. */
  signIn?: 'ok' | 'wrong-password' | 'unconfirmed' | 'offline';
  /** Whether sign-up needs the emailed link first (the project's setting). */
  signUpNeedsConfirmation?: boolean;
  /** What a password update answers. */
  updatePassword?: 'ok' | 'same-password';
  /** What redeeming a link from one of our emails answers. */
  verify?: 'ok' | 'expired' | 'offline-once';
}

const sessionFor = (accessToken: string) => ({
  access_token: accessToken,
  token_type: 'bearer',
  expires_in: 3600,
  expires_at: Math.floor(Date.now() / 1000) + 3600,
  refresh_token: `${accessToken}-refresh`,
  user: { ...MOCK_USER, email: EMAIL },
});

const gotrueError = (status: number, errorCode: string, msg: string) =>
  ({ status, contentType: 'application/json', body: JSON.stringify({ code: status, error_code: errorCode, msg }) });

/** Opens the app signed out, with Supabase Auth answering as `behaviour` says. */
async function signedOut(page: Page, behaviour: Behaviour = {}, startAt = '/') {
  await installMockBackend(page, { signedIn: false, email: EMAIL });
  const calls: AuthCall[] = [];
  let verifyAttempts = 0;
  // Registered after installMockBackend, so it answers first.
  await page.route('**/auth/v1/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace(/^.*\/auth\/v1/, '');
    const body = request.postData() ? JSON.parse(request.postData()!) as Record<string, unknown> : null;
    calls.push({ method: request.method(), path, query: url.searchParams, body });
    const json = (value: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(value) });

    if (path === '/token' && url.searchParams.get('grant_type') === 'password') {
      const outcome = behaviour.signIn ?? 'ok';
      if (outcome === 'wrong-password') return route.fulfill(gotrueError(400, 'invalid_credentials', 'Invalid login credentials'));
      if (outcome === 'unconfirmed') return route.fulfill(gotrueError(400, 'email_not_confirmed', 'Email not confirmed'));
      // The request never reaches the server, as on an iPhone that cannot get
      // through: the browser's fetch fails, and Safari says "Load failed".
      if (outcome === 'offline') return route.abort('internetdisconnected');
      return json(sessionFor('password-token'));
    }
    if (path === '/signup') {
      // With confirmation on, GoTrue answers with the user and no session.
      return behaviour.signUpNeedsConfirmation === false
        ? json(sessionFor('signup-token'))
        : json({ ...MOCK_USER, email: EMAIL, confirmation_sent_at: new Date().toISOString() });
    }
    if (path === '/verify' && request.method() === 'POST') {
      verifyAttempts += 1;
      if (behaviour.verify === 'offline-once' && verifyAttempts === 1) return route.abort('internetdisconnected');
      return behaviour.verify === 'expired'
        ? route.fulfill(gotrueError(403, 'otp_expired', 'Email link is invalid or has expired'))
        : json(sessionFor('link-token'));
    }
    if (path === '/user' && request.method() === 'PUT') {
      if (behaviour.updatePassword === 'same-password') {
        return route.fulfill(gotrueError(422, 'same_password', 'New password should be different from the old password.'));
      }
      return json({ ...MOCK_USER, email: EMAIL });
    }
    if (path === '/user') return json({ ...MOCK_USER, email: EMAIL });
    if (path === '/logout') return route.fulfill({ status: 204 });
    // otp (magic link), recover (password reset), resend: GoTrue answers {}.
    return json({});
  });
  // Row-level security, as far as the recipe list goes: a request without a
  // signed-in person's token gets no rows. The shared mock hands the recipes to
  // anyone, which hid that the list was loaded once, before sign-in, and not
  // again: the vault said it was empty until a filter happened to refetch.
  await page.route('**/rest/v1/recipes?*', (route) => {
    const token = route.request().headers()['authorization'] ?? '';
    return SESSION_TOKENS.some((t) => token === `Bearer ${t}`)
      ? route.fallback()
      : route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });
  await page.goto(startAt);
  return calls;
}

/** The access tokens this file's sign-ins hand out. */
const SESSION_TOKENS = ['password-token', 'signup-token', 'recovery-token', 'invite-token', 'link-token'];

const vault = (page: Page) => page.getByText('Classic Margherita Pizza');
const signInScreen = (page: Page) => page.getByText('Sign in to access your recipes');

test.describe('signing in with a password', () => {
  test('opens the vault, with the email and password sent as typed', async ({ page }) => {
    const calls = await signedOut(page);
    await expect(signInScreen(page)).toBeVisible();
    await page.getByLabel('Email address').fill(EMAIL);
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();

    await expect(vault(page)).toBeVisible();
    const signIn = calls.find((c) => c.path === '/token');
    expect(signIn?.query.get('grant_type')).toBe('password');
    expect(signIn?.body).toMatchObject({ email: EMAIL, password: PASSWORD });
    // The session is kept, so a reload stays signed in.
    expect(await page.evaluate((key) => window.localStorage.getItem(key), authStorageKey)).toContain('password-token');
  });

  test('the recipes are there after signing in, however long the sign-in screen was open', async ({ page }) => {
    // The list used to be asked for once, 300 ms after the app opened: before
    // sign-in, so the database answered with nothing, and signing in did not
    // ask again. A test that signs in faster than that never saw it; a person
    // always did, as an empty vault until a filter was tapped.
    const listRequests: string[] = [];
    page.on('request', (request) => {
      if (request.url().includes('/rest/v1/recipes?select=*')) listRequests.push(request.headers()['authorization'] ?? '');
    });
    await signedOut(page);
    await expect(signInScreen(page)).toBeVisible();
    await page.waitForTimeout(1000);
    // Nobody is signed in, so there is nothing to ask for yet.
    expect(listRequests).toEqual([]);

    await page.getByLabel('Email address').fill(EMAIL);
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();

    await expect(vault(page)).toBeVisible();
    await expect(page.getByText('No recipes yet')).toHaveCount(0);
    expect(listRequests).toEqual(['Bearer password-token']);
  });

  test('a wrong password is said in the form, with the way to reset it', async ({ page }) => {
    await signedOut(page, { signIn: 'wrong-password' });
    await page.getByLabel('Email address').fill(EMAIL);
    await page.getByLabel('Password', { exact: true }).fill('not it');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();

    const alert = page.getByRole('alert').filter({ hasText: 'Invalid login credentials' });
    await expect(alert).toBeVisible();
    await expect(vault(page)).toHaveCount(0);
    // Inline, not a toast that disappears while it is being read.
    await expect(page.locator('[data-sonner-toast]')).toHaveCount(0);

    await alert.getByRole('button', { name: /Reset password/ }).click();
    await expect(page.getByLabel('Email address')).toHaveValue(EMAIL);
    await expect(page.getByRole('button', { name: 'Send reset link' })).toBeVisible();
  });

  test('without a connection it says so, not the browser\'s "Load failed"', async ({ page }) => {
    await signedOut(page, { signIn: 'offline' });
    await page.getByLabel('Email address').fill(EMAIL);
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();

    await expect(page.getByRole('alert')).toContainText('No connection to the server');
    await expect(page.getByRole('alert')).not.toContainText(/failed|supabase/i);
  });

  test('typing again clears the error', async ({ page }) => {
    await signedOut(page, { signIn: 'wrong-password' });
    await page.getByLabel('Email address').fill(EMAIL);
    await page.getByLabel('Password', { exact: true }).fill('not it');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page.getByRole('alert')).toBeVisible();
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await expect(page.getByRole('alert')).toHaveCount(0);
  });

  test('an unconfirmed account is told to confirm, and can have the email sent again', async ({ page }) => {
    const calls = await signedOut(page, { signIn: 'unconfirmed' });
    await page.getByLabel('Email address').fill(EMAIL);
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();

    await expect(page.getByText('Check your inbox')).toBeVisible();
    await expect(page.getByText(`We sent a confirmation link to ${EMAIL}`)).toBeVisible();
    // Not shown as a failed sign-in.
    await expect(page.getByRole('alert')).toHaveCount(0);

    await page.getByRole('button', { name: 'Resend confirmation email' }).click();
    await expect.poll(() => calls.find((c) => c.path === '/resend')?.body).toMatchObject({ type: 'signup', email: EMAIL });
  });
});

test.describe('creating an account', () => {
  test('with confirmation on: asks to check the inbox, and links back to the app', async ({ page }) => {
    const calls = await signedOut(page, { signUpNeedsConfirmation: true });
    await page.getByRole('button', { name: "Don't have an account? Sign up" }).click();
    await page.getByLabel('Email address').fill(EMAIL);
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Create account' }).click();

    await expect(page.getByText(`We sent a confirmation link to ${EMAIL}`)).toBeVisible();
    await expect(vault(page)).toHaveCount(0);
    const signUp = calls.find((c) => c.path === '/signup');
    expect(signUp?.body).toMatchObject({ email: EMAIL, password: PASSWORD });
    // The link in the email has to come back to this app, not Supabase's default.
    expect(signUp?.query.get('redirect_to')).toBe(new URL(page.url()).origin);
    // Back on the sign-in form, ready for after the link.
    await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  });

  test('with confirmation off: goes straight into the vault', async ({ page }) => {
    await signedOut(page, { signUpNeedsConfirmation: false });
    await page.getByRole('button', { name: "Don't have an account? Sign up" }).click();
    await page.getByLabel('Email address').fill(EMAIL);
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(vault(page)).toBeVisible();
  });

  test('a password under 8 characters is not sent', async ({ page }) => {
    const calls = await signedOut(page);
    await page.getByRole('button', { name: "Don't have an account? Sign up" }).click();
    await page.getByLabel('Email address').fill(EMAIL);
    await page.getByLabel('Password', { exact: true }).fill('short');
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page.getByLabel('Password', { exact: true })).toHaveJSProperty('validity.tooShort', true);
    expect(calls.some((c) => c.path === '/signup')).toBe(false);
  });
});

test('a magic link is sent to the address given, pointing back to the app', async ({ page }) => {
  const calls = await signedOut(page);
  await page.getByRole('button', { name: 'Magic Link' }).click();
  await page.getByLabel('Email address').fill(EMAIL);
  await page.getByRole('button', { name: 'Send Magic Link' }).click();

  await expect(page.getByText(`We sent a magic link to ${EMAIL}`)).toBeVisible();
  const otp = calls.find((c) => c.path === '/otp');
  expect(otp?.body).toMatchObject({ email: EMAIL });
  expect(otp?.query.get('redirect_to')).toBe(new URL(page.url()).origin);

  await page.getByRole('button', { name: 'Use a different email' }).click();
  await expect(page.getByRole('button', { name: 'Send Magic Link' })).toBeVisible();
});

test.describe('a forgotten password', () => {
  test('sends a reset link to the address given', async ({ page }) => {
    const calls = await signedOut(page);
    await page.getByRole('button', { name: 'Forgot password?' }).click();
    await page.getByLabel('Email address').fill(EMAIL);
    await page.getByRole('button', { name: 'Send reset link' }).click();

    await expect(page.getByText(`We sent a password reset link to ${EMAIL}`)).toBeVisible();
    const recover = calls.find((c) => c.path === '/recover');
    expect(recover?.body).toMatchObject({ email: EMAIL });
    expect(recover?.query.get('redirect_to')).toBe(new URL(page.url()).origin);
  });

  test("the link from the email opens 'Set New Password', not the vault, and the new one is saved", async ({ page }) => {
    // What the email links to: the app, with the recovery session in the hash.
    const calls = await signedOut(page, {}, '/#access_token=recovery-token&expires_in=3600&refresh_token=recovery-refresh&token_type=bearer&type=recovery');

    await expect(page.getByRole('heading', { name: 'Set New Password' })).toBeVisible();
    await expect(vault(page)).toHaveCount(0);

    await page.getByLabel('New password').fill('a new long password');
    await page.getByRole('button', { name: 'Set new password' }).click();

    await expect(vault(page)).toBeVisible();
    const update = calls.find((c) => c.path === '/user' && c.method === 'PUT');
    expect(update?.body).toMatchObject({ password: 'a new long password' });
  });

  test('an invitation link asks for a password before the vault', async ({ page }) => {
    // Supabase → Authentication → Users → Invite user sends this link. The
    // account it signs in to has no password yet.
    const calls = await signedOut(page, {}, '/#access_token=invite-token&expires_in=3600&refresh_token=invite-refresh&token_type=bearer&type=invite');

    await expect(page.getByRole('heading', { name: 'Welcome to Speisekammer' })).toBeVisible();
    await expect(vault(page)).toHaveCount(0);

    await page.getByLabel('New password').fill('my first password');
    await page.getByRole('button', { name: 'Set password' }).click();

    await expect(vault(page)).toBeVisible();
    const update = calls.find((c) => c.path === '/user' && c.method === 'PUT');
    expect(update?.body).toMatchObject({ password: 'my first password' });
  });

  test('a refused new password is said in the form, and the form stays', async ({ page }) => {
    await signedOut(page, { updatePassword: 'same-password' }, '/#access_token=recovery-token&expires_in=3600&refresh_token=recovery-refresh&token_type=bearer&type=recovery');
    await page.getByLabel('New password').fill('the old password');
    await page.getByRole('button', { name: 'Set new password' }).click();

    await expect(page.getByRole('alert')).toContainText('New password should be different');
    await expect(page.getByRole('heading', { name: 'Set New Password' })).toBeVisible();
    await expect(vault(page)).toHaveCount(0);
  });
});

/**
 * The links in our own email templates carry a token for the app to redeem
 * (`/#token_hash=…&type=…`), not a finished session. Supabase's default link
 * was redeemed by whatever fetched it first: an invitation to a web.de address
 * was opened twice within two seconds, and the person found the sign-in page.
 */
test.describe('a link from one of our emails', () => {
  const TOKEN = 'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c';
  const verifyCalls = (calls: AuthCall[]) => calls.filter((c) => c.path === '/verify');

  test('an invitation: opening the page spends nothing, choosing a password redeems it', async ({ page }) => {
    const calls = await signedOut(page, {}, `/#token_hash=${TOKEN}&type=invite`);

    await expect(page.getByRole('heading', { name: 'Welcome to Speisekammer' })).toBeVisible();
    await expect(vault(page)).toHaveCount(0);
    // What a program that only opens the link gets: the page, and no redemption.
    await page.waitForTimeout(800);
    expect(verifyCalls(calls)).toHaveLength(0);
    // The token is single use: it does not stay in the address.
    expect(page.url()).not.toContain('token_hash');

    await page.getByLabel('New password').fill('my first password');
    await page.getByRole('button', { name: 'Set password' }).click();

    await expect(vault(page)).toBeVisible();
    expect(verifyCalls(calls)).toHaveLength(1);
    expect(verifyCalls(calls)[0].body).toMatchObject({ token_hash: TOKEN, type: 'invite' });
    const update = calls.find((c) => c.path === '/user' && c.method === 'PUT');
    expect(update?.body).toMatchObject({ password: 'my first password' });
    // Redeemed before the password was set, not after.
    expect(calls.findIndex((c) => c.path === '/verify')).toBeLessThan(calls.findIndex((c) => c.path === '/user' && c.method === 'PUT'));
  });

  test('a password that is too short is refused before the link is spent', async ({ page }) => {
    const calls = await signedOut(page, {}, `/#token_hash=${TOKEN}&type=invite`);
    const field = page.getByLabel('New password');
    await field.fill('short');
    // Past the browser's own length check, as an older browser would be.
    await field.evaluate((el) => el.removeAttribute('minlength'));
    await page.getByRole('button', { name: 'Set password' }).click();

    await expect(page.getByRole('alert')).toContainText('at least 8 characters');
    expect(verifyCalls(calls)).toHaveLength(0);
  });

  test('a password reset: the same, worded as a new password', async ({ page }) => {
    const calls = await signedOut(page, {}, `/#token_hash=${TOKEN}&type=recovery`);
    await expect(page.getByRole('heading', { name: 'Set New Password' })).toBeVisible();
    await page.waitForTimeout(500);
    expect(verifyCalls(calls)).toHaveLength(0);

    await page.getByLabel('New password').fill('a new long password');
    await page.getByRole('button', { name: 'Set new password' }).click();

    await expect(vault(page)).toBeVisible();
    expect(verifyCalls(calls)[0].body).toMatchObject({ token_hash: TOKEN, type: 'recovery' });
  });

  test('a sign-in link: one button, and only the button signs in', async ({ page }) => {
    const calls = await signedOut(page, {}, `/#token_hash=${TOKEN}&type=email`);
    await expect(page.getByRole('heading', { name: 'Sign in to Speisekammer' })).toBeVisible();
    await page.waitForTimeout(500);
    expect(verifyCalls(calls)).toHaveLength(0);

    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(vault(page)).toBeVisible();
    expect(verifyCalls(calls)[0].body).toMatchObject({ token_hash: TOKEN, type: 'email' });
  });

  test('a used or expired link says so on the sign-in screen', async ({ page }) => {
    await signedOut(page, { verify: 'expired' }, `/#token_hash=${TOKEN}&type=invite`);
    await page.getByLabel('New password').fill('my first password');
    await page.getByRole('button', { name: 'Set password' }).click();

    await expect(signInScreen(page)).toBeVisible();
    await expect(page.getByRole('alert')).toContainText('This link no longer works');
    await expect(vault(page)).toHaveCount(0);
  });

  test("Supabase's own redirect for a dead link says so too, instead of a bare sign-in screen", async ({ page }) => {
    await signedOut(page, {}, '/#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired');
    await expect(signInScreen(page)).toBeVisible();
    await expect(page.getByRole('alert')).toContainText('This link no longer works');
  });

  test('the form names the address the invitation was sent to', async ({ page }) => {
    await signedOut(page, {}, `/#token_hash=${TOKEN}&type=invite&email=charlotte%40example.de`);
    const address = page.getByLabel('Password for');
    await expect(address).toHaveValue('charlotte@example.de');
    await expect(address).not.toBeEditable();
    // Named as the username, so a password manager files the new password under it.
    await expect(address).toHaveAttribute('autocomplete', 'username');
    expect(page.url()).not.toContain('charlotte');
  });

  test('a link from an older email, without the address, shows no address', async ({ page }) => {
    await signedOut(page, {}, `/#token_hash=${TOKEN}&type=invite`);
    await expect(page.getByRole('heading', { name: 'Welcome to Speisekammer' })).toBeVisible();
    await expect(page.getByLabel('Password for')).toHaveCount(0);
  });

  test('without a connection the link is kept, and pressing again works', async ({ page }) => {
    // 2026-11-30: an iPhone could not reach Supabase, nothing arrived at the
    // server, and the app said the invitation had expired.
    const calls = await signedOut(page, { verify: 'offline-once' }, `/#token_hash=${TOKEN}&type=invite&email=charlotte%40example.de`);
    await page.getByLabel('New password').fill('my first password');
    await page.getByRole('button', { name: 'Set password' }).click();

    await expect(page.getByRole('alert')).toContainText('No connection to the server');
    await expect(page.getByRole('alert')).not.toContainText('no longer works');
    await expect(page.getByRole('heading', { name: 'Welcome to Speisekammer' })).toBeVisible();
    await expect(page.getByLabel('Password for')).toHaveValue('charlotte@example.de');

    await page.getByRole('button', { name: 'Set password' }).click();
    await expect(vault(page)).toBeVisible();
    expect(verifyCalls(calls)).toHaveLength(2);
    expect(verifyCalls(calls)[1].body).toMatchObject({ token_hash: TOKEN, type: 'invite' });
  });

  test('a link opened in a tab where the app already runs is noticed', async ({ page }) => {
    // Only the part after `#` differs from the app's address, so the page does
    // not load again and the check at load never sees it.
    const calls = await signedOut(page);
    await expect(signInScreen(page)).toBeVisible();
    await page.evaluate((token) => { window.location.hash = `token_hash=${token}&type=invite&email=charlotte%40example.de`; }, TOKEN);

    await expect(page.getByRole('heading', { name: 'Welcome to Speisekammer' })).toBeVisible();
    await expect(page.getByLabel('Password for')).toHaveValue('charlotte@example.de');
    expect(page.url()).not.toContain('token_hash');
    expect(verifyCalls(calls)).toHaveLength(0);

    await page.getByLabel('New password').fill('my first password');
    await page.getByRole('button', { name: 'Set password' }).click();
    await expect(vault(page)).toBeVisible();
    expect(verifyCalls(calls)[0].body).toMatchObject({ token_hash: TOKEN, type: 'invite' });
  });

  test('something that is not a token is not treated as a link', async ({ page }) => {
    await signedOut(page, {}, '/#token_hash=<script>&type=invite');
    await expect(signInScreen(page)).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Welcome to Speisekammer' })).toHaveCount(0);
  });
});

test('signing out ends the session and returns to the sign-in screen', async ({ page }) => {
  await installMockBackend(page);
  let loggedOut = false;
  await page.route('**/auth/v1/logout**', (route) => { loggedOut = true; return route.fulfill({ status: 204 }); });
  await page.goto('/');
  await expect(vault(page)).toBeVisible();

  await openAccount(page);
  await page.getByRole('button', { name: 'Sign out' }).click();

  await expect(signInScreen(page)).toBeVisible();
  expect(loggedOut).toBe(true);
  expect(await page.evaluate((key) => window.localStorage.getItem(key), authStorageKey)).toBeNull();
});
