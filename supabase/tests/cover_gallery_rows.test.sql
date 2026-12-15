-- Every cover is one of the recipe's photos (migration 0096).
--
-- A few ways in set recipes.image_url without a recipe_images row naming it
-- (the Safari Shortcut's page and link imports, the picture search after
-- saving, copies of sent recipes). cover_gallery_rows() adds the row once for
-- each such cover, deciding path and source as 0046's seed did, and adds
-- nothing for a cover a row names or a recipe without a cover.

create extension if not exists pgtap with schema extensions;
create schema if not exists tests;

begin;
select plan(9);

insert into auth.users (id, email, instance_id, aud, role, email_confirmed_at)
values
  ('a9600000-0000-0000-0000-0000000000a1', 'anna96@example.com', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', now());

-- 01: a file in our bucket, in no row
-- 02: a website's picture, in no row
-- 03: the picture search (Unsplash), in no row
-- 04: a cover a row already names
-- 05: other photos in the gallery, but not the cover
-- 06: an empty cover
-- 07: no cover
insert into public.recipes (id, title, ingredients, instructions, user_id, image_url)
values
  ('f9600000-0000-0000-0000-000000000001', 'From the Shortcut', '[{"amount":"1","name":"salt"}]'::jsonb, 'cook',
   'a9600000-0000-0000-0000-0000000000a1', 'https://x.test/storage/v1/object/public/recipe-images/covers/r1.jpg'),
  ('f9600000-0000-0000-0000-000000000002', 'From a page', '[{"amount":"1","name":"salt"}]'::jsonb, 'cook',
   'a9600000-0000-0000-0000-0000000000a1', 'https://www.rewe.de/images/kuerbissuppe.jpg'),
  ('f9600000-0000-0000-0000-000000000003', 'Searched', '[{"amount":"1","name":"salt"}]'::jsonb, 'cook',
   'a9600000-0000-0000-0000-0000000000a1', 'https://images.unsplash.com/photo-123?w=1080'),
  ('f9600000-0000-0000-0000-000000000004', 'Already a photo', '[{"amount":"1","name":"salt"}]'::jsonb, 'cook',
   'a9600000-0000-0000-0000-0000000000a1', 'https://img.test/named.jpg'),
  ('f9600000-0000-0000-0000-000000000005', 'Cover beside the gallery', '[{"amount":"1","name":"salt"}]'::jsonb, 'cook',
   'a9600000-0000-0000-0000-0000000000a1', 'https://img.test/cover-5.jpg'),
  ('f9600000-0000-0000-0000-000000000006', 'Empty cover', '[{"amount":"1","name":"salt"}]'::jsonb, 'cook',
   'a9600000-0000-0000-0000-0000000000a1', ''),
  ('f9600000-0000-0000-0000-000000000007', 'No cover', '[{"amount":"1","name":"salt"}]'::jsonb, 'cook',
   'a9600000-0000-0000-0000-0000000000a1', null);

insert into public.recipe_images (id, recipe_id, user_id, url, source, sort_order)
values
  ('c9600000-0000-0000-0000-000000000004', 'f9600000-0000-0000-0000-000000000004', 'a9600000-0000-0000-0000-0000000000a1', 'https://img.test/named.jpg', 'upload', 2),
  ('c9600000-0000-0000-0000-000000000005', 'f9600000-0000-0000-0000-000000000005', 'a9600000-0000-0000-0000-0000000000a1', 'https://img.test/other-5.jpg', 'upload', 0);

/** Impersonate a signed-in user, the way PostgREST does per request. */
create or replace function tests.as_user(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;

-- 1
select is(public.cover_gallery_rows(), 4, 'a row for each cover no row names, and it says how many');

-- 2
select results_eq(
  $$ select url, user_id::text, storage_path, source, sort_order
       from public.recipe_images where recipe_id = 'f9600000-0000-0000-0000-000000000001' $$,
  $$ values ('https://x.test/storage/v1/object/public/recipe-images/covers/r1.jpg'::text,
             'a9600000-0000-0000-0000-0000000000a1'::text, 'covers/r1.jpg'::text, 'upload'::text, 0) $$,
  'a file in our bucket becomes the owner''s upload, with its path, first'
);

-- 3
select results_eq(
  $$ select url, user_id::text, storage_path, source, sort_order
       from public.recipe_images where recipe_id = 'f9600000-0000-0000-0000-000000000002' $$,
  $$ values ('https://www.rewe.de/images/kuerbissuppe.jpg'::text,
             'a9600000-0000-0000-0000-0000000000a1'::text, null::text, 'website'::text, 0) $$,
  'any other address came from a website, with no path'
);

-- 4
select results_eq(
  $$ select url, storage_path, source
       from public.recipe_images where recipe_id = 'f9600000-0000-0000-0000-000000000003' $$,
  $$ values ('https://images.unsplash.com/photo-123?w=1080'::text, null::text, 'stock'::text) $$,
  'an Unsplash address is the picture search'
);

-- 5
select results_eq(
  $$ select id::text, source, sort_order
       from public.recipe_images where recipe_id = 'f9600000-0000-0000-0000-000000000004' $$,
  $$ values ('c9600000-0000-0000-0000-000000000004'::text, 'upload'::text, 2) $$,
  'a cover a row already names gets no second row'
);

-- 6
select results_eq(
  $$ select url, source
       from public.recipe_images where recipe_id = 'f9600000-0000-0000-0000-000000000005'
      order by url $$,
  $$ values ('https://img.test/cover-5.jpg'::text, 'website'::text),
            ('https://img.test/other-5.jpg'::text, 'upload'::text) $$,
  'a recipe with other photos but not its cover gets the cover too'
);

-- 7
select is(
  (select count(*)::int from public.recipe_images
    where recipe_id in ('f9600000-0000-0000-0000-000000000006', 'f9600000-0000-0000-0000-000000000007')),
  0,
  'an empty or missing cover gets no row'
);

-- 8
select is(public.cover_gallery_rows(), 0, 'a second run adds nothing');

-- 9
select ok(
  has_function_privilege('service_role', 'public.cover_gallery_rows()', 'execute')
  and not has_function_privilege('authenticated', 'public.cover_gallery_rows()', 'execute')
  and not has_function_privilege('anon', 'public.cover_gallery_rows()', 'execute'),
  'only the service role may run it'
);

-- A call as a signed-in person is not made here: on the Postgres image the
-- local stack and CI use, any call refused for lack of EXECUTE ends the
-- server process (signal 11; system_health() and scenes_from_drawings() do
-- the same), so test 9's privilege check is what holds the rule.

select * from finish();
rollback;
