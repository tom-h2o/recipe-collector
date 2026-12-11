-- What a recipe's number counts. `servings` was always read as portions, so
-- cookies that make about 50 showed "50 servings" and a banana bread had no
-- number at all (half a loaf is not baked).
--
-- yield_unit names what `servings` counts, from a fixed list the app
-- translates: servings (portions), pieces (cookies, rolls, muffins), loaf,
-- cake, tray, jar. Null: not determined yet, shown as servings. Reading a
-- recipe sets it; recipes stored before are looked at from Admin → System,
-- which only touches the likely ones (baked, no number, or more than 8).
--
-- The number is still `servings` (and `original_servings`): scaling, the plan
-- and the shopping list work as before, whatever the unit.

alter table public.recipes add column if not exists yield_unit text;

alter table public.recipes drop constraint if exists recipes_yield_unit_known;
alter table public.recipes
  add constraint recipes_yield_unit_known
  check (yield_unit in ('servings', 'pieces', 'loaf', 'cake', 'tray', 'jar'));

comment on column public.recipes.yield_unit is
  'What servings counts: servings, pieces, loaf, cake, tray or jar. Null: not determined, shown as servings.';

-- The public page shows the unit too. The function names its columns (0061),
-- so it is recreated with one more; a changed result type needs a drop.
drop function if exists public.get_shared_recipe(uuid);
create function public.get_shared_recipe(p_token uuid)
returns table (
  title text,
  description text,
  ingredients jsonb,
  instructions text,
  image_url text,
  servings integer,
  tags text[],
  nutrition jsonb,
  prep_time_mins integer,
  cook_time_mins integer,
  source_url text,
  source_name text,
  original_servings integer,
  created_at timestamptz,
  sketch_url text,
  cover_shows_dish boolean,
  yield_unit text
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    r.title,
    r.description,
    r.ingredients,
    r.instructions,
    r.image_url,
    r.servings,
    r.tags,
    r.nutrition,
    r.prep_time_mins,
    r.cook_time_mins,
    r.source_url,
    r.source_name,
    r.original_servings,
    r.created_at,
    r.sketch_url,
    r.cover_shows_dish,
    r.yield_unit
  from public.recipes r
  where r.public_share_token = p_token
    and p_token is not null
  limit 1;
$$;

revoke all on function public.get_shared_recipe(uuid) from public;
grant execute on function public.get_shared_recipe(uuid) to anon, authenticated;
