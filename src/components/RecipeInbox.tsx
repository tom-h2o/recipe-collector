import { useState, type ReactNode } from 'react';
import { Check, X, Inbox, ChefHat, Link2, FolderOpen } from 'lucide-react';
import type { RecipeShare, LinkedPerson } from '@/types';
import { isOwnPhotoUrl } from '../../shared/photoUrl';
import { CollectionCover } from '@/components/CollectionCover';
import { tn, useT, dateLocale } from '@/i18n';
import { rich } from '@/i18n/rich';

interface Props {
  shares: RecipeShare[];
  /**
   * Pending requests to link accounts. They live here rather than only in
   * Settings because an invitation nobody sees is an invitation nobody accepts.
   */
  linkInvites?: LinkedPerson[];
  /** May take a while for a collection (every recipe is copied): the button says so meanwhile. */
  onAccept: (share: RecipeShare) => void | Promise<void>;
  onReject: (share: RecipeShare) => void;
  onAcceptLink?: (linkId: string) => void;
  onDeclineLink?: (linkId: string) => void;
}

const PRIMARY = 'flex-1 min-w-0 inline-flex items-center justify-center gap-1.5 min-h-11 px-4 py-2 rounded-full bg-sk-primary hover:bg-sk-primary-container dark:bg-primary dark:hover:bg-primary/90 text-white dark:text-primary-foreground text-sm font-semibold transition-colors disabled:opacity-70';
const SECONDARY = 'shrink-0 inline-flex items-center justify-center gap-1.5 min-h-11 px-4 py-2 rounded-full bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-600 dark:text-zinc-300 text-sm font-semibold transition-colors';

/**
 * One thing in the inbox: its picture and what it is side by side, and the
 * two answers under them across the card's width. The answers used to sit
 * beside the picture too, where in German "Ablehnen" ran off a phone's edge.
 */
function InboxCard({ picture, children, actions }: { picture: ReactNode; children: ReactNode; actions: ReactNode }) {
  return (
    <div className="bg-white dark:bg-zinc-900/50 rounded-2xl border border-zinc-100 dark:border-zinc-800 shadow-sm p-3 sm:p-4 space-y-3">
      <div className="flex items-start gap-3 sm:gap-4">
        <div className="w-20 h-20 sm:w-24 sm:h-24 shrink-0 rounded-xl overflow-hidden">{picture}</div>
        <div className="flex-1 min-w-0">{children}</div>
      </div>
      <div className="flex gap-2">{actions}</div>
    </div>
  );
}

function Placeholder({ icon: Icon }: { icon: typeof ChefHat }) {
  return (
    <div className="w-full h-full bg-sk-primary-fixed/30 dark:bg-primary/10 flex items-center justify-center">
      <Icon className="w-9 h-9 text-sk-primary/40 dark:text-primary/30" aria-hidden="true" />
    </div>
  );
}

export function RecipeInbox({ shares, linkInvites = [], onAccept, onReject, onAcceptLink, onDeclineLink }: Props) {
  const t = useT();
  const total = shares.length + linkInvites.length;
  // The share being accepted, so a second tap does not send it twice.
  const [accepting, setAccepting] = useState<string | null>(null);
  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;

  async function accept(share: RecipeShare) {
    if (accepting) return;
    setAccepting(share.id);
    try {
      await onAccept(share);
    } finally {
      setAccepting(null);
    }
  }

  if (total === 0) {
    return (
      <div className="max-w-2xl mx-auto text-center py-24 animate-in fade-in duration-500">
        <Inbox className="w-16 h-16 mx-auto text-zinc-300 dark:text-zinc-700 mb-4" />
        <p className="text-xl font-bold text-zinc-500 dark:text-zinc-400">{t('Your inbox is empty')}</p>
        <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-2">{t('Recipes and collections people send you, and requests to connect accounts, appear here.')}</p>
      </div>
    );
  }

  const from = (share: RecipeShare) => (
    <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-1">
      {rich(t, 'From <b>{email}</b>', {
        b: (text) => <span className="font-semibold text-zinc-600 dark:text-zinc-300 [overflow-wrap:anywhere]">{text}</span>,
      }, { email: share.sender_email })}
      {' · '}
      <span className="whitespace-nowrap">{new Date(share.created_at).toLocaleDateString(dateLocale(), { month: 'short', day: 'numeric' })}</span>
    </p>
  );

  const answers = (share: RecipeShare, acceptLabel: string) => (
    <>
      <button type="button" onClick={() => { void accept(share); }} disabled={accepting === share.id} className={PRIMARY}>
        <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
        {accepting === share.id ? t('Adding…') : acceptLabel}
      </button>
      <button type="button" onClick={() => onReject(share)} disabled={accepting === share.id} className={SECONDARY}>
        <X className="w-4 h-4" aria-hidden="true" /> {t('Decline')}
      </button>
    </>
  );

  return (
    <div className="max-w-2xl mx-auto space-y-4 animate-in fade-in duration-500">
      <div className="flex items-center gap-3">
        <h2 className="text-2xl font-bold flex items-center gap-2 text-zinc-900 dark:text-zinc-100">
          <Inbox className="w-6 h-6 text-sk-primary dark:text-primary" />
          {t('Recipe Inbox')}
          <span className="text-sm font-semibold px-2 py-0.5 bg-sk-primary-fixed/40 dark:bg-primary/15 text-sk-primary dark:text-primary rounded-full">
            {total}
          </span>
        </h2>
      </div>

      {linkInvites.map((invite) => (
        <InboxCard
          key={invite.linkId}
          picture={<Placeholder icon={Link2} />}
          actions={(
            <>
              <button type="button" onClick={() => onAcceptLink?.(invite.linkId)} className={PRIMARY}>
                <Check className="w-4 h-4 shrink-0" aria-hidden="true" /> {t('Connect')}
              </button>
              <button type="button" onClick={() => onDeclineLink?.(invite.linkId)} className={SECONDARY}>
                <X className="w-4 h-4" aria-hidden="true" /> {t('Decline')}
              </button>
            </>
          )}
        >
          <p className="font-bold text-zinc-900 dark:text-zinc-50 truncate">{t('Connection request')}</p>
          <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-0.5">
            {rich(t, '<b>{email}</b> wants to connect. You would each be able to browse the other’s recipes and save copies — your whole collection, not selected recipes. Neither of you can edit the other’s.', {
              b: (text) => <span className="font-semibold [overflow-wrap:anywhere]">{text}</span>,
            }, { email: invite.email })}
          </p>
        </InboxCard>
      ))}

      {shares.map((share) => share.collection_id ? (
        // A whole collection (migration 0089): its cover, name and size.
        <InboxCard
          key={share.id}
          picture={(
            <CollectionCover
              pictures={(share.preview_images ?? []).filter((url) => isOwnPhotoUrl(url, supabaseUrl))}
              className="w-full h-full"
            />
          )}
          actions={answers(share, t('Add to my collections'))}
        >
          <p className="flex items-center gap-1 text-xs font-semibold text-sk-primary dark:text-primary">
            <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
            {t('Collection')}
            {typeof share.recipe_count === 'number' && (
              <span className="font-normal text-zinc-600 dark:text-zinc-400">· {tn(share.recipe_count, '{n} recipe', '{n} recipes')}</span>
            )}
          </p>
          <p className="font-bold text-zinc-900 dark:text-zinc-50 line-clamp-2 mt-0.5">{share.recipe_title}</p>
          {from(share)}
        </InboxCard>
      ) : (
        <InboxCard
          key={share.id}
          // Only our own photos: anything else would load before the person
          // chose to open anything, and could tell the sender when and from
          // where. The server stops sending others (api/share.ts); this covers
          // shares from before that.
          picture={isOwnPhotoUrl(share.recipe_image_url, supabaseUrl)
            ? <img src={share.recipe_image_url ?? undefined} alt={share.recipe_title} className="w-full h-full object-cover" />
            : <Placeholder icon={ChefHat} />}
          actions={answers(share, t('Add to my recipes'))}
        >
          <p className="font-bold text-zinc-900 dark:text-zinc-50 line-clamp-2">{share.recipe_title}</p>
          {share.recipe_description && (
            <p className="text-sm text-zinc-500 dark:text-zinc-400 line-clamp-1 mt-0.5">{share.recipe_description}</p>
          )}
          {from(share)}
        </InboxCard>
      ))}
    </div>
  );
}
