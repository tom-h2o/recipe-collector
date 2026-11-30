import { createClient } from '@supabase/supabase-js'
import { isExpiredLinkHash, isInviteHash, isRecoveryHash, readEmailLink, type EmailLink } from './recoveryLink'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!supabaseUrl || !supabaseAnonKey) {
  console.warn('Missing Supabase environment variables. Please check your .env.local file.')
}

/**
 * Whether this page was opened from a password-reset email. Read before
 * createClient, which consumes the hash. See recoveryLink.ts.
 */
export const openedFromRecoveryLink = typeof window !== 'undefined' && isRecoveryHash(window.location.hash)

/** Whether this page was opened from an invitation email. Same timing. */
export const openedFromInviteLink = typeof window !== 'undefined' && isInviteHash(window.location.hash)

/**
 * A link from one of our emails in the current address, taken out of it at
 * once: it is single use, and nothing later (a reload, a copied address, an
 * error report) should carry it. If the page is reloaded before it was used,
 * the link in the email still works. See recoveryLink.ts.
 *
 * Called at load and again by useAuth whenever the address changes without a
 * load: Safari can open the link in a tab where the app is already running,
 * and since the link differs from the app's address only after the `#`, the
 * page is not loaded again.
 */
export function takeEmailLinkFromAddress(): EmailLink | null {
  if (typeof window === 'undefined') return null
  const link = readEmailLink(window.location.hash, window.location.search)
  if (link) {
    try { window.history.replaceState(null, '', window.location.pathname) } catch { /* the address stays */ }
  }
  return link
}

/** The link this page was opened with, waiting to be redeemed by the person. */
export const emailLink: EmailLink | null = takeEmailLinkFromAddress()

/** Supabase redirected here because a link was already used or has expired. */
export const openedFromExpiredLink = typeof window !== 'undefined' && isExpiredLinkHash(window.location.hash)

export const supabase = createClient(
  supabaseUrl || 'https://placeholder.supabase.co',
  supabaseAnonKey || 'placeholder'
)
