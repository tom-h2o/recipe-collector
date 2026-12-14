-- When Gemini finished a picture's batch (migration 0094): a time column on
-- picture_jobs that only the server writes.

create extension if not exists pgtap with schema extensions;

begin;
select plan(3);

select has_column('public', 'picture_jobs', 'finished_at', 'a job keeps when Gemini finished its batch');
select col_type_is('public', 'picture_jobs', 'finished_at', 'timestamp with time zone', 'as a point in time');

insert into auth.users (id, email, instance_id, aud, role)
values ('a9400000-0000-0000-0000-0000000000a9', 'painter94@example.com', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');

select set_config('request.jwt.claims', '{"sub":"a9400000-0000-0000-0000-0000000000a9","role":"authenticated"}', true);
set local role authenticated;

select throws_ok(
  $$ update public.picture_jobs set finished_at = now() $$,
  '42501', null, 'a signed-in person cannot write it');

reset role;
select * from finish();
rollback;
