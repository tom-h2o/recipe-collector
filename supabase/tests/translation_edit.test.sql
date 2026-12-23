-- Editing a translation (migration 0099): the owner of the recipe may correct
-- the stored text of a translation; a connected account and a stranger may
-- not, and nobody moves a translation to another recipe or language.

create extension if not exists pgtap with schema extensions;

begin;
select plan(10);

insert into auth.users (id, email, instance_id, aud, role) values
  ('a9900000-0000-0000-0000-0000000000a1', 'owner99@example.com', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('a9900000-0000-0000-0000-0000000000a2', 'linked99@example.com', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('a9900000-0000-0000-0000-0000000000a3', 'stranger99@example.com', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');

insert into public.recipes (id, title, ingredients, instructions, user_id) values
  ('c9900000-0000-0000-0000-000000000001', 'No Butter, No Chicken', '[{"amount":"200 g","name":"tofu"}]'::jsonb, 'Fry.', 'a9900000-0000-0000-0000-0000000000a1'),
  ('c9900000-0000-0000-0000-000000000002', 'Soup', '[{"amount":"1","name":"leek"}]'::jsonb, 'Cook.', 'a9900000-0000-0000-0000-0000000000a1');

insert into public.recipe_translations (recipe_id, language_code, title, description, instructions, ingredients) values
  ('c9900000-0000-0000-0000-000000000001', 'de', 'Kein Butter, kein Huhn', null, 'Braten.', '[{"amount":"200 g","name":"Tofu"}]'::jsonb);

-- owner99 and linked99 are connected; stranger99 is connected to nobody.
insert into public.account_links (requester_id, requester_email, addressee_email, addressee_id, status)
values ('a9900000-0000-0000-0000-0000000000a1', 'owner99@example.com', 'linked99@example.com', 'a9900000-0000-0000-0000-0000000000a2', 'accepted');

-- ── a connected account reads it but cannot change it ──────────────────────
select set_config('request.jwt.claims', '{"sub":"a9900000-0000-0000-0000-0000000000a2","role":"authenticated"}', true);
set local role authenticated;
select is(
  (select count(*)::int from public.recipe_translations where recipe_id = 'c9900000-0000-0000-0000-000000000001'), 1,
  'a connected account reads the translation');
update public.recipe_translations set title = 'Linked was here' where recipe_id = 'c9900000-0000-0000-0000-000000000001';

-- ── a stranger neither reads nor changes it ────────────────────────────────
select set_config('request.jwt.claims', '{"sub":"a9900000-0000-0000-0000-0000000000a3","role":"authenticated"}', true);
update public.recipe_translations set title = 'Stranger was here' where recipe_id = 'c9900000-0000-0000-0000-000000000001';

reset role;
select is(
  (select title from public.recipe_translations where recipe_id = 'c9900000-0000-0000-0000-000000000001'), 'Kein Butter, kein Huhn',
  'neither a connected account nor a stranger changed the title');

-- ── the owner corrects it ──────────────────────────────────────────────────
select set_config('request.jwt.claims', '{"sub":"a9900000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;
select lives_ok(
  $$ update public.recipe_translations
        set title = 'No Butter, No Chicken',
            description = 'Ohne Butter, ohne Huhn.',
            instructions = E'Tofu würfeln.\nBraten.',
            ingredients = '[{"amount":"200 g","name":"Räuchertofu","details":"gewürfelt","group":"Pfanne"}]'::jsonb
      where recipe_id = 'c9900000-0000-0000-0000-000000000001' and language_code = 'de' $$,
  'the owner updates title, description, steps and ingredients');
select is(
  (select title from public.recipe_translations where recipe_id = 'c9900000-0000-0000-0000-000000000001'), 'No Butter, No Chicken',
  'the corrected title is stored');
select is(
  (select ingredients->0->>'group' from public.recipe_translations where recipe_id = 'c9900000-0000-0000-0000-000000000001'), 'Pfanne',
  'an ingredient''s part is stored with it');
select throws_ok(
  $$ update public.recipe_translations set language_code = 'fr' where recipe_id = 'c9900000-0000-0000-0000-000000000001' $$,
  '42501', null, 'the language of a translation cannot be changed');
select throws_ok(
  $$ update public.recipe_translations set recipe_id = 'c9900000-0000-0000-0000-000000000002' where recipe_id = 'c9900000-0000-0000-0000-000000000001' $$,
  '42501', null, 'a translation cannot be moved to another recipe');
select throws_ok(
  $$ update public.recipe_translations set ingredients = '{"name":"tofu"}'::jsonb where recipe_id = 'c9900000-0000-0000-0000-000000000001' $$,
  '23514', null, 'ingredients stay a list');
select throws_ok(
  $$ update public.recipe_translations set title = '  ' where recipe_id = 'c9900000-0000-0000-0000-000000000001' $$,
  '23514', null, 'a translation keeps a title');

reset role;
-- The search text follows the edit (trigger from 0080).
select ok(
  (select translation_search ilike '%Räuchertofu%' from public.recipes where id = 'c9900000-0000-0000-0000-000000000001'),
  'the recipe is found by the corrected words');

select * from finish();
rollback;
