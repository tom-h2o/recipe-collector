-- Each reader's own cover photo, and discarded batch jobs (migration 0095).
--
-- A connected reader may choose one of the recipe's photos as their own cover
-- (recipe_picture_choices.photo_url). RLS accepts only a photo of that recipe;
-- picture_view() answers it, falls back to the owner's when the photo is gone,
-- and names the owner's painting-or-photo choice.

create extension if not exists pgtap with schema extensions;
create schema if not exists tests;

begin;
select plan(10);

insert into auth.users (id, email, instance_id, aud, role, email_confirmed_at)
values
  ('a9500000-0000-0000-0000-0000000000a1', 'anna95@example.com', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', now()),
  ('b9500000-0000-0000-0000-0000000000b1', 'ben95@example.com',  '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', now());

insert into public.recipes (id, title, ingredients, instructions, user_id, image_url, cover_shows_dish)
values ('f9500000-0000-0000-0000-0000000000a1', 'Anna banana bread', '[{"amount":"3","name":"bananas"}]'::jsonb, 'bake',
        'a9500000-0000-0000-0000-0000000000a1', 'https://img.test/a.jpg', true);

insert into public.account_links (id, requester_id, requester_email, addressee_email, addressee_id, status, accepted_at)
values ('e9500000-0000-0000-0000-00000000a1b1', 'a9500000-0000-0000-0000-0000000000a1', 'anna95@example.com',
        'ben95@example.com', 'b9500000-0000-0000-0000-0000000000b1', 'accepted', now());

-- A is the cover, B the second photo.
insert into public.recipe_images (id, recipe_id, user_id, url, source, sort_order)
values
  ('c9500000-0000-0000-0000-00000000000a', 'f9500000-0000-0000-0000-0000000000a1', 'a9500000-0000-0000-0000-0000000000a1', 'https://img.test/a.jpg', 'upload', 0),
  ('c9500000-0000-0000-0000-00000000000b', 'f9500000-0000-0000-0000-0000000000a1', 'a9500000-0000-0000-0000-0000000000a1', 'https://img.test/b.jpg', 'upload', 1);

insert into public.recipe_scenes (id, recipe_id, scene, title_en, title_de, kind, created_at, created_by)
values ('d9500000-0000-0000-0000-000000000001', 'f9500000-0000-0000-0000-0000000000a1', 'Just cut.', 'Just cut', 'Frisch angeschnitten', 'scene', '2026-12-03 10:00+00', null);

insert into public.scene_pictures (id, scene_id, style, url, created_at)
values ('e9500000-0000-0000-0000-000000000011', 'd9500000-0000-0000-0000-000000000001', 'cezanne', 'https://img.test/s1-cezanne.png', '2026-12-03 10:01+00');

insert into public.picture_jobs (id, scene_id, style, prompt)
values ('e9500000-0000-0000-0000-0000000000f1', 'd9500000-0000-0000-0000-000000000001', 'modern', 'A modern picture.');

/** Impersonate a signed-in user, the way PostgREST does per request. */
create or replace function tests.as_user(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;

-- 1
select has_column('public', 'recipe_picture_choices', 'photo_url', 'a choice can carry the reader''s own cover photo');

-- 2: the reader chooses the recipe's second photo.
select tests.as_user('b9500000-0000-0000-0000-0000000000b1');
select lives_ok(
  $$insert into public.recipe_picture_choices (user_id, recipe_id, painting_over_photo, photo_url)
    values ('b9500000-0000-0000-0000-0000000000b1', 'f9500000-0000-0000-0000-0000000000a1', false, 'https://img.test/b.jpg')
    on conflict (user_id, recipe_id) do update set photo_url = excluded.photo_url, painting_over_photo = excluded.painting_over_photo$$,
  'a reader may choose one of the recipe''s photos'
);

-- 3: a photo that is not the recipe's is refused.
select throws_ok(
  $$insert into public.recipe_picture_choices (user_id, recipe_id, photo_url)
    values ('b9500000-0000-0000-0000-0000000000b1', 'f9500000-0000-0000-0000-0000000000a1', 'https://example.com/x.jpg')
    on conflict (user_id, recipe_id) do update set photo_url = excluded.photo_url$$,
  '42501',
  null,
  'a photo that is not one of the recipe''s is refused'
);
reset role;

-- 4
select is(
  public.picture_view('f9500000-0000-0000-0000-0000000000a1', 'b9500000-0000-0000-0000-0000000000b1') ->> 'photo_url',
  'https://img.test/b.jpg',
  'picture_view answers the reader''s own photo'
);

-- 5a: the owner shows the painting; deleting the reader's chosen photo releases
-- the reader's row (trigger): photo_url null, their `false` back to null.
insert into public.recipe_picture_choices (user_id, recipe_id, painting_over_photo)
values ('a9500000-0000-0000-0000-0000000000a1', 'f9500000-0000-0000-0000-0000000000a1', true);
delete from public.recipe_images where id = 'c9500000-0000-0000-0000-00000000000b';
select is(
  (select photo_url is null and painting_over_photo is null
     from public.recipe_picture_choices
    where user_id = 'b9500000-0000-0000-0000-0000000000b1' and recipe_id = 'f9500000-0000-0000-0000-0000000000a1'),
  true,
  'deleting a photo releases the readers who chose it'
);

-- 5b: so the reader can still write their own row (Back to my style).
select tests.as_user('b9500000-0000-0000-0000-0000000000b1');
select lives_ok(
  $$update public.recipe_picture_choices set style = null
     where user_id = 'b9500000-0000-0000-0000-0000000000b1' and recipe_id = 'f9500000-0000-0000-0000-0000000000a1'$$,
  'a reader can update their row after the photo is gone'
);
reset role;

-- 5: a stale photo_url set directly (trigger bypassed) is not shown, and the
-- owner's painting-or-photo applies again.
update public.recipe_picture_choices set photo_url = 'https://img.test/b.jpg', painting_over_photo = false
 where user_id = 'b9500000-0000-0000-0000-0000000000b1' and recipe_id = 'f9500000-0000-0000-0000-0000000000a1';
select is(
  public.picture_view('f9500000-0000-0000-0000-0000000000a1', 'b9500000-0000-0000-0000-0000000000b1') -> 'photo_url' = 'null'::jsonb
    and public.picture_view('f9500000-0000-0000-0000-0000000000a1', 'b9500000-0000-0000-0000-0000000000b1') ->> 'painting_over_photo' = 'true',
  true,
  'a stale photo is not shown, and the owner''s painting-or-photo applies again'
);

-- 6
select is(
  public.picture_view('f9500000-0000-0000-0000-0000000000a1', 'b9500000-0000-0000-0000-0000000000b1') ->> 'owner_painting_over_photo',
  'true',
  'picture_view names the owner''s painting-or-photo choice'
);

-- 7
select lives_ok(
  $$update public.picture_jobs set status = 'discarded' where id = 'e9500000-0000-0000-0000-0000000000f1'$$,
  'a job may be discarded'
);

-- 8: the photo is back; the computed field gives the reader's own.
insert into public.recipe_images (id, recipe_id, user_id, url, source, sort_order)
values ('c9500000-0000-0000-0000-00000000000b', 'f9500000-0000-0000-0000-0000000000a1', 'a9500000-0000-0000-0000-0000000000a1', 'https://img.test/b.jpg', 'upload', 1);
select tests.as_user('b9500000-0000-0000-0000-0000000000b1');
select is(
  (select public.cover_photo(r) from public.recipes r where r.id = 'f9500000-0000-0000-0000-0000000000a1'),
  'https://img.test/b.jpg',
  'cover_photo is the reader''s own photo'
);
reset role;

select * from finish();
rollback;
