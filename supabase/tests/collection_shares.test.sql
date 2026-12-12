-- Sending a whole collection (migration 0089): a share carries a recipe or a
-- collection, never both and never neither; the recipient sees a collection
-- share by address and cannot repoint it; nobody else sees it.

create extension if not exists pgtap with schema extensions;

begin;
select plan(7);

insert into auth.users (id, email, instance_id, aud, role, email_confirmed_at)
values
  ('a8900000-0000-0000-0000-0000000000a1', 'anna89@example.com', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', now()),
  ('b8900000-0000-0000-0000-0000000000b1', 'ben89@example.com',  '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', now()),
  ('c8900000-0000-0000-0000-0000000000c1', 'cleo89@example.com', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', now());

insert into public.collections (id, user_id, name)
values ('d8900000-0000-0000-0000-000000000001', 'a8900000-0000-0000-0000-0000000000a1', 'Christmas baking');

select lives_ok(
  $$ insert into public.recipe_shares (id, collection_id, recipe_title, recipe_count, preview_images, sender_id, sender_email, recipient_email)
     values ('e8900000-0000-0000-0000-000000000001', 'd8900000-0000-0000-0000-000000000001', 'Christmas baking', 12,
             array['https://proj.supabase.co/storage/v1/object/public/recipe-images/a.jpg'],
             'a8900000-0000-0000-0000-0000000000a1', 'anna89@example.com', 'ben89@example.com') $$,
  'a share may carry a collection instead of a recipe');

select throws_ok(
  $$ insert into public.recipe_shares (recipe_title, sender_id, sender_email, recipient_email)
     values ('Nothing', 'a8900000-0000-0000-0000-0000000000a1', 'anna89@example.com', 'ben89@example.com') $$,
  '23514', null, 'a share of nothing is refused');

select throws_ok(
  $$ insert into public.recipe_shares (recipe_id, collection_id, recipe_title, sender_id, sender_email, recipient_email)
     values ('f8900000-0000-0000-0000-000000000001', 'd8900000-0000-0000-0000-000000000001', 'Both',
             'a8900000-0000-0000-0000-0000000000a1', 'anna89@example.com', 'ben89@example.com') $$,
  '23514', null, 'a share of a recipe and a collection at once is refused');

-- Ben, the recipient, signed in.
select set_config('request.jwt.claims',
  '{"sub":"b8900000-0000-0000-0000-0000000000b1","role":"authenticated","email":"ben89@example.com"}', true);
set local role authenticated;

select is(
  (select recipe_count from public.recipe_shares where id = 'e8900000-0000-0000-0000-000000000001'),
  12,
  'the recipient sees the collection share in their inbox');

update public.recipe_shares
   set collection_id = 'd8900000-0000-0000-0000-0000000000ff'
 where id = 'e8900000-0000-0000-0000-000000000001';
reset role;
select is(
  (select collection_id from public.recipe_shares where id = 'e8900000-0000-0000-0000-000000000001'),
  'd8900000-0000-0000-0000-000000000001'::uuid,
  'but cannot point it at another collection');

-- Cleo, a third person.
select set_config('request.jwt.claims',
  '{"sub":"c8900000-0000-0000-0000-0000000000c1","role":"authenticated","email":"cleo89@example.com"}', true);
set local role authenticated;
select is(
  (select count(*)::int from public.recipe_shares where id = 'e8900000-0000-0000-0000-000000000001'),
  0,
  'nobody else sees it');
select is(
  (select count(*)::int from public.collections where id = 'd8900000-0000-0000-0000-000000000001'),
  0,
  'nor the collection it names');
reset role;

select * from finish();
rollback;
