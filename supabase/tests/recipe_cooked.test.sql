-- Cooked history (migration 0097): one row per recipe, person and day; each
-- person reads and writes only their own, for recipes they may read; the
-- computed fields answer for the reader.

create extension if not exists pgtap with schema extensions;

begin;
select plan(17);

insert into auth.users (id, email, instance_id, aud, role) values
  ('a7000000-0000-0000-0000-0000000000a1', 'cook1@example.com', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('a7000000-0000-0000-0000-0000000000a2', 'cook2@example.com', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('a7000000-0000-0000-0000-0000000000a3', 'cook3@example.com', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');

insert into public.recipes (id, title, ingredients, instructions, user_id) values
  ('c7000000-0000-0000-0000-000000000001', 'Soup', '[{"amount":"1","name":"leek"}]'::jsonb, 'cook', 'a7000000-0000-0000-0000-0000000000a1'),
  ('c7000000-0000-0000-0000-000000000002', 'Stew', '[{"amount":"1","name":"beef"}]'::jsonb, 'cook', 'a7000000-0000-0000-0000-0000000000a2'),
  ('c7000000-0000-0000-0000-000000000003', 'Cake', '[{"amount":"1","name":"egg"}]'::jsonb, 'bake', 'a7000000-0000-0000-0000-0000000000a3');

-- cook2 and cook3 are connected; cook1 is connected to nobody.
insert into public.account_links (requester_id, requester_email, addressee_email, addressee_id, status)
values ('a7000000-0000-0000-0000-0000000000a2', 'cook2@example.com', 'cook3@example.com', 'a7000000-0000-0000-0000-0000000000a3', 'accepted');

-- ── cook1, own recipe ───────────────────────────────────────────────────────
select set_config('request.jwt.claims', '{"sub":"a7000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;

select lives_ok(
  $$ insert into public.recipe_cooked (recipe_id, cooked_on) values ('c7000000-0000-0000-0000-000000000001', current_date) $$,
  'a person marks their own recipe as cooked today');
select is(
  (select r.cooked_count from public.recipes r where r.id = 'c7000000-0000-0000-0000-000000000001'), 1,
  'cooked_count counts it');
select is(
  (select r.last_cooked from public.recipes r where r.id = 'c7000000-0000-0000-0000-000000000001'), current_date,
  'last_cooked is that day');
select throws_ok(
  $$ insert into public.recipe_cooked (recipe_id, cooked_on) values ('c7000000-0000-0000-0000-000000000001', current_date) $$,
  '23505', null, 'one entry per recipe, person and day');
select lives_ok(
  $$ insert into public.recipe_cooked (recipe_id, cooked_on) values ('c7000000-0000-0000-0000-000000000001', current_date - 30) $$,
  'an earlier day can be added');
select is(
  (select r.cooked_count from public.recipes r where r.id = 'c7000000-0000-0000-0000-000000000001'), 2,
  'two days, two times');
select throws_ok(
  $$ insert into public.recipe_cooked (recipe_id, cooked_on) values ('c7000000-0000-0000-0000-000000000001', current_date + 2) $$,
  '23514', null, 'a day in the future is refused');
select throws_ok(
  $$ insert into public.recipe_cooked (recipe_id, cooked_on) values ('c7000000-0000-0000-0000-000000000001', '1999-12-31') $$,
  '23514', null, 'a day before 2000 is refused');
select throws_ok(
  $$ insert into public.recipe_cooked (recipe_id, cooked_on) values ('c7000000-0000-0000-0000-000000000002', current_date) $$,
  '42501', null, 'a stranger''s recipe cannot be marked');
select throws_ok(
  $$ update public.recipe_cooked set cooked_on = current_date - 1 where recipe_id = 'c7000000-0000-0000-0000-000000000001' $$,
  '42501', null, 'rows are not updated, only added and removed');

-- ── cook3 marks the connected cook2's recipe ───────────────────────────────
select set_config('request.jwt.claims', '{"sub":"a7000000-0000-0000-0000-0000000000a3","role":"authenticated"}', true);
select lives_ok(
  $$ insert into public.recipe_cooked (recipe_id, cooked_on) values ('c7000000-0000-0000-0000-000000000002', current_date) $$,
  'a connected account''s recipe can be marked by the reader');
select is(
  (select count(*)::int from public.recipe_cooked), 1,
  'a person reads only their own rows');
delete from public.recipe_cooked where recipe_id = 'c7000000-0000-0000-0000-000000000001';

-- ── cook2, the owner ────────────────────────────────────────────────────────
select set_config('request.jwt.claims', '{"sub":"a7000000-0000-0000-0000-0000000000a2","role":"authenticated"}', true);
select is(
  (select r.cooked_count from public.recipes r where r.id = 'c7000000-0000-0000-0000-000000000002'), 0,
  'the owner does not see the reader''s cooking as their own');
select is(
  (select r.last_cooked from public.recipes r where r.id = 'c7000000-0000-0000-0000-000000000002'), null::date,
  'nor its date');

reset role;
select is(
  (select count(*)::int from public.recipe_cooked where recipe_id = 'c7000000-0000-0000-0000-000000000001'), 2,
  'nobody deletes anyone else''s rows');

-- ── Usage report and deletion ──────────────────────────────────────────────
delete from public.app_opens where user_id = 'a7000000-0000-0000-0000-0000000000a3';
delete from public.recipes where user_id = 'a7000000-0000-0000-0000-0000000000a3';
select ok(
  exists (select 1 from jsonb_array_elements(public.admin_usage(7) -> 'people') p
           where p ->> 'id' = 'a7000000-0000-0000-0000-0000000000a3' and (p ->> 'active_days')::int >= 1),
  'a cooked mark counts as activity in the usage report');

delete from public.recipes where id = 'c7000000-0000-0000-0000-000000000001';
select is(
  (select count(*)::int from public.recipe_cooked where recipe_id = 'c7000000-0000-0000-0000-000000000001'), 0,
  'deleting a recipe deletes its history');

select * from finish();
rollback;
