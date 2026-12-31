import type { VercelRequest, VercelResponse } from '@vercel/node';
import { ZodError } from 'zod';
import { setCorsHeaders } from './_lib/cors.js';
import { getAuthenticatedUser, getServerSupabase } from './_lib/supabase.js';
import { captureException } from './_lib/sentry.js';
import { shareSchema } from './_lib/schemas.js';
import { isOwnPhotoUrl } from '../shared/photoUrl.js';
import { acceptCollectionShare, MAX_COLLECTION_SHARE, prepareCollectionShare } from './_lib/collectionShare.js';
import { copyOfRecipe } from '../shared/copyOfRecipe.js';
import { copyGallery, copyPictures } from './_lib/pictureCopies.js';
import { recordExchange, recordSent } from './_lib/contacts.js';

/** Recipes and collections one account may send in a UTC day. */
export const DAILY_SHARE_LIMIT = 30;

function startOfUtcDay(): string {
  const start = new Date();
  start.setUTCHours(0, 0, 0, 0);
  return start.toISOString();
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  setCorsHeaders(res);
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const body = shareSchema.parse(req.body);
    const supabase = getServerSupabase();
    const user = await getAuthenticatedUser(req.headers.authorization as string | undefined);
    if (!user) return res.status(401).json({ error: 'Unauthorized' });
    if (!user.email) return res.status(403).json({ error: 'Your account needs an email address to share recipes.' });

    // Every share lands in somebody's inbox, so a day's sending is bounded:
    // otherwise one account could fill any address's inbox without end. A
    // collection counts as one.
    const sentTooMuchToday = async (): Promise<boolean> => {
      const { count: sentToday, error: countErr } = await supabase.from('recipe_shares').select('id', { count: 'exact', head: true }).eq('sender_id', user.id).gte('created_at', startOfUtcDay());
      if (countErr) throw countErr;
      return (sentToday ?? 0) >= DAILY_SHARE_LIMIT;
    };
    const tooMuch = () => res.status(429).json({ error: `You can send up to ${DAILY_SHARE_LIMIT} recipes or collections a day. Try again tomorrow.` });

    if (body.action === 'send') {
      const { recipeId, recipientEmail } = body;
      const senderEmail = user.email.toLowerCase();
      const normalizedRecipient = recipientEmail.toLowerCase();
      if (senderEmail === normalizedRecipient) {
        return res.status(400).json({ error: 'You cannot send a recipe to yourself.' });
      }
      const { data: recipe, error: recipeErr } = await supabase.from('recipes').select('id, title, description, image_url, user_id').eq('id', recipeId).single();
      if (recipeErr || !recipe) return res.status(404).json({ error: 'Recipe not found.' });
      if (recipe.user_id !== user.id) return res.status(403).json({ error: 'You do not own this recipe.' });
      if (await sentTooMuchToday()) return tooMuch();
      const { data: existing } = await supabase.from('recipe_shares').select('id').eq('recipe_id', recipeId).eq('recipient_email', normalizedRecipient).eq('status', 'pending').maybeSingle();
      if (existing) return res.status(409).json({ error: 'You already sent this recipe to that address — it is still pending.' });
      // The preview picture loads in the recipient's inbox before they have
      // chosen anything, so only one of our own photos travels with it: any
      // other address could be a tracking pixel that reports when, and from
      // where, the inbox was opened.
      const previewImage = isOwnPhotoUrl(recipe.image_url, process.env.VITE_SUPABASE_URL) ? recipe.image_url : null;
      const { error: insertErr } = await supabase.from('recipe_shares').insert({ recipe_id: recipeId, recipe_title: recipe.title, recipe_description: recipe.description ?? null, recipe_image_url: previewImage, sender_id: user.id, sender_email: senderEmail, recipient_email: normalizedRecipient });
      if (insertErr) throw insertErr;
      await recordSent(supabase, user.id, normalizedRecipient);
      return res.status(200).json({ ok: true });
    }

    if (body.action === 'send-collection') {
      const { collectionId, recipientEmail } = body;
      const senderEmail = user.email.toLowerCase();
      const normalizedRecipient = recipientEmail.toLowerCase();
      if (senderEmail === normalizedRecipient) {
        return res.status(400).json({ error: 'You cannot send a collection to yourself.' });
      }
      const prepared = await prepareCollectionShare(supabase, user.id, collectionId, process.env.VITE_SUPABASE_URL);
      if (prepared.kind === 'not-found') return res.status(404).json({ error: 'Collection not found.' });
      if (prepared.kind === 'not-owner') return res.status(403).json({ error: 'You do not own this collection.' });
      if (prepared.kind === 'empty') return res.status(400).json({ error: 'This collection has none of your own recipes to send.' });
      if (prepared.kind === 'too-large') {
        return res.status(400).json({ error: `A collection can be sent with up to ${MAX_COLLECTION_SHARE} recipes. This one has ${prepared.count}.` });
      }
      if (await sentTooMuchToday()) return tooMuch();
      const { data: existing } = await supabase.from('recipe_shares').select('id').eq('collection_id', collectionId).eq('recipient_email', normalizedRecipient).eq('status', 'pending').maybeSingle();
      if (existing) return res.status(409).json({ error: 'You already sent this collection to that address — it is still pending.' });
      const { error: insertErr } = await supabase.from('recipe_shares').insert({
        collection_id: collectionId,
        recipe_title: prepared.name,
        recipe_count: prepared.count,
        recipe_image_url: prepared.pictures[0] ?? null,
        preview_images: prepared.pictures,
        sender_id: user.id,
        sender_email: senderEmail,
        recipient_email: normalizedRecipient,
      });
      if (insertErr) throw insertErr;
      await recordSent(supabase, user.id, normalizedRecipient);
      return res.status(200).json({ ok: true, count: prepared.count });
    }

    if (body.action === 'accept') {
      const { shareId } = body;
      // Shares are addressed by email: only someone who proved they own the
      // address may take what was sent to it.
      if (!user.emailConfirmed) return res.status(403).json({ error: 'Confirm your email address before accepting recipes sent to it.' });
      const recipientEmail = user.email.toLowerCase();
      // Claimed before anything is copied, in one statement: two accepts of
      // the same share (a double tap, two tabs) cannot both get past this, so
      // the recipe is copied once.
      const { data: share, error: shareErr } = await supabase.from('recipe_shares').update({ status: 'accepted' }).eq('id', shareId).eq('recipient_email', recipientEmail).eq('status', 'pending').select('*').maybeSingle();
      if (shareErr) throw shareErr;
      if (!share) return res.status(404).json({ error: 'Share not found or already processed.' });
      // Nothing is kept unless everything worked: give the share back, so it
      // can be accepted again.
      const giveBack = () => supabase.from('recipe_shares').update({ status: 'pending' }).eq('id', shareId);
      // Once accepted, the two know each other by name in the send form.
      const exchangeOf = (s: { sender_id: string; sender_email: string }) => ({
        senderId: s.sender_id, senderEmail: s.sender_email, recipientId: user.id, recipientEmail,
      });

      if (share.collection_id) {
        let accepted;
        try {
          accepted = await acceptCollectionShare(supabase, share, user.id, body.language);
        } catch (err) {
          await giveBack();
          throw err;
        }
        if (accepted.kind === 'gone') return res.status(404).json({ error: 'The collection no longer exists.' });
        await recordExchange(supabase, exchangeOf(share));
        const { kind: _kind, ...result } = accepted;
        void _kind;
        return res.status(200).json({ ok: true, ...result });
      }
      // The service key reads any recipe, so the share row alone must not
      // decide which one: only a recipe the sender still owns is copied. The
      // recipient could once rewrite recipe_id in their own row and copy any
      // recipe in the database this way (migration 0074 took that right away;
      // this check stands on its own).
      const { data: original, error: origErr } = await supabase.from('recipes').select('*').eq('id', share.recipe_id).eq('user_id', share.sender_id).maybeSingle();
      if (origErr) {
        await giveBack();
        throw origErr;
      }
      if (!original) return res.status(404).json({ error: 'The original recipe no longer exists.' });
      const { data: newRecipe, error: copyErr } = await supabase.from('recipes').insert(copyOfRecipe(original, user.id)).select('id').single();
      if (copyErr || !newRecipe) {
        await giveBack();
        throw copyErr ?? new Error('Failed to copy recipe.');
      }
      // The scenes and pictures travel too; it never throws and never undoes the share.
      await copyPictures(supabase, { fromRecipeId: original.id, toRecipeId: newRecipe.id, ownerOfCopy: user.id, originalOwner: share.sender_id });
      await copyGallery(supabase, { fromRecipeId: original.id, toRecipeId: newRecipe.id, ownerOfCopy: user.id });
      const { data: translations } = await supabase.from('recipe_translations').select('*').eq('recipe_id', original.id);
      if (translations && translations.length > 0) {
        await supabase.from('recipe_translations').insert(translations.map((t) => ({ recipe_id: newRecipe.id, language_code: t.language_code, title: t.title, description: t.description, instructions: t.instructions, ingredients: t.ingredients })));
      }
      await recordExchange(supabase, exchangeOf(share));
      return res.status(200).json({ ok: true, newRecipeId: newRecipe.id });
    }

    if (body.action === 'reject') {
      const { shareId } = body;
      const { error: rejectErr } = await supabase.from('recipe_shares').update({ status: 'rejected' }).eq('id', shareId).eq('recipient_email', user.email.toLowerCase()).eq('status', 'pending');
      if (rejectErr) throw rejectErr;
      return res.status(200).json({ ok: true });
    }

  } catch (err: unknown) {
    if (err instanceof ZodError) return res.status(400).json({ error: err.issues[0]?.message ?? 'Invalid request' });
    captureException(err);
    console.error('Share error:', err);
    // Never the raw message: a database error names tables and constraints.
    return res.status(500).json({ error: 'Failed to process share request.' });
  }
}
