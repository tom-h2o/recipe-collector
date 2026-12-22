-- Scenes, their pictures and each person's choices (migration 0093).
--
-- Which picture a person sees is decided in one place, picture_view(), and
-- reaches the browser as two computed fields on recipes (painting,
-- painting_over_photo) and one RPC (my_picture_view). These cases walk its
-- rules as the owner, as a connected account and as a stranger, with every
-- write made the way the browser makes it: as `authenticated`, through RLS.

create extension if not exists pgtap with schema extensions;
create schema if not exists tests;

begin;
select plan(77);

-- ── Fixtures ────────────────────────────────────────────────────────────────
-- Anna owns the recipes; Ben is connected to her; Cleo is not.
insert into auth.users (id, email, instance_id, aud, role, email_confirmed_at)
values
  ('a9300000-0000-0000-0000-0000000000a1', 'anna93@example.com', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', now()),
  ('b9300000-0000-0000-0000-0000000000b1', 'ben93@example.com',  '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', now()),
  ('c9300000-0000-0000-0000-0000000000c1', 'cleo93@example.com', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', now());

-- The admin's default style, then each person's own (Anna has not chosen).
insert into public.settings (id, sketch_style) values (1, 'cezanne')
on conflict (id) do update set sketch_style = excluded.sketch_style;
insert into public.settings (user_id, sketch_style)
values
  ('a9300000-0000-0000-0000-0000000000a1', null),
  ('b9300000-0000-0000-0000-0000000000b1', 'cubism'),
  ('c9300000-0000-0000-0000-0000000000c1', null);

-- RA has a photo of the dish (so a painting shows only when someone chooses
-- it) and a public link; RA2 has a photo and a scene nobody chose.
insert into public.recipes (id, title, ingredients, instructions, user_id, image_url, cover_shows_dish, public_share_token)
values
  ('f9300000-0000-0000-0000-0000000000a1', 'Anna banana bread', '[{"amount":"3","name":"bananas"}]'::jsonb, 'bake', 'a9300000-0000-0000-0000-0000000000a1', 'https://img.test/anna-photo.jpg', true, '93939393-9393-9393-9393-939393939393'),
  ('f9300000-0000-0000-0000-0000000000a2', 'Anna soup',         '[{"amount":"1","name":"leek"}]'::jsonb,    'stir', 'a9300000-0000-0000-0000-0000000000a1', 'https://img.test/anna-soup.jpg',  true, null),
  ('f9300000-0000-0000-0000-0000000000b1', 'Ben chili',         '[{"amount":"1","name":"beans"}]'::jsonb,   'cook', 'b9300000-0000-0000-0000-0000000000b1', null, null, null),
  ('f9300000-0000-0000-0000-0000000000c1', 'Cleo cake',         '[{"amount":"1","name":"sugar"}]'::jsonb,   'mix',  'c9300000-0000-0000-0000-0000000000c1', null, null, null);

insert into public.account_links (id, requester_id, requester_email, addressee_email, addressee_id, status, accepted_at)
values ('e9300000-0000-0000-0000-00000000a1b1', 'a9300000-0000-0000-0000-0000000000a1', 'anna93@example.com',
        'ben93@example.com', 'b9300000-0000-0000-0000-0000000000b1', 'accepted', now());

-- S4 oldest, S1 newer, S2 newest but empty. S3 (made by Ben) comes later.
insert into public.recipe_scenes (id, recipe_id, scene, title_en, title_de, kind, created_at, created_by)
values
  ('d9300000-0000-0000-0000-000000000004', 'f9300000-0000-0000-0000-0000000000a1', 'On a windowsill.', 'On the windowsill', 'Auf der Fensterbank', 'scene', '2026-12-01 10:00+00', 'a9300000-0000-0000-0000-0000000000a1'),
  ('d9300000-0000-0000-0000-000000000001', 'f9300000-0000-0000-0000-0000000000a1', 'Just cut.',        'Just cut',          'Frisch angeschnitten', 'scene', '2026-12-03 10:00+00', 'a9300000-0000-0000-0000-0000000000a1'),
  ('d9300000-0000-0000-0000-000000000002', 'f9300000-0000-0000-0000-0000000000a1', 'From above.',      'From above',        'Von oben',             'scene', '2026-12-05 10:00+00', null),
  ('d9300000-0000-0000-0000-000000000005', 'f9300000-0000-0000-0000-0000000000a2', 'In a pot.',        'In the pot',        'Im Topf',              'scene', '2026-12-01 10:00+00', 'a9300000-0000-0000-0000-0000000000a1'),
  ('d9300000-0000-0000-0000-00000000000b', 'f9300000-0000-0000-0000-0000000000b1', 'On a stove.',      'On the stove',      'Auf dem Herd',         'scene', '2026-12-01 10:00+00', 'b9300000-0000-0000-0000-0000000000b1'),
  ('d9300000-0000-0000-0000-00000000000c', 'f9300000-0000-0000-0000-0000000000c1', 'On a plate.',      'On a plate',        'Auf dem Teller',       'scene', '2026-12-01 10:00+00', 'c9300000-0000-0000-0000-0000000000c1');

insert into public.scene_pictures (id, scene_id, style, variant, url, created_at)
values
  -- S1: one of each, two of pop.
  ('e9300000-0000-0000-0000-000000000011', 'd9300000-0000-0000-0000-000000000001', 'cezanne', null,            'https://img.test/s1-cezanne.png', '2026-12-03 10:01+00'),
  ('e9300000-0000-0000-0000-000000000012', 'd9300000-0000-0000-0000-000000000001', 'pop',     'frosting',      'https://img.test/s1-pop-1.png',   '2026-12-03 10:02+00'),
  ('e9300000-0000-0000-0000-000000000013', 'd9300000-0000-0000-0000-000000000001', 'pop',     'screen-print',  'https://img.test/s1-pop-2.png',   '2026-12-03 10:03+00'),
  ('e9300000-0000-0000-0000-000000000014', 'd9300000-0000-0000-0000-000000000001', 'baroque', null,            'https://img.test/s1-baroque.png', '2026-12-03 10:04+00'),
  ('e9300000-0000-0000-0000-000000000015', 'd9300000-0000-0000-0000-000000000001', 'cubism',  null,            'https://img.test/s1-cubism.png',  '2026-12-03 10:05+00'),
  -- S4: only baroque (the older) and cezanne, for the gap rule.
  ('e9300000-0000-0000-0000-000000000041', 'd9300000-0000-0000-0000-000000000004', 'baroque', null,            'https://img.test/s4-baroque.png', '2026-12-01 10:01+00'),
  ('e9300000-0000-0000-0000-000000000042', 'd9300000-0000-0000-0000-000000000004', 'cezanne', null,            'https://img.test/s4-cezanne.png', '2026-12-01 10:02+00'),
  ('e9300000-0000-0000-0000-000000000051', 'd9300000-0000-0000-0000-000000000005', 'cezanne', null,            'https://img.test/s5-cezanne.png', '2026-12-01 10:01+00'),
  ('e9300000-0000-0000-0000-0000000000b1', 'd9300000-0000-0000-0000-00000000000b', 'cezanne', null,            'https://img.test/sb-cezanne.png', '2026-12-01 10:01+00'),
  ('e9300000-0000-0000-0000-0000000000c1', 'd9300000-0000-0000-0000-00000000000c', 'cezanne', null,            'https://img.test/sc-cezanne.png', '2026-12-01 10:01+00');

insert into public.picture_jobs (id, scene_id, style, prompt)
values ('e9300000-0000-0000-0000-0000000000f1', 'd9300000-0000-0000-0000-000000000001', 'modern', 'A modern picture.');

/** Impersonate a signed-in user, the way PostgREST does per request. */
create or replace function tests.as_user(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;

-- ── The owner, before anyone chooses ────────────────────────────────────────
select tests.as_user('a9300000-0000-0000-0000-0000000000a1');

select is(
  (select public.painting(r) from public.recipes r where r.id = 'f9300000-0000-0000-0000-0000000000a1'),
  'https://img.test/s1-cezanne.png',
  'the owner with no style of their own sees the default scene in the admin''s style'
);

select is(
  public.my_picture_view('f9300000-0000-0000-0000-0000000000a1') ->> 'scene_id',
  'd9300000-0000-0000-0000-000000000001',
  'a newer scene with no picture is never the default'
);

select is(
  (select array_agg(k order by k collate "C") from jsonb_object_keys(public.my_picture_view('f9300000-0000-0000-0000-0000000000a1')) k),
  array['own_style', 'owner_painting_over_photo', 'painting_over_photo', 'photo_url', 'picture_id', 'random_style',
        'recipe_style', 'scene_id', 'shown', 'style', 'url', 'variant', 'wanted_style'],
  'the view carries exactly the keys the app reads'
);
reset role;

-- Ben paints a newer scene of Anna's recipe: it is not Anna's by itself.
insert into public.recipe_scenes (id, recipe_id, scene, title_en, title_de, kind, created_at, created_by)
values ('d9300000-0000-0000-0000-000000000003', 'f9300000-0000-0000-0000-0000000000a1', 'In a basket.', 'In a basket', 'Im Korb', 'scene',
        '2026-12-07 10:00+00', 'b9300000-0000-0000-0000-0000000000b1');
insert into public.scene_pictures (id, scene_id, style, url, created_at, created_by)
values ('e9300000-0000-0000-0000-000000000031', 'd9300000-0000-0000-0000-000000000003', 'cubism', 'https://img.test/s3-cubism.png',
        '2026-12-07 10:01+00', 'b9300000-0000-0000-0000-0000000000b1');

select tests.as_user('a9300000-0000-0000-0000-0000000000a1');
select is(
  public.my_picture_view('f9300000-0000-0000-0000-0000000000a1') ->> 'scene_id',
  'd9300000-0000-0000-0000-000000000001',
  'a scene made by someone else is never the owner''s default'
);
reset role;

update public.settings set sketch_style = 'pop' where user_id = 'a9300000-0000-0000-0000-0000000000a1';
select tests.as_user('a9300000-0000-0000-0000-0000000000a1');
select is(
  (select public.painting(r) from public.recipes r where r.id = 'f9300000-0000-0000-0000-0000000000a1'),
  'https://img.test/s1-pop-1.png',
  'with pop as their own style the owner sees the oldest pop picture'
);

select lives_ok(
  $$ insert into public.scene_picture_choices (user_id, scene_id, style, picture_id)
     values ('a9300000-0000-0000-0000-0000000000a1', 'd9300000-0000-0000-0000-000000000001', 'pop', 'e9300000-0000-0000-0000-000000000013') $$,
  'the owner may choose another pop picture'
);
select is(
  (select public.painting(r) from public.recipes r where r.id = 'f9300000-0000-0000-0000-0000000000a1'),
  'https://img.test/s1-pop-2.png',
  'and then sees the one chosen'
);
select is(
  public.my_picture_view('f9300000-0000-0000-0000-0000000000a1') -> 'shown',
  jsonb_build_object(
    'cezanne', 'e9300000-0000-0000-0000-000000000011',
    'pop',     'e9300000-0000-0000-0000-000000000013',
    'baroque', 'e9300000-0000-0000-0000-000000000014',
    'cubism',  'e9300000-0000-0000-0000-000000000015'),
  'shown names the picture of every style the scene has'
);
select is(
  (select v ->> 'variant' from public.my_picture_view('f9300000-0000-0000-0000-0000000000a1') v),
  'screen-print',
  'and the variant of the one seen'
);
reset role;

-- ── A connected account ─────────────────────────────────────────────────────
select tests.as_user('b9300000-0000-0000-0000-0000000000b1');
select is(
  (select public.painting(r) from public.recipes r where r.id = 'f9300000-0000-0000-0000-0000000000a1'),
  'https://img.test/s1-cubism.png',
  'a connected account sees the owner''s recipe in their own style'
);
select is(
  public.my_picture_view('f9300000-0000-0000-0000-0000000000a1') -> 'shown' ->> 'pop',
  'e9300000-0000-0000-0000-000000000013',
  'and of each style the picture the owner chose'
);
reset role;

select tests.as_user('a9300000-0000-0000-0000-0000000000a1');
insert into public.recipe_picture_choices (user_id, recipe_id, scene_id)
values ('a9300000-0000-0000-0000-0000000000a1', 'f9300000-0000-0000-0000-0000000000a1', 'd9300000-0000-0000-0000-000000000004');
reset role;

select tests.as_user('b9300000-0000-0000-0000-0000000000b1');
select is(
  public.my_picture_view('f9300000-0000-0000-0000-0000000000a1') ->> 'scene_id',
  'd9300000-0000-0000-0000-000000000004',
  'with no choice of their own, a connected account sees the scene the owner chose'
);

select lives_ok(
  $$ insert into public.recipe_picture_choices (user_id, recipe_id, scene_id)
     values ('b9300000-0000-0000-0000-0000000000b1', 'f9300000-0000-0000-0000-0000000000a1', 'd9300000-0000-0000-0000-000000000001') $$,
  'a connected account may choose a scene of the owner''s recipe for themselves'
);
select is(
  public.my_picture_view('f9300000-0000-0000-0000-0000000000a1') ->> 'scene_id',
  'd9300000-0000-0000-0000-000000000001',
  'and then sees that scene'
);
reset role;

select tests.as_user('a9300000-0000-0000-0000-0000000000a1');
select is(
  public.my_picture_view('f9300000-0000-0000-0000-0000000000a1') ->> 'scene_id',
  'd9300000-0000-0000-0000-000000000004',
  'while the owner still sees their own'
);
reset role;

-- ── A style the scene does not have (the gap rule) ──────────────────────────
select tests.as_user('b9300000-0000-0000-0000-0000000000b1');
select lives_ok(
  $$ update public.recipe_picture_choices set scene_id = null, style = 'modern'
      where user_id = 'b9300000-0000-0000-0000-0000000000b1'
        and recipe_id = 'f9300000-0000-0000-0000-0000000000a1' $$,
  'a connected account may change their own choice'
);
reset role;

-- The scene has baroque and cezanne. With the admin on baroque and the owner
-- on cezanne, the admin's default comes first.
update public.settings set sketch_style = 'baroque' where id = 1;
update public.settings set sketch_style = 'cezanne' where user_id = 'a9300000-0000-0000-0000-0000000000a1';
select tests.as_user('b9300000-0000-0000-0000-0000000000b1');
select is(
  (select (v ->> 'recipe_style') || '/' || (v ->> 'wanted_style') || '/' || (v ->> 'style')
     from public.my_picture_view('f9300000-0000-0000-0000-0000000000a1') v),
  'modern/modern/baroque',
  'gap: a style the scene lacks is shown in the admin''s default style'
);
reset role;

update public.settings set sketch_style = 'impressionism' where id = 1;
select tests.as_user('b9300000-0000-0000-0000-0000000000b1');
select is(
  public.my_picture_view('f9300000-0000-0000-0000-0000000000a1') ->> 'url',
  'https://img.test/s4-cezanne.png',
  'gap: without the admin''s style either, in the owner''s style'
);
reset role;

update public.settings set sketch_style = 'pop' where user_id = 'a9300000-0000-0000-0000-0000000000a1';
select tests.as_user('b9300000-0000-0000-0000-0000000000b1');
select is(
  public.my_picture_view('f9300000-0000-0000-0000-0000000000a1') ->> 'url',
  'https://img.test/s4-baroque.png',
  'gap: without the owner''s style either, in the style of the scene''s oldest picture'
);
reset role;

update public.settings set sketch_style = 'cezanne' where id = 1;
update public.settings set sketch_style = 'cezanne' where user_id = 'a9300000-0000-0000-0000-0000000000a1';

select tests.as_user('a9300000-0000-0000-0000-0000000000a1');
select is(
  public.my_picture_view('f9300000-0000-0000-0000-0000000000a1') ->> 'own_style',
  'cezanne',
  'a person''s own style is the one on their own settings row'
);
reset role;

-- ── Painting or photo ───────────────────────────────────────────────────────
select tests.as_user('b9300000-0000-0000-0000-0000000000b1');
delete from public.recipe_picture_choices
 where user_id = 'b9300000-0000-0000-0000-0000000000b1' and recipe_id = 'f9300000-0000-0000-0000-0000000000a1';
reset role;
select tests.as_user('a9300000-0000-0000-0000-0000000000a1');
update public.recipe_picture_choices set painting_over_photo = true
 where user_id = 'a9300000-0000-0000-0000-0000000000a1' and recipe_id = 'f9300000-0000-0000-0000-0000000000a1';
reset role;

select tests.as_user('b9300000-0000-0000-0000-0000000000b1');
select is(
  (select public.painting_over_photo(r) from public.recipes r where r.id = 'f9300000-0000-0000-0000-0000000000a1'),
  true,
  'the owner''s choice of the painting over the photo reaches a connected account with none of their own'
);
insert into public.recipe_picture_choices (user_id, recipe_id, painting_over_photo)
values ('b9300000-0000-0000-0000-0000000000b1', 'f9300000-0000-0000-0000-0000000000a1', false);
select is(
  (select public.painting_over_photo(r) from public.recipes r where r.id = 'f9300000-0000-0000-0000-0000000000a1'),
  false,
  'until they choose the photo for themselves'
);
reset role;

select tests.as_user('a9300000-0000-0000-0000-0000000000a1');
select is(
  (select public.painting_over_photo(r) from public.recipes r where r.id = 'f9300000-0000-0000-0000-0000000000a1'),
  true,
  'which leaves the owner''s choice as it was'
);
reset role;

-- ── What a connected account may write ──────────────────────────────────────
select tests.as_user('b9300000-0000-0000-0000-0000000000b1');
select throws_ok(
  $$ insert into public.recipe_picture_choices (user_id, recipe_id, style)
     values ('b9300000-0000-0000-0000-0000000000b1', 'f9300000-0000-0000-0000-0000000000c1', 'pop') $$,
  '42501', null,
  'no choice for a recipe one cannot see'
);
select throws_ok(
  $$ insert into public.recipe_picture_choices (user_id, recipe_id, style)
     values ('a9300000-0000-0000-0000-0000000000a1', 'f9300000-0000-0000-0000-0000000000a2', 'pop') $$,
  '42501', null,
  'no choice in somebody else''s name'
);
select throws_ok(
  $$ update public.recipe_picture_choices set user_id = 'a9300000-0000-0000-0000-0000000000a1'
      where user_id = 'b9300000-0000-0000-0000-0000000000b1' $$,
  '42501', null,
  'nor handing one''s own choice to somebody else'
);
select throws_ok(
  $$ update public.recipe_picture_choices set scene_id = 'd9300000-0000-0000-0000-00000000000b'
      where user_id = 'b9300000-0000-0000-0000-0000000000b1'
        and recipe_id = 'f9300000-0000-0000-0000-0000000000a1' $$,
  '42501', null,
  'nor a scene of another recipe'
);
update public.recipe_picture_choices set painting_over_photo = false
 where user_id = 'a9300000-0000-0000-0000-0000000000a1';
select throws_ok(
  $$ update public.recipe_picture_choices set style = repeat('x', 41)
      where user_id = 'b9300000-0000-0000-0000-0000000000b1' $$,
  '23514', null,
  'a style for one recipe is a short id, not any text'
);
select throws_ok(
  $$ insert into public.scene_picture_choices (user_id, scene_id, style, picture_id)
     values ('b9300000-0000-0000-0000-0000000000b1', 'd9300000-0000-0000-0000-000000000001', 'pop', 'e9300000-0000-0000-0000-000000000041') $$,
  '42501', null,
  'nor a picture of another scene'
);
select throws_ok(
  $$ insert into public.scene_picture_choices (user_id, scene_id, style, picture_id)
     values ('b9300000-0000-0000-0000-0000000000b1', 'd9300000-0000-0000-0000-000000000001', 'cubism', 'e9300000-0000-0000-0000-000000000012') $$,
  '42501', null,
  'nor a picture of another style'
);
select lives_ok(
  $$ insert into public.scene_picture_choices (user_id, scene_id, style, picture_id)
     values ('b9300000-0000-0000-0000-0000000000b1', 'd9300000-0000-0000-0000-000000000001', 'pop', 'e9300000-0000-0000-0000-000000000012') $$,
  'a connected account may choose a picture of the owner''s scene for themselves'
);
select throws_ok(
  $$ insert into public.recipe_scenes (recipe_id, title_en, title_de)
     values ('f9300000-0000-0000-0000-0000000000a1', 'Mine', 'Meins') $$,
  '42501', null,
  'scenes are written by the server only'
);
select throws_ok(
  $$ insert into public.scene_pictures (scene_id, style, url)
     values ('d9300000-0000-0000-0000-000000000001', 'pop', 'https://evil.test/x.png') $$,
  '42501', null,
  'pictures are written by the server only'
);
select throws_ok(
  $$ insert into public.picture_jobs (scene_id, style, prompt)
     values ('d9300000-0000-0000-0000-000000000001', 'pop', 'anything') $$,
  '42501', null,
  'jobs are written by the server only'
);
select is(
  (select count(*)::int from public.picture_jobs where scene_id = 'd9300000-0000-0000-0000-000000000001'),
  1,
  'a connected account reads the jobs of the owner''s scenes'
);
reset role;

select is(
  (select painting_over_photo from public.recipe_picture_choices
    where user_id = 'a9300000-0000-0000-0000-0000000000a1' and recipe_id = 'f9300000-0000-0000-0000-0000000000a1'),
  true,
  'nor can a connected account change the owner''s choice'
);

-- ── Somebody who is not connected ───────────────────────────────────────────
-- A choice row pointing at another recipe's scene cannot come from the
-- browser (above); written by mistake on the server, it is ignored.
insert into public.recipe_picture_choices (user_id, recipe_id, scene_id)
values ('c9300000-0000-0000-0000-0000000000c1', 'f9300000-0000-0000-0000-0000000000c1', 'd9300000-0000-0000-0000-000000000001');

select tests.as_user('c9300000-0000-0000-0000-0000000000c1');
select is(
  public.painting(jsonb_populate_record(null::public.recipes,
    '{"id":"f9300000-0000-0000-0000-0000000000a1","user_id":"c9300000-0000-0000-0000-0000000000c1"}')),
  null,
  'a stranger gets no painting, even for a recipe row made up with themselves as owner'
);
select is(
  public.painting_over_photo(jsonb_populate_record(null::public.recipes,
    '{"id":"f9300000-0000-0000-0000-0000000000a1","user_id":"c9300000-0000-0000-0000-0000000000c1"}')),
  null,
  'nor the choice between painting and photo'
);
select is(
  public.my_picture_view('f9300000-0000-0000-0000-0000000000a1'),
  null,
  'nor the overview'
);
select is(
  (select count(*)::int from public.recipe_scenes where recipe_id = 'f9300000-0000-0000-0000-0000000000a1'),
  0,
  'a stranger cannot read the scenes'
);
select is(
  (select count(*)::int from public.scene_pictures where scene_id = 'd9300000-0000-0000-0000-000000000001'),
  0,
  'nor their pictures'
);
select is(
  (select count(*)::int from public.picture_jobs),
  0,
  'nor the jobs'
);
select is(
  (select count(*)::int from public.recipe_picture_choices where user_id <> 'c9300000-0000-0000-0000-0000000000c1')
  + (select count(*)::int from public.scene_picture_choices where user_id <> 'c9300000-0000-0000-0000-0000000000c1'),
  0,
  'nor anybody else''s choices'
);
select is(
  (select public.painting(r) from public.recipes r where r.id = 'f9300000-0000-0000-0000-0000000000c1'),
  'https://img.test/sc-cezanne.png',
  'a chosen scene of another recipe is ignored'
);
reset role;

-- ── Who may call what ───────────────────────────────────────────────────────
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;
select is(
  (select public.painting(r) from public.recipes r where r.id = 'f9300000-0000-0000-0000-0000000000a1'),
  'https://img.test/s4-cezanne.png',
  'with the service key the computed field gives the owner''s view'
);
reset role;

-- Checked as privileges, like rls.test.sql does: Supabase grants EXECUTE to
-- anon and authenticated by default, so these fail if a revoke is dropped.
-- (Calling a function without EXECUTE crashes the Postgres of some local
-- images instead of raising 42501, so no case calls one.)
select ok(
  not has_function_privilege('anon', 'public.picture_view(uuid, uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.picture_view(uuid, uuid)', 'execute')
  and has_function_privilege('service_role', 'public.picture_view(uuid, uuid)', 'execute'),
  'picture_view answers for any person, so only the server may call it'
);
select ok(
  not has_function_privilege('anon', 'public.pictures_in_use(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.pictures_in_use(uuid)', 'execute')
  and has_function_privilege('service_role', 'public.pictures_in_use(uuid)', 'execute'),
  'pictures_in_use is the server''s'
);
select ok(
  not has_function_privilege('anon', 'public.painting(public.recipes)', 'execute')
  and not has_function_privilege('anon', 'public.painting_over_photo(public.recipes)', 'execute')
  and has_function_privilege('authenticated', 'public.painting(public.recipes)', 'execute')
  and has_function_privilege('authenticated', 'public.painting_over_photo(public.recipes)', 'execute')
  and has_function_privilege('service_role', 'public.painting(public.recipes)', 'execute')
  and has_function_privilege('service_role', 'public.painting_over_photo(public.recipes)', 'execute'),
  'the computed fields are for signed-in people and the server, not anon'
);
select ok(
  not has_function_privilege('anon', 'public.my_picture_view(uuid)', 'execute')
  and has_function_privilege('authenticated', 'public.my_picture_view(uuid)', 'execute')
  and not has_function_privilege('anon', 'public.picture_viewer(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.picture_viewer(uuid)', 'execute'),
  'the overview is for signed-in people, and the visibility helper for nobody'
);

-- ── What is in use, so the owner may not delete it ──────────────────────────
-- Anna sees S4 and the painting. Ben now sees S1 and, with no choice of his
-- own between painting and photo, follows Anna's: the painting.
update public.recipe_picture_choices
   set scene_id = 'd9300000-0000-0000-0000-000000000001', painting_over_photo = null
 where user_id = 'b9300000-0000-0000-0000-0000000000b1' and recipe_id = 'f9300000-0000-0000-0000-0000000000a1';

select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;
select is(
  (select array_agg(distinct scene_id order by scene_id) from public.pictures_in_use('f9300000-0000-0000-0000-0000000000a1')),
  array['d9300000-0000-0000-0000-000000000001', 'd9300000-0000-0000-0000-000000000004']::uuid[],
  'the scenes in use are the owner''s and the one a connected account chose'
);
select is(
  (select array_agg(picture_id order by picture_id) from public.pictures_in_use('f9300000-0000-0000-0000-0000000000a1')
    where scene_id = 'd9300000-0000-0000-0000-000000000001'),
  array['e9300000-0000-0000-0000-000000000011', 'e9300000-0000-0000-0000-000000000012',
        'e9300000-0000-0000-0000-000000000014', 'e9300000-0000-0000-0000-000000000015']::uuid[],
  'and of each style the picture that person sees, not the others'
);
select is(
  (select count(*)::int from public.pictures_in_use('f9300000-0000-0000-0000-0000000000a2')),
  0,
  'a scene behind a photo nobody chose to replace is not in use'
);
reset role;

update public.recipe_picture_choices set painting_over_photo = false
 where user_id = 'b9300000-0000-0000-0000-0000000000b1' and recipe_id = 'f9300000-0000-0000-0000-0000000000a1';
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;
select is(
  (select array_agg(distinct scene_id order by scene_id) from public.pictures_in_use('f9300000-0000-0000-0000-0000000000a1')),
  array['d9300000-0000-0000-0000-000000000004']::uuid[],
  'a person who sees the photo uses none of the scenes'
);
reset role;

-- ── The public link ─────────────────────────────────────────────────────────
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
select is(
  (select sketch_url from public.get_shared_recipe('93939393-9393-9393-9393-939393939393')),
  'https://img.test/s4-cezanne.png',
  'the public link shows the owner''s picture'
);
select is(
  (select cover_shows_dish from public.get_shared_recipe('93939393-9393-9393-9393-939393939393')),
  false,
  'and, as the owner chose the painting over the photo, says the photo is not the dish'
);
reset role;

update public.recipe_picture_choices set painting_over_photo = null
 where user_id = 'a9300000-0000-0000-0000-0000000000a1' and recipe_id = 'f9300000-0000-0000-0000-0000000000a1';
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
select is(
  (select cover_shows_dish from public.get_shared_recipe('93939393-9393-9393-9393-939393939393')),
  true,
  'without that choice the photo is shown as before'
);
reset role;

-- An explicit choice of the photo wins over a cover the check marked as not
-- the dish: the link must show the photo as the app does.
update public.recipes set cover_shows_dish = false where id = 'f9300000-0000-0000-0000-0000000000a1';
update public.recipe_picture_choices set painting_over_photo = false
 where user_id = 'a9300000-0000-0000-0000-0000000000a1' and recipe_id = 'f9300000-0000-0000-0000-0000000000a1';
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
select is(
  (select cover_shows_dish from public.get_shared_recipe('93939393-9393-9393-9393-939393939393')),
  true,
  'an explicit choice of the photo says the photo is the dish, whatever the cover check found'
);
reset role;
update public.recipes set cover_shows_dish = true where id = 'f9300000-0000-0000-0000-0000000000a1';
update public.recipe_picture_choices set painting_over_photo = null
 where user_id = 'a9300000-0000-0000-0000-0000000000a1' and recipe_id = 'f9300000-0000-0000-0000-0000000000a1';

-- ── A connection that ends ──────────────────────────────────────────────────
select tests.as_user('a9300000-0000-0000-0000-0000000000a1');
insert into public.recipe_picture_choices (user_id, recipe_id, scene_id)
values ('a9300000-0000-0000-0000-0000000000a1', 'f9300000-0000-0000-0000-0000000000b1', 'd9300000-0000-0000-0000-00000000000b');
insert into public.scene_picture_choices (user_id, scene_id, style, picture_id)
values ('a9300000-0000-0000-0000-0000000000a1', 'd9300000-0000-0000-0000-00000000000b', 'cezanne', 'e9300000-0000-0000-0000-0000000000b1');
reset role;

-- A second link the other way round: the two stay connected through it.
insert into public.account_links (id, requester_id, requester_email, addressee_email, addressee_id, status, accepted_at)
values ('e9300000-0000-0000-0000-00000000b1a1', 'b9300000-0000-0000-0000-0000000000b1', 'ben93@example.com',
        'anna93@example.com', 'a9300000-0000-0000-0000-0000000000a1', 'accepted', now());

select tests.as_user('b9300000-0000-0000-0000-0000000000b1');
delete from public.account_links where id = 'e9300000-0000-0000-0000-00000000b1a1';
reset role;
select is(
  (select count(*)::int from public.recipe_picture_choices where user_id = 'b9300000-0000-0000-0000-0000000000b1'),
  1,
  'ending one of two links between the same people keeps the choices'
);

select tests.as_user('b9300000-0000-0000-0000-0000000000b1');
delete from public.account_links where id = 'e9300000-0000-0000-0000-00000000a1b1';
reset role;

select is(
  (select count(*)::int from public.recipe_picture_choices where user_id = 'b9300000-0000-0000-0000-0000000000b1')
  + (select count(*)::int from public.scene_picture_choices where user_id = 'b9300000-0000-0000-0000-0000000000b1'),
  0,
  'when a connection ends, the other side''s choices for the owner''s recipes go'
);
select is(
  (select count(*)::int from public.recipe_picture_choices
    where user_id = 'a9300000-0000-0000-0000-0000000000a1' and recipe_id = 'f9300000-0000-0000-0000-0000000000b1')
  + (select count(*)::int from public.scene_picture_choices
    where user_id = 'a9300000-0000-0000-0000-0000000000a1' and scene_id = 'd9300000-0000-0000-0000-00000000000b'),
  0,
  'and so do the owner''s for theirs, whoever ended it'
);
select is(
  (select count(*)::int from public.recipe_picture_choices where user_id = 'a9300000-0000-0000-0000-0000000000a1')
  + (select count(*)::int from public.scene_picture_choices where user_id = 'a9300000-0000-0000-0000-0000000000a1'),
  2,
  'while each person''s choices for their own recipes stay'
);
select is(
  (select count(*)::int from public.recipe_scenes where recipe_id = 'f9300000-0000-0000-0000-0000000000a1'),
  4,
  'and every scene stays, the one the other side painted too'
);

select tests.as_user('b9300000-0000-0000-0000-0000000000b1');
select is(
  (select count(*)::int from public.recipe_scenes where recipe_id = 'f9300000-0000-0000-0000-0000000000a1'),
  0,
  'though the other side can no longer read them'
);
reset role;

-- ── An account that is deleted ──────────────────────────────────────────────
-- Ben painted the newest scene of Anna's recipe (S3). Deleting his account
-- must not make it Anna's: a null created_by would count as hers. Anna has
-- no scene choice, so she sees the default.
update public.recipe_picture_choices set scene_id = null
 where user_id = 'a9300000-0000-0000-0000-0000000000a1' and recipe_id = 'f9300000-0000-0000-0000-0000000000a1';
delete from public.recipes where user_id = 'b9300000-0000-0000-0000-0000000000b1';
delete from public.settings where user_id = 'b9300000-0000-0000-0000-0000000000b1';
delete from auth.users where id = 'b9300000-0000-0000-0000-0000000000b1';

select tests.as_user('a9300000-0000-0000-0000-0000000000a1');
select is(
  (select public.painting(r) from public.recipes r where r.id = 'f9300000-0000-0000-0000-0000000000a1'),
  'https://img.test/s1-cezanne.png',
  'a scene painted by an account deleted since does not become the owner''s default'
);
reset role;

-- ── Today's drawings become earlier scenes ──────────────────────────────────
-- RD: two drawings in the gallery (marker, cezanne), sketch_url the cezanne
-- one, a photo, and the cezanne drawing as the cover. RO: a drawing and
-- nothing else, shown as the cover.
insert into public.recipes (id, title, ingredients, instructions, user_id, image_url, sketch_url, created_at)
values
  ('f9300000-0000-0000-0000-0000000000d1', 'Anna drawn bread', '[{"amount":"1","name":"flour"}]'::jsonb, 'bake', 'a9300000-0000-0000-0000-0000000000a1',
   'https://x.test/storage/v1/object/public/recipe-images/sketches/f9300000-0000-0000-0000-0000000000d1-cezanne-bbbbbbbb.png',
   'https://x.test/storage/v1/object/public/recipe-images/sketches/f9300000-0000-0000-0000-0000000000d1-cezanne-bbbbbbbb.png',
   '2026-11-01 10:00+00'),
  ('f9300000-0000-0000-0000-0000000000d2', 'Anna only drawn', '[{"amount":"1","name":"salt"}]'::jsonb, 'stir', 'a9300000-0000-0000-0000-0000000000a1',
   'https://x.test/storage/v1/object/public/recipe-images/sketches/f9300000-0000-0000-0000-0000000000d2-marker-cccccccc.png',
   'https://x.test/storage/v1/object/public/recipe-images/sketches/f9300000-0000-0000-0000-0000000000d2-marker-cccccccc.png',
   '2026-11-01 10:00+00');

insert into public.recipe_images (recipe_id, user_id, url, storage_path, source, sort_order, created_at)
values
  ('f9300000-0000-0000-0000-0000000000d1', 'a9300000-0000-0000-0000-0000000000a1',
   'https://x.test/storage/v1/object/public/recipe-images/sketches/f9300000-0000-0000-0000-0000000000d1-marker-aaaaaaaa.png',
   'sketches/f9300000-0000-0000-0000-0000000000d1-marker-aaaaaaaa.png', 'sketch', 0, '2026-11-10 10:00+00'),
  ('f9300000-0000-0000-0000-0000000000d1', 'a9300000-0000-0000-0000-0000000000a1',
   'https://x.test/storage/v1/object/public/recipe-images/sketches/f9300000-0000-0000-0000-0000000000d1-cezanne-bbbbbbbb.png',
   'sketches/f9300000-0000-0000-0000-0000000000d1-cezanne-bbbbbbbb.png', 'sketch', 1, '2026-11-05 10:00+00'),
  ('f9300000-0000-0000-0000-0000000000d1', 'a9300000-0000-0000-0000-0000000000a1',
   'https://img.test/d1-photo.jpg', null, 'upload', 2, '2026-11-01 10:00+00');

create temp table drawing_urls on commit drop as
  select url from public.recipe_images where source = 'sketch'
  union
  select sketch_url from public.recipes where sketch_url is not null;

create temp table first_run on commit drop as
  select public.scenes_from_drawings() as made;

select ok((select made >= 3 from first_run), 'the first run makes a scene for each drawing (3 here at least)');

select is(
  (select count(*)::int from public.recipe_scenes where recipe_id = 'f9300000-0000-0000-0000-0000000000d1' and kind = 'legacy' and title_en = 'Earlier picture' and title_de = 'Früheres Bild' and scene = '' and created_by is null),
  2, 'two legacy scenes for the recipe with two drawings');

select is(
  (select array_agg(p.style order by p.style)
     from public.scene_pictures p join public.recipe_scenes s on s.id = p.scene_id
    where s.recipe_id = 'f9300000-0000-0000-0000-0000000000d1'),
  array['cezanne', 'marker'], 'the style comes from the file name');

select is(
  (select p.storage_path from public.scene_pictures p
    where p.url like '%d1-marker-aaaaaaaa.png'),
  'sketches/f9300000-0000-0000-0000-0000000000d1-marker-aaaaaaaa.png', 'the storage path is kept');

select is(
  (select count(*)::int from public.recipe_images where source = 'sketch'),
  0, 'no sketch row is left in the gallery');

select is(
  (select count(*)::int from drawing_urls d where not exists (select 1 from public.scene_pictures p where p.url = d.url)),
  0, 'no drawing is lost: every url from before is a scene picture');

select is(
  (select image_url from public.recipes where id = 'f9300000-0000-0000-0000-0000000000d1'),
  'https://img.test/d1-photo.jpg', 'a drawing that was the cover gives way to the first photo');

select tests.as_user('a9300000-0000-0000-0000-0000000000a1');
select is(
  (select public.painting_over_photo(r) from public.recipes r where r.id = 'f9300000-0000-0000-0000-0000000000d1'),
  true, 'the owner keeps seeing the painting over the photo');
select is(
  (select public.painting(r) from public.recipes r where r.id = 'f9300000-0000-0000-0000-0000000000d1'),
  'https://x.test/storage/v1/object/public/recipe-images/sketches/f9300000-0000-0000-0000-0000000000d1-cezanne-bbbbbbbb.png',
  'the scene holding sketch_url is the default, though its gallery row was older than the marker one''s');
reset role;

select is(
  (select image_url from public.recipes where id = 'f9300000-0000-0000-0000-0000000000d2'),
  null, 'a recipe whose only picture was a drawing has no cover afterwards');

select is(public.scenes_from_drawings(), 0, 'a second run makes nothing');

select ok(
  has_function_privilege('service_role', 'public.scenes_from_drawings()', 'execute')
  and not has_function_privilege('authenticated', 'public.scenes_from_drawings()', 'execute')
  and not has_function_privilege('anon', 'public.scenes_from_drawings()', 'execute'),
  'only the service role may run it');

-- ── Row 1 ───────────────────────────────────────────────────────────────────
-- 0093 gave them Sonnet 5.5 and Opus 5.5; 0098 moved both to 5.6.
select is(
  (select (task_models ->> 'scene') || ' ' || (task_models ->> 'surprise') from public.settings where id = 1),
  'claude-sonnet-5-6 claude-opus-5-6',
  'the two new tasks have their models on the global row'
);

select * from finish();
rollback;
