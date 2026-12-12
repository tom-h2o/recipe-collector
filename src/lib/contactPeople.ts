import type { Contact } from '@/types';

/**
 * The people the send form offers (migration 0090): everyone with whom a
 * share was accepted, either way round, and not taken out of the
 * suggestions; the most recent first.
 */

export interface Person {
  id: string;
  email: string;
  /** What the avatar is labelled with. */
  label: string;
  /** The person's whole name, for a screen reader and the rename field. */
  fullName: string;
  initials: string;
  /** The address, shown under the label only when two labels would be the same. */
  detail: string | null;
  /** Which of the avatar tones, from the address, so a person keeps theirs. */
  tone: number;
}

export const MAX_NICKNAME = 60;
export const AVATAR_TONES = 3;

const words = (s: string) => s.trim().split(/\s+/).filter(Boolean);
const localPart = (email: string) => email.split('@')[0] || email;

/** The person's name as this person knows them: their own name for them, else the account's, else none. */
function nameOf(c: Contact): string {
  return (c.nickname ?? '').trim() || (c.name ?? '').trim();
}

function initialsOf(name: string, email: string): string {
  const w = words(name);
  if (w.length === 0) return (Array.from(email)[0] ?? '?').toUpperCase();
  const pick = w.length === 1 ? [w[0]] : [w[0], w[w.length - 1]];
  return pick.map((x) => Array.from(x)[0]).join('').toUpperCase();
}

function toneOf(email: string): number {
  let h = 0;
  for (const ch of email) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h % AVATAR_TONES;
}

function time(c: Contact): number {
  const t = Date.parse(c.last_shared_at ?? c.created_at ?? '');
  return Number.isNaN(t) ? 0 : t;
}

export function peopleToOffer(contacts: readonly Contact[]): Person[] {
  const offered = contacts
    .filter((c) => c.confirmed && !c.hidden)
    .sort((a, b) => time(b) - time(a) || a.contact_email.localeCompare(b.contact_email));

  // A nickname is shown as given; an account's name by its first word, the
  // way people are called in a list of friends; no name, by the address.
  const people = offered.map((c) => {
    const name = nameOf(c);
    const nick = (c.nickname ?? '').trim();
    const label = nick || words(name)[0] || localPart(c.contact_email);
    return { id: c.id, email: c.contact_email, label, fullName: name || c.contact_email, initials: initialsOf(name, c.contact_email), detail: null as string | null, tone: toneOf(c.contact_email) };
  });

  // Two Annas: first their whole names, and if that does not tell them apart,
  // the address under each.
  const count = (list: Person[]) => {
    const n = new Map<string, number>();
    for (const p of list) n.set(p.label.toLocaleLowerCase(), (n.get(p.label.toLocaleLowerCase()) ?? 0) + 1);
    return n;
  };
  let seen = count(people);
  for (const p of people) {
    if ((seen.get(p.label.toLocaleLowerCase()) ?? 0) > 1 && p.fullName !== p.email) p.label = p.fullName;
  }
  seen = count(people);
  for (const p of people) {
    if ((seen.get(p.label.toLocaleLowerCase()) ?? 0) > 1) p.detail = p.email;
  }
  return people;
}

/** A name of one's own for a person: trimmed, at most 60 characters; empty clears it. */
export function cleanNickname(input: string): string | null {
  const name = input.trim().replace(/\s+/g, ' ').slice(0, MAX_NICKNAME).trim();
  return name || null;
}
