-- Every cover is one of the recipe's photos.
--
-- recipes.image_url is the cover; recipe_images holds the recipe's photos, and
-- nearly every cover is one of them. A few ways in set a cover no row names:
-- the Safari Shortcut's page and link imports, the picture search after
-- saving, and copies of sent recipes (5 of 60 covers in production on
-- 2026-12-14). Such a cover cannot be chosen again once the recipe shows a
-- painting, and a copy of the recipe's photos would leave it behind. Those
-- ways now add the row themselves; this adds it once for the covers that have
-- none, deciding path and source like 0046's seed (its Unsplash test was wider, any
-- unsplash.com address; this one matches images.unsplash.com only): a file in
-- our bucket was uploaded (and has its path), images.unsplash.com is the
-- picture search, anything else came from a website. Sort order 0, like 0046's rows.
--
-- Safe to run again: a cover a row of its recipe names is skipped, and an
-- empty or missing cover gets nothing. Returns how many rows it added.

create or replace function public.cover_gallery_rows()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_added integer;
begin
  insert into public.recipe_images (recipe_id, user_id, url, storage_path, source, sort_order)
  select
    r.id,
    r.user_id,
    r.image_url,
    case when r.image_url like '%/storage/v1/object/public/recipe-images/%'
         then split_part(r.image_url, '/recipe-images/', 2) end,
    case
      when r.image_url like '%/storage/v1/object/public/recipe-images/%' then 'upload'
      when r.image_url like '%images.unsplash.com%' then 'stock'
      else 'website'
    end,
    0
  from public.recipes r
  where coalesce(r.image_url, '') <> ''
    and not exists (
      select 1 from public.recipe_images i
       where i.recipe_id = r.id and i.url = r.image_url
    );
  get diagnostics v_added = row_count;
  return v_added;
end;
$$;

revoke all on function public.cover_gallery_rows() from public, anon, authenticated;
grant execute on function public.cover_gallery_rows() to service_role;

select public.cover_gallery_rows();
