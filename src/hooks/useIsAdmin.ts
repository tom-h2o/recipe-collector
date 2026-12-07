import { useEffect, useRef, useState } from 'react';
import { apiFetch } from '@/lib/api';

/**
 * Whether the signed-in person is the admin, as the server decides it
 * (GET /api/account?tab=whoami, api/_lib/supabase.ts isAdminIdentity).
 *
 * It used to compare the address against VITE_ADMIN_EMAIL, which put the
 * admin's address into the code every visitor downloads. Showing or hiding
 * the admin controls is only a courtesy either way: every admin route checks
 * for itself. Until the answer arrives, and on any failure, the answer is no.
 *
 * The same call records that the app was opened today (app_opens), which the
 * admin's "Last seen" and usage report read. An app on the Home Screen is
 * mostly resumed, not reloaded, so it asks again when it comes back into view
 * on a new day (UTC, the day the server records); otherwise someone who kept
 * it open in the background counted as not seen since the last reload.
 */
export function useIsAdmin(userId: string | null | undefined): boolean {
  const [answer, setAnswer] = useState<{ userId: string; isAdmin: boolean } | null>(null);

  const askedOn = useRef<string | null>(null);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    const ask = () => {
      askedOn.current = utcDay();
      // A failed second ask keeps the first answer; a failed first one is no.
      const failed = () => setAnswer((prev) => (prev?.userId === userId ? prev : { userId, isAdmin: false }));
      apiFetch('/api/account?tab=whoami')
        .then(async (res) => (res.ok ? ((await res.json()) as { isAdmin?: unknown }) : null))
        .then((body) => {
          if (cancelled) return;
          if (body) setAnswer({ userId, isAdmin: body.isAdmin === true });
          else failed();
        })
        .catch(() => { if (!cancelled) failed(); });
    };
    ask();
    const onVisible = () => {
      if (document.visibilityState === 'visible' && askedOn.current !== utcDay()) ask();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [userId]);

  // An answer about somebody else (the previous account) counts for nothing.
  return !!userId && answer?.userId === userId && answer.isAdmin;
}

function utcDay(): string {
  return new Date().toISOString().slice(0, 10);
}
