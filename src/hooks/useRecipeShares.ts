import { useState, useCallback } from 'react';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabase';
import { apiFetch } from '@/lib/api';
import type { RecipeShare, Contact, Recipe, Collection } from '@/types';
import { getLanguage, t, translateMessage } from '@/i18n';

/** What accepting a share made: the copied recipe, or a new collection. */
export type AcceptedShare =
  | { kind: 'recipe'; recipeId: string | null }
  | { kind: 'collection'; collectionId: string; collectionName: string; copied: number; alreadyHad: number; skipped: number };

export function useRecipeShares(userId?: string | null, userEmail?: string | null) {
  const [inboxShares, setInboxShares] = useState<RecipeShare[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);

  const fetchInbox = useCallback(async () => {
    if (!userEmail) { setInboxShares([]); return; }
    const { data } = await supabase
      .from('recipe_shares')
      .select('*')
      .eq('recipient_email', userEmail.toLowerCase())
      .eq('status', 'pending')
      .order('created_at', { ascending: false });
    if (data) setInboxShares(data as RecipeShare[]);
  }, [userEmail]);

  const fetchContacts = useCallback(async () => {
    if (!userId) { setContacts([]); return; }
    // Ordered for the send form by peopleToOffer (most recent first).
    const { data } = await supabase
      .from('contacts')
      .select('*')
      .eq('user_id', userId);
    if (data) setContacts(data as Contact[]);
  }, [userId]);

  /**
   * The owner's own changes to a person in the send form (migration 0090): a
   * name of their own, or out of the suggestions and back. Shown at once, and
   * put back if the row was not written: an update RLS refuses matches no row
   * and reports no error, so the row is asked for back.
   */
  const updateContact = useCallback(async (id: string, patch: Partial<Pick<Contact, 'nickname' | 'hidden'>>): Promise<boolean> => {
    const before = contacts.find((c) => c.id === id);
    setContacts((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
    const { data, error } = await supabase.from('contacts').update(patch).eq('id', id).select('id');
    if (error || !data || data.length === 0) {
      if (before) setContacts((prev) => prev.map((c) => (c.id === id ? before : c)));
      toast.error(t('Something went wrong. Please try again.'));
      return false;
    }
    return true;
  }, [contacts]);

  const renameContact = useCallback((id: string, nickname: string | null) => updateContact(id, { nickname }), [updateContact]);
  const hideContact = useCallback((id: string, hidden: boolean) => updateContact(id, { hidden }), [updateContact]);

  const sendShare = useCallback(async (recipe: Recipe, recipientEmail: string): Promise<boolean> => {
    if (!userId) return false;
    try {
      const res = await apiFetch('/api/share', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'send',
          recipeId: recipe.id,
          recipientEmail,
        }),
      });
      const data = await res.json();
      if (!res.ok) { toast.error(data.error ? translateMessage(data.error) : t('Failed to send recipe.')); return false; }
      toast.success(t('Recipe sent to {email}!', { email: recipientEmail }));
      // Refresh contacts in background
      fetchContacts();
      return true;
    } catch {
      toast.error(t('Failed to send recipe. Check your connection.'));
      return false;
    }
  }, [userId, fetchContacts]);

  /** A whole collection, as one share (api/share.ts, send-collection). */
  const sendCollection = useCallback(async (collection: Collection, recipientEmail: string): Promise<boolean> => {
    if (!userId) return false;
    try {
      const res = await apiFetch('/api/share', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'send-collection', collectionId: collection.id, recipientEmail }),
      });
      const data = await res.json();
      if (!res.ok) { toast.error(data.error ? translateMessage(data.error) : t('Failed to send the collection.')); return false; }
      toast.success(t('"{name}" sent to {email}!', { name: collection.name, email: recipientEmail }));
      fetchContacts();
      return true;
    } catch {
      toast.error(t('Failed to send the collection. Check your connection.'));
      return false;
    }
  }, [userId, fetchContacts]);

  /**
   * Accepting a recipe toasts here; accepting a collection does not, because
   * the toast offers to open it, which only the app can do.
   */
  const acceptShare = useCallback(async (share: RecipeShare): Promise<AcceptedShare | null> => {
    if (!userId) return null;
    const isCollection = Boolean(share.collection_id);
    try {
      const res = await apiFetch('/api/share', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'accept',
          shareId: share.id,
          // A collection that meets one of the same name is called "… (von Anna)".
          language: getLanguage(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const fallback = isCollection ? t('Failed to accept the collection.') : t('Failed to accept recipe.');
        toast.error(data.error ? translateMessage(data.error) : fallback);
        return null;
      }
      setInboxShares((prev) => prev.filter((s) => s.id !== share.id));
      // The sender is offered by name in the send form from now on (0090).
      fetchContacts();
      if (isCollection && typeof data.collectionId === 'string') {
        return {
          kind: 'collection',
          collectionId: data.collectionId,
          collectionName: typeof data.collectionName === 'string' ? data.collectionName : share.recipe_title,
          copied: Number(data.copied) || 0,
          alreadyHad: Number(data.alreadyHad) || 0,
          skipped: Number(data.skipped) || 0,
        };
      }
      toast.success(t('"{title}" added to your recipes!', { title: share.recipe_title }));
      return { kind: 'recipe', recipeId: data.newRecipeId ?? null };
    } catch {
      toast.error(isCollection ? t('Failed to accept the collection. Check your connection.') : t('Failed to accept recipe. Check your connection.'));
      return null;
    }
  }, [userId, fetchContacts]);

  const rejectShare = useCallback(async (share: RecipeShare): Promise<void> => {
    try {
      const res = await apiFetch('/api/share', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'reject',
          shareId: share.id,
        }),
      });
      if (!res.ok) { toast.error(t('Failed to reject recipe.')); return; }
      setInboxShares((prev) => prev.filter((s) => s.id !== share.id));
    } catch {
      toast.error(t('Failed to reject recipe.'));
    }
  }, []);

  const inboxCount = inboxShares.length;

  return { inboxShares, inboxCount, contacts, fetchInbox, fetchContacts, renameContact, hideContact, sendShare, sendCollection, acceptShare, rejectShare };
}
