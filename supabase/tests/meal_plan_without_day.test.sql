-- A dish planned without a day (migration 0087): date and meal are left out
-- together or not at all, and the owner can give it a day later.

create extension if not exists pgtap with schema extensions;

begin;
select plan(5);

insert into auth.users (id, email, instance_id, aud, role)
values ('a8000000-0000-0000-0000-0000000000a8', 'cook8@example.com', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');

insert into public.recipes (id, title, ingredients, instructions, servings, user_id)
values ('c8000000-0000-0000-0000-000000000001', 'Soup', '[{"amount":"1 l","name":"stock"}]'::jsonb, 'cook', 2, 'a8000000-0000-0000-0000-0000000000a8');

select set_config('request.jwt.claims', '{"sub":"a8000000-0000-0000-0000-0000000000a8","role":"authenticated"}', true);
set local role authenticated;

select lives_ok(
  $$ insert into public.meal_plan (id, date, meal_type, recipe_id, user_id)
     values ('d8000000-0000-0000-0000-000000000001', null, null, 'c8000000-0000-0000-0000-000000000001', 'a8000000-0000-0000-0000-0000000000a8') $$,
  'the owner plans a dish without a day');

select throws_ok(
  $$ insert into public.meal_plan (date, meal_type, recipe_id, user_id)
     values (current_date, null, 'c8000000-0000-0000-0000-000000000001', 'a8000000-0000-0000-0000-0000000000a8') $$,
  '23514', null, 'a day without a meal is refused');

select throws_ok(
  $$ insert into public.meal_plan (date, meal_type, recipe_id, user_id)
     values (null, 'Dinner', 'c8000000-0000-0000-0000-000000000001', 'a8000000-0000-0000-0000-0000000000a8') $$,
  '23514', null, 'and so is a meal without a day');

select lives_ok(
  $$ update public.meal_plan set date = current_date, meal_type = 'Dinner' where id = 'd8000000-0000-0000-0000-000000000001' $$,
  'the dish is given a day later');

reset role;
select is((select meal_type from public.meal_plan where id = 'd8000000-0000-0000-0000-000000000001'), 'Dinner',
  'and keeps it');

select * from finish();
rollback;
