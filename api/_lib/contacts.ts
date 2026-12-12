import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * The people one has sent recipes to, for the send form (migration 0090).
 *
 * A row is written when something is sent (the address, most recent first)
 * and **confirmed** when a share between the two is accepted, in either
 * direction: only then does the form offer the person, by name. So a mistyped
 * address, or one nobody answered, never turns into a suggestion.
 *
 * Only the server writes these columns (the browser may change its own
 * `nickname` and `hidden` only), and a failure here never fails the share it
 * belongs to: the row is a convenience.
 */

/** Longest name kept from an account; the app's own limit is the same. */
export const MAX_CONTACT_NAME = 60;

/**
 * A person's own name for themselves, from their account (`full_name`, set in
 * the account sheet or by a Google sign-in), or null when they have none.
 * `undefined` when it could not be read, so the caller leaves a name it has
 * alone rather than wiping it.
 */
export async function accountName(supabase: SupabaseClient, userId: string): Promise<string | null | undefined> {
  try {
    const { data, error } = await supabase.auth.admin.getUserById(userId);
    if (error || !data?.user) return undefined;
    const meta = data.user.user_metadata ?? {};
    const raw = typeof meta.full_name === 'string' ? meta.full_name : typeof meta.name === 'string' ? meta.name : '';
    const name = raw.trim().replace(/\s+/g, ' ').slice(0, MAX_CONTACT_NAME).trim();
    return name || null;
  } catch {
    return undefined;
  }
}

type ContactRow = {
  user_id: string;
  contact_email: string;
  last_shared_at: string;
  hidden: boolean;
  confirmed?: boolean;
  name?: string | null;
};

const MISSING_COLUMN = /last_shared_at|hidden|confirmed|\bname\b/;

/**
 * Upserts rows, and in the minutes after a deploy before the migration job has
 * run (the new columns do not exist yet) falls back to the address alone, as
 * before 0090.
 */
async function upsertContacts(supabase: SupabaseClient, rows: ContactRow[]): Promise<void> {
  try {
    const { error } = await supabase.from('contacts').upsert(rows, { onConflict: 'user_id,contact_email' });
    if (!error) return;
    const code = (error as { code?: string }).code;
    if ((code === 'PGRST204' || code === '42703') && MISSING_COLUMN.test(String(error.message))) {
      await supabase.from('contacts').upsert(
        rows.map(({ user_id, contact_email }) => ({ user_id, contact_email })),
        { onConflict: 'user_id,contact_email' },
      );
    }
  } catch {
    // A suggestion lost, nothing more.
  }
}

/**
 * Something was sent to an address: it is kept (most recent first) and shown
 * again if it had been taken out of the suggestions, but not confirmed.
 */
export async function recordSent(supabase: SupabaseClient, userId: string, email: string): Promise<void> {
  await upsertContacts(supabase, [{
    user_id: userId,
    contact_email: email.toLowerCase(),
    last_shared_at: new Date().toISOString(),
    hidden: false,
  }]);
}

/**
 * A share was accepted: from now on each of the two is offered to the other,
 * by the name from their account.
 */
export async function recordExchange(
  supabase: SupabaseClient,
  exchange: { senderId: string; senderEmail: string; recipientId: string; recipientEmail: string },
): Promise<void> {
  const [senderName, recipientName] = await Promise.all([
    accountName(supabase, exchange.senderId),
    accountName(supabase, exchange.recipientId),
  ]);
  const now = new Date().toISOString();
  const row = (userId: string, email: string, name: string | null | undefined): ContactRow => ({
    user_id: userId,
    contact_email: email.toLowerCase(),
    last_shared_at: now,
    hidden: false,
    confirmed: true,
    ...(name !== undefined ? { name } : {}),
  });
  // Two upserts, not one: rows of a batch must carry the same keys, and a
  // name that could not be read is left out of its row only.
  await upsertContacts(supabase, [row(exchange.recipientId, exchange.senderEmail, senderName)]);
  await upsertContacts(supabase, [row(exchange.senderId, exchange.recipientEmail, recipientName)]);
}
