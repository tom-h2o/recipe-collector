-- What a recipe's number counts (migration 0088): the owner sets one of the
-- known units, anything else is refused, and the public page carries it.

create extension if not exists pgtap with schema extensions;

begin;
select plan(5);

insert into auth.users (id, email, instance_id, aud, role)
values ('a9000000-0000-0000-0000-0000000000a9', 'baker9@example.com', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');

insert into public.recipes (id, title, ingredients, instructions, servings, user_id, public_share_token)
values ('c9000000-0000-0000-0000-000000000001', 'Cookies', '[{"amount":"500 g","name":"flour"}]'::jsonb, 'bake', 50,
        'a9000000-0000-0000-0000-0000000000a9', 'e9000000-0000-0000-0000-000000000001');

select is((select yield_unit from public.recipes where id = 'c9000000-0000-0000-0000-000000000001'), null::text,
  'a recipe stored before has no unit yet');

select set_config('request.jwt.claims', '{"sub":"a9000000-0000-0000-0000-0000000000a9","role":"authenticated"}', true);
set local role authenticated;

select lives_ok(
  $$ update public.recipes set yield_unit = 'pieces' where id = 'c9000000-0000-0000-0000-000000000001' $$,
  'the owner says the 50 are pieces');

select throws_ok(
  $$ update public.recipes set yield_unit = 'Stück' where id = 'c9000000-0000-0000-0000-000000000001' $$,
  '23514', null, 'a unit outside the list is refused');

reset role;
set local role anon;

select is((select yield_unit from public.get_shared_recipe('e9000000-0000-0000-0000-000000000001')), 'pieces',
  'the public page gets the unit');
select is((select servings from public.get_shared_recipe('e9000000-0000-0000-0000-000000000001')), 50,
  'and still the number');

reset role;
select * from finish();
rollback;
