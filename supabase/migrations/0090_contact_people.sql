-- The people one has shared with, by name (0090).
--
-- contacts (0024) kept every address a person had sent something to, for an
-- autocomplete that only appeared after a letter was typed: no names, and a
-- mistyped address or one nobody ever answered was as good a suggestion as a
-- friend. The send form now opens on a row of people, and offers only those
-- with whom an exchange worked: a share between the two accepted, in either
-- direction (api/_lib/contacts.ts).
--
--   name           the other person's own name, from their account
--                  (full_name), copied by the server when a share is
--                  accepted and again at every later exchange; null when
--                  they have set none (the form shows their address then)
--   nickname       what the owner calls them, set in the form; overrides name
--   confirmed      a share between the two was accepted
--   hidden         taken out of the suggestions by the owner; any later send
--                  to or exchange with them brings them back
--   last_shared_at the newest send or exchange, for the order of the row
--
-- The server writes every column with the service key. The browser keeps
-- reading its own rows (contacts_owner, 0024) and may change its own nickname
-- and hidden, and delete a row; it can no longer insert one or set the rest,
-- which only an accepted share may.

alter table public.contacts
  add column if not exists name text,
  add column if not exists nickname text,
  add column if not exists confirmed boolean not null default false,
  add column if not exists hidden boolean not null default false,
  add column if not exists last_shared_at timestamptz;

alter table public.contacts
  add constraint contacts_nickname_length
  check (nickname is null or char_length(nickname) between 1 and 60);

comment on column public.contacts.name is
  'The other person''s own name (their account''s full_name), copied by the server when a share between the two is accepted (0090). Null: they have none.';
comment on column public.contacts.nickname is
  'What the owner calls this person in the send form; overrides name (0090).';
comment on column public.contacts.confirmed is
  'A share between the two was accepted, in either direction. Only confirmed contacts are offered in the send form (0090).';
comment on column public.contacts.hidden is
  'Taken out of the send form''s suggestions by the owner; the next send or exchange shows them again (0090).';
comment on column public.contacts.last_shared_at is
  'The newest send to or exchange with this person; the send form lists the most recent first (0090).';

revoke insert, update on public.contacts from anon, authenticated;
grant update (nickname, hidden) on public.contacts to authenticated;

-- Every share accepted so far is an exchange that worked, both ways round.
-- Grouped first: when two people have sent each other something, each pair
-- would otherwise be inserted twice in one statement, which ON CONFLICT
-- refuses.
with accepted as (
  select s.sender_id, lower(s.sender_email) as sender_email, r.id as recipient_id,
         lower(s.recipient_email) as recipient_email, s.created_at
  from public.recipe_shares s
  join auth.users r on lower(r.email) = lower(s.recipient_email)
  where s.status = 'accepted' and s.sender_id is not null
), pairs as (
  select sender_id as user_id, recipient_id as other_id, recipient_email as contact_email, created_at from accepted
  union all
  select recipient_id, sender_id, sender_email, created_at from accepted
), latest as (
  select user_id, contact_email, max(created_at) as at, (array_agg(other_id))[1] as other_id
  from pairs
  where user_id <> other_id
  group by user_id, contact_email
)
insert into public.contacts (user_id, contact_email, confirmed, last_shared_at, name)
select l.user_id, l.contact_email, true, l.at,
       nullif(btrim(left(coalesce(u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name', ''), 60)), '')
from latest l
join auth.users u on u.id = l.other_id
on conflict (user_id, contact_email) do update
  set confirmed = true,
      last_shared_at = excluded.last_shared_at,
      name = excluded.name;

-- The rest: the newest thing sent to the address, else when it was kept.
update public.contacts c
set last_shared_at = x.at
from (
  select sender_id, lower(recipient_email) as email, max(created_at) as at
  from public.recipe_shares
  group by sender_id, lower(recipient_email)
) x
where c.last_shared_at is null and c.user_id = x.sender_id and c.contact_email = x.email;

update public.contacts set last_shared_at = created_at where last_shared_at is null;

create index if not exists contacts_user_recent on public.contacts (user_id, last_shared_at desc);
