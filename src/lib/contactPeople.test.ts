import { describe, expect, it } from 'vitest';
import type { Contact } from '@/types';
import { cleanNickname, peopleToOffer } from './contactPeople';

let n = 0;
const contact = (email: string, extra: Partial<Contact> = {}): Contact => ({
  id: `c${++n}`,
  user_id: 'me',
  contact_email: email,
  created_at: '2026-01-01T00:00:00Z',
  confirmed: true,
  hidden: false,
  ...extra,
});

describe('the people the send form offers', () => {
  it('only those with whom a share was accepted, and not taken out of the suggestions', () => {
    const people = peopleToOffer([
      contact('anna@example.com', { name: 'Anna Müller' }),
      contact('typo@example.con', { confirmed: false }),
      contact('hidden@example.com', { name: 'Hidden', hidden: true }),
    ]);
    expect(people.map((p) => p.email)).toEqual(['anna@example.com']);
  });

  it('the most recent first', () => {
    const people = peopleToOffer([
      contact('old@example.com', { last_shared_at: '2026-01-01T00:00:00Z' }),
      contact('new@example.com', { last_shared_at: '2026-12-01T00:00:00Z' }),
      contact('mid@example.com', { last_shared_at: '2026-06-01T00:00:00Z' }),
    ]);
    expect(people.map((p) => p.email)).toEqual(['new@example.com', 'mid@example.com', 'old@example.com']);
  });

  it('by their own name for themselves, first name only; without one, by the start of the address', () => {
    const [anna, ben] = peopleToOffer([
      contact('anna@example.com', { name: 'Anna Maria Müller', last_shared_at: '2026-02-01T00:00:00Z' }),
      contact('ben.brown@example.com', { name: null, last_shared_at: '2026-01-01T00:00:00Z' }),
    ]);
    expect(anna).toMatchObject({ label: 'Anna', fullName: 'Anna Maria Müller', initials: 'AM', detail: null });
    expect(ben).toMatchObject({ label: 'ben.brown', fullName: 'ben.brown@example.com', initials: 'B', detail: null });
  });

  it('a name of one\'s own wins, as given', () => {
    const [p] = peopleToOffer([contact('mum@example.com', { name: 'Barbara Schmidt', nickname: 'Mama' })]);
    expect(p).toMatchObject({ label: 'Mama', fullName: 'Mama', initials: 'M' });
  });

  it('two people of one first name: their whole names', () => {
    const people = peopleToOffer([
      contact('a1@example.com', { name: 'Anna Müller', last_shared_at: '2026-02-01T00:00:00Z' }),
      contact('a2@example.com', { name: 'Anna Klein', last_shared_at: '2026-01-01T00:00:00Z' }),
    ]);
    expect(people.map((p) => [p.label, p.detail])).toEqual([['Anna Müller', null], ['Anna Klein', null]]);
  });

  it('two people of one whole name: the address under each', () => {
    const people = peopleToOffer([
      contact('anna@web.de', { name: 'Anna', last_shared_at: '2026-02-01T00:00:00Z' }),
      contact('anna@gmx.de', { name: 'anna', last_shared_at: '2026-01-01T00:00:00Z' }),
    ]);
    expect(people.map((p) => p.detail)).toEqual(['anna@web.de', 'anna@gmx.de']);
  });

  it('keeps a person\'s avatar tone from their address', () => {
    const a = peopleToOffer([contact('x@example.com')])[0].tone;
    const b = peopleToOffer([contact('x@example.com', { name: 'Renamed' })])[0].tone;
    expect(a).toBe(b);
  });

  it('a name of one\'s own is tidied, and empty clears it', () => {
    expect(cleanNickname('  Oma   Gerda ')).toBe('Oma Gerda');
    expect(cleanNickname('   ')).toBeNull();
    expect(cleanNickname('x'.repeat(80))).toHaveLength(60);
  });
});
