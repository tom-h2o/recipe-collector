-- Drawings of dishes, prepared before any image model runs.
--
-- A recipe without a photo of the dish shows a letter on a band; the plan is a
-- simple drawing made from recipes.dish_look (0084) by an image model. Nothing
-- draws until the admin picks a model (settings.sketch_model on the global
-- row): image output has no free allowance, so the Gemini key needs billing.
--
-- recipes.sketch_url        the drawing, in the recipe-images bucket; null: none.
-- recipes.cover_shows_dish  whether image_url shows the finished dish: true
--                           (or a picture from a web page, which is marked true
--                           without asking), false (a page of a cookbook, a
--                           handwritten card), null (not looked at yet). The
--                           picture stays the recipe's either way; the app shows
--                           the drawing in its place only when this is false.
-- settings.sketch_model     the image model, on the global row (id = 1) only,
--                           like the other models since 0068; null: off.

alter table public.recipes add column if not exists sketch_url text;
alter table public.recipes add column if not exists cover_shows_dish boolean;
alter table public.settings add column if not exists sketch_model text;

comment on column public.recipes.sketch_url is
  'A drawing of the dish (recipe-images bucket), made from dish_look; null: none.';
comment on column public.recipes.cover_shows_dish is
  'Whether image_url shows the finished dish (false: a cookbook page or handwritten card); null: not looked at.';
comment on column public.settings.sketch_model is
  'The image model for drawings of dishes, global row only; null: drawing is off.';

-- A drawing is also one of the recipe's pictures, so the person can choose it
-- as the cover like any photo. recipe_images.source names it. 0046's inline
-- check is named recipe_images_source_check by Postgres.
alter table public.recipe_images drop constraint if exists recipe_images_source_check;
alter table public.recipe_images add constraint recipe_images_source_check
  check (source in ('upload', 'website', 'stock', 'sketch'));

-- The public page shows the same picture as the app, so it needs both columns.
-- Same function as 0074 otherwise; a changed return type needs a drop.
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
  cover_shows_dish boolean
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
    r.cover_shows_dish
  from public.recipes r
  where r.public_share_token = p_token
    and p_token is not null
  limit 1;
$$;

revoke all on function public.get_shared_recipe(uuid) from public;
grant execute on function public.get_shared_recipe(uuid) to anon, authenticated;
