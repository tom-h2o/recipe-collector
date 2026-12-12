import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { accountName, recordExchange, recordSent } from './contacts';

type Upsert = { rows: Record<string, unknown>[]; options: unknown };

/** Records every upsert; `fail` answers the first ones with an error. */
function fake({ names = {}, fail = [] as unknown[], lookupFails = false }: { names?: Record<string, unknown>; fail?: unknown[]; lookupFails?: boolean } = {}) {
  const upserts: Upsert[] = [];
  const errors = [...fail];
  const supabase = {
    from: (table: string) => {
      expect(table).toBe('contacts');
      return {
        upsert: async (rows: Record<string, unknown>[], options: unknown) => {
          upserts.push({ rows, options });
          return { error: errors.shift() ?? null };
        },
      };
    },
    auth: {
      admin: {
        getUserById: vi.fn(async (id: string) => {
          if (lookupFails) return { data: null, error: { message: 'down' } };
          return { data: { user: { id, user_metadata: names[id] ?? {} } }, error: null };
        }),
      },
    },
  };
  return { supabase: supabase as unknown as SupabaseClient, upserts };
}

describe('the people one has shared with (0090)', () => {
  it('reads a person\'s own name from their account, tidied, or null when they have none', async () => {
    const { supabase } = fake({ names: { a: { full_name: '  Anna   Müller ' }, b: { name: 'Ben' }, c: {} } });
    expect(await accountName(supabase, 'a')).toBe('Anna Müller');
    expect(await accountName(supabase, 'b')).toBe('Ben');
    expect(await accountName(supabase, 'c')).toBeNull();
  });

  it('cuts a long name to 60 characters', async () => {
    const { supabase } = fake({ names: { a: { full_name: 'x'.repeat(80) } } });
    expect(await accountName(supabase, 'a')).toHaveLength(60);
  });

  it('says it does not know, rather than "no name", when the account cannot be read', async () => {
    const { supabase } = fake({ lookupFails: true });
    expect(await accountName(supabase, 'a')).toBeUndefined();
  });

  it('keeps an address sent to as the most recent, shown again if it was hidden, but not confirmed', async () => {
    const { supabase, upserts } = fake();
    await recordSent(supabase, 'me', 'Friend@Example.com');
    expect(upserts).toHaveLength(1);
    const [row] = upserts[0].rows;
    expect(row).toMatchObject({ user_id: 'me', contact_email: 'friend@example.com', hidden: false });
    expect(typeof row.last_shared_at).toBe('string');
    // Not set to false either: an exchange that worked before stays confirmed.
    expect(row).not.toHaveProperty('confirmed');
    expect(upserts[0].options).toEqual({ onConflict: 'user_id,contact_email' });
  });

  it('confirms an accepted share both ways round, each side named after the other\'s account', async () => {
    const { supabase, upserts } = fake({ names: { sender: { full_name: 'Sina Sender' }, me: { full_name: 'Mo' } } });
    await recordExchange(supabase, { senderId: 'sender', senderEmail: 'sina@example.com', recipientId: 'me', recipientEmail: 'mo@example.com' });
    const rows = upserts.flatMap((u) => u.rows);
    expect(rows).toEqual([
      expect.objectContaining({ user_id: 'me', contact_email: 'sina@example.com', name: 'Sina Sender', confirmed: true, hidden: false }),
      expect.objectContaining({ user_id: 'sender', contact_email: 'mo@example.com', name: 'Mo', confirmed: true, hidden: false }),
    ]);
  });

  it('leaves a name it could not read alone instead of wiping it', async () => {
    const { supabase, upserts } = fake({ lookupFails: true });
    await recordExchange(supabase, { senderId: 'sender', senderEmail: 'sina@example.com', recipientId: 'me', recipientEmail: 'mo@example.com' });
    for (const { rows } of upserts) expect(rows[0]).not.toHaveProperty('name');
  });

  it('before the migration job, keeps the address the old way', async () => {
    const missing = { code: 'PGRST204', message: "Could not find the 'last_shared_at' column of 'contacts' in the schema cache" };
    const { supabase, upserts } = fake({ fail: [missing] });
    await recordSent(supabase, 'me', 'friend@example.com');
    expect(upserts.map((u) => u.rows)).toEqual([
      [expect.objectContaining({ last_shared_at: expect.any(String) })],
      [{ user_id: 'me', contact_email: 'friend@example.com' }],
    ]);
  });

  it('never throws: a lost suggestion must not fail the share', async () => {
    const supabase = { from: () => { throw new Error('boom'); }, auth: { admin: { getUserById: async () => { throw new Error('boom'); } } } } as unknown as SupabaseClient;
    await expect(recordSent(supabase, 'me', 'friend@example.com')).resolves.toBeUndefined();
    await expect(recordExchange(supabase, { senderId: 's', senderEmail: 's@x.de', recipientId: 'r', recipientEmail: 'r@x.de' })).resolves.toBeUndefined();
  });
});
