-- The people one has shared with (migration 0090): the server writes who they
-- are and whether an exchange worked; the owner may only rename them, hide
-- them or delete the row, and nobody else sees the row at all.

create extension if not exists pgtap with schema extensions;

begin;
select plan(9);

insert into auth.users (id, email, instance_id, aud, role, email_confirmed_at)
values
  ('a9000000-0000-0000-0000-0000000000a1', 'anna90@example.com', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', now()),
  ('b9000000-0000-0000-0000-0000000000b1', 'ben90@example.com',  '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', now());

-- As the server writes it after Ben accepted something from Anna.
insert into public.contacts (id, user_id, contact_email, name, confirmed, last_shared_at)
values ('c9000000-0000-0000-0000-000000000001', 'a9000000-0000-0000-0000-0000000000a1', 'ben90@example.com', 'Ben Brown', true, now());

-- An address only sent to: kept, but not offered by name.
insert into public.contacts (user_id, contact_email)
values ('a9000000-0000-0000-0000-0000000000a1', 'typo90@example.con');
select is(
  (select (confirmed, hidden)::text from public.contacts where contact_email = 'typo90@example.con'),
  '(f,f)',
  'an address only sent to is neither confirmed nor hidden');

-- Anna signed in.
select set_config('request.jwt.claims',
  '{"sub":"a9000000-0000-0000-0000-0000000000a1","role":"authenticated","email":"anna90@example.com"}', true);
set local role authenticated;

select is(
  (select name from public.contacts where id = 'c9000000-0000-0000-0000-000000000001'),
  'Ben Brown',
  'the owner reads the name of someone she shared with');

select lives_ok(
  $$ update public.contacts set nickname = 'Benni', hidden = true where id = 'c9000000-0000-0000-0000-000000000001' $$,
  'and may give them a name of her own and take them out of the suggestions');

select throws_ok(
  $$ update public.contacts set confirmed = true, name = 'Someone' where id = 'c9000000-0000-0000-0000-000000000001' $$,
  '42501', null,
  'but not say an exchange worked, or rename them in their own name');

select throws_ok(
  $$ insert into public.contacts (user_id, contact_email, confirmed) values ('a9000000-0000-0000-0000-0000000000a1', 'stranger@example.com', true) $$,
  '42501', null,
  'nor make up a contact: only an accepted share makes one');

select throws_ok(
  $$ update public.contacts set nickname = '' where id = 'c9000000-0000-0000-0000-000000000001' $$,
  '23514', null,
  'an empty name of her own is refused (null clears it)');

-- Ben signed in: Anna's row about him is hers alone.
select set_config('request.jwt.claims',
  '{"sub":"b9000000-0000-0000-0000-0000000000b1","role":"authenticated","email":"ben90@example.com"}', true);
set local role authenticated;

select is(
  (select count(*)::int from public.contacts where id = 'c9000000-0000-0000-0000-000000000001'),
  0,
  'the person themselves does not see how others list them');

update public.contacts set nickname = 'Hacked' where id = 'c9000000-0000-0000-0000-000000000001';
delete from public.contacts where id = 'c9000000-0000-0000-0000-000000000001';
reset role;

select is(
  (select nickname from public.contacts where id = 'c9000000-0000-0000-0000-000000000001'),
  'Benni',
  'nor rename them');

-- Anna again: deleting her own row is allowed.
select set_config('request.jwt.claims',
  '{"sub":"a9000000-0000-0000-0000-0000000000a1","role":"authenticated","email":"anna90@example.com"}', true);
set local role authenticated;
delete from public.contacts where id = 'c9000000-0000-0000-0000-000000000001';
reset role;

select is(
  (select count(*)::int from public.contacts where id = 'c9000000-0000-0000-0000-000000000001'),
  0,
  'the owner may delete her own row');

select * from finish();
rollback;
