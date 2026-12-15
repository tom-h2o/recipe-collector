-- Each reader's own cover photo, and batch pictures that are no longer wanted.
--
-- "Use as cover" used to write the owner's recipes.image_url, so a connected
-- reader could not choose a cover without changing it for everyone. Now a
-- reader's choice row (recipe_picture_choices) may carry photo_url, one of the
-- recipe's own photos; null follows the owner's cover. picture_view() answers
-- it (and the owner's painting-or-photo choice beside it, so the browser can
-- tell what "follow the owner" means), and the computed field cover_photo
-- gives it to every select of recipes that names it, like painting.
--
-- A photo that has been deleted since is not shown, and the reader's own
-- painting-or-photo is ignored with it, so the owner's choice applies and the
-- reader is not left on a photo that no longer exists.
--
-- picture_jobs.status also may be 'discarded': a batch picture that arrives
-- after the same style was painted now is not stored.
--
-- And Random: a person's own settings.sketch_style may be 'random'. Every
-- recipe without a style of its own then shows one of the seven styles
-- (Creative included), drawn per recipe from the person's settings.sketch_seed;
-- Shuffle again writes a new seed. picture_view() answers the style drawn as
-- own_style and says so in random_style. The scene is chosen before the style
-- and Random never touches it.

-- ── The reader's own photo ──────────────────────────────────────────────────

alter table public.recipe_picture_choices
  add column if not exists photo_url text check (photo_url is null or length(photo_url) <= 2048);

comment on column public.recipe_picture_choices.photo_url is
  'The reader''s own cover photo: one of the recipe''s recipe_images.url. null follows the owner''s cover. picture_view() ignores it once the photo is gone.';

-- A choice may name only a photo of the same recipe: an outside address would
-- load in every reader's browser, and another recipe's photo is not theirs to
-- show here.
drop policy if exists "recipe_picture_choices_insert" on public.recipe_picture_choices;
create policy "recipe_picture_choices_insert"
  on public.recipe_picture_choices for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.recipes r where r.id = recipe_picture_choices.recipe_id)
    and (
      recipe_picture_choices.scene_id is null
      or exists (
        select 1 from public.recipe_scenes s
         where s.id = recipe_picture_choices.scene_id
           and s.recipe_id = recipe_picture_choices.recipe_id
      )
    )
    and (
      recipe_picture_choices.photo_url is null
      or exists (
        select 1 from public.recipe_images i
         where i.recipe_id = recipe_picture_choices.recipe_id
           and i.url = recipe_picture_choices.photo_url
      )
    )
  );

drop policy if exists "recipe_picture_choices_update" on public.recipe_picture_choices;
create policy "recipe_picture_choices_update"
  on public.recipe_picture_choices for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.recipes r where r.id = recipe_picture_choices.recipe_id)
    and (
      recipe_picture_choices.scene_id is null
      or exists (
        select 1 from public.recipe_scenes s
         where s.id = recipe_picture_choices.scene_id
           and s.recipe_id = recipe_picture_choices.recipe_id
      )
    )
    and (
      recipe_picture_choices.photo_url is null
      or exists (
        select 1 from public.recipe_images i
         where i.recipe_id = recipe_picture_choices.recipe_id
           and i.url = recipe_picture_choices.photo_url
      )
    )
  );

-- A photo that goes (deleted, or its address changed) releases the readers who
-- chose it: photo_url has no foreign key, and a stale value would fail the
-- WITH CHECK above on every later write to that row, even one that leaves the
-- photo alone ("Back to my style"). A reader who chose the painting over the
-- photo (painting_over_photo true) keeps it; one who chose the photo (false)
-- follows the owner again. SECURITY DEFINER: whoever deletes the photo may not
-- update the readers' rows.
create or replace function public.recipe_images_forget_cover_choices()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.recipe_images i
              where i.recipe_id = old.recipe_id and i.url = old.url and i.id <> old.id) then
    return null;
  end if;

  update public.recipe_picture_choices c
     set photo_url = null,
         painting_over_photo = case when c.painting_over_photo is false then null else c.painting_over_photo end
   where c.recipe_id = old.recipe_id
     and c.photo_url = old.url;

  return null;
end;
$$;

revoke all on function public.recipe_images_forget_cover_choices() from public, anon, authenticated;

drop trigger if exists recipe_images_forget_cover_choices on public.recipe_images;
create trigger recipe_images_forget_cover_choices
  after delete or update of url on public.recipe_images
  for each row execute function public.recipe_images_forget_cover_choices();

-- ── Discarded jobs ──────────────────────────────────────────────────────────
-- 0093's check has a name Postgres made up; find it.
do $$
declare
  v_name text;
begin
  for v_name in
    select c.conname
      from pg_constraint c
     where c.conrelid = 'public.picture_jobs'::regclass
       and c.contype = 'c'
       and pg_get_constraintdef(c.oid) ilike '%status%'
  loop
    execute format('alter table public.picture_jobs drop constraint %I', v_name);
  end loop;
end $$;

alter table public.picture_jobs
  add constraint picture_jobs_status_check
  check (status in ('waiting', 'done', 'failed', 'discarded'));

-- ── Random ──────────────────────────────────────────────────────────────────
-- The deal Random draws by. null until first dealt (a save before this column
-- existed), which draws as 0. Written by the person's own browser, like
-- sketch_style; any integer works.
alter table public.settings
  add column if not exists sketch_seed integer;

comment on column public.settings.sketch_seed is
  'With sketch_style = ''random'' on a person''s own row: the deal each recipe''s style is drawn by (picture_view). A new one is a new deal (Shuffle again). null draws as 0.';

comment on column public.settings.sketch_style is
  'On a person''s own row: their own style of pictures, or ''random'' (a style drawn per recipe by sketch_seed). On the global row (id = 1): the default for everyone who has not chosen, always a style. An id from shared/sketchPrompt.ts; null: not chosen (the global default is cezanne).';

-- The style Random gives a recipe: one of the seven, Creative included. The
-- bigint cast keeps abs() from failing on the one hash with no positive
-- counterpart.
create or replace function public.random_picture_style(p_recipe uuid, p_seed integer)
returns text
language sql
immutable
set search_path = ''
as $$
  select (array['baroque', 'impressionism', 'cezanne', 'cubism', 'pop', 'modern', 'surprise'])
         [1 + abs(hashtext(p_recipe::text || ':' || coalesce(p_seed, 0)::text)::bigint) % 7]
$$;

revoke all on function public.random_picture_style(uuid, integer) from public, anon, authenticated;

-- ── Which picture a person sees ─────────────────────────────────────────────
-- As 0093, plus three answers: photo_url (the viewer's own cover photo, if it
-- is still one of the recipe's), owner_painting_over_photo and random_style.
-- A viewer whose photo is gone loses their own painting_over_photo with it,
-- unless it is true (they chose the painting: that stays). A person whose own
-- setting is Random has their own style for this recipe drawn by
-- random_picture_style() (the owner's too, for the gap rule); everything
-- after it (the scene, the wanted style, the gap rule, a style chosen for
-- this recipe) is as before, so a random picture always comes from the scene
-- the person sees.
create or replace function public.picture_view(p_recipe uuid, p_viewer uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
  v_default_style text;
  v_own_style text;
  v_owner_style text;
  v_recipe_style text;
  v_wanted text;
  v_mine public.recipe_picture_choices;
  v_owners public.recipe_picture_choices;
  v_scene uuid;
  v_style text;
  v_shown jsonb := '{}'::jsonb;
  v_picture public.scene_pictures;
  v_photo text;
  v_over boolean;
  v_seed integer;
  v_owner_seed integer;
  v_random boolean := false;
begin
  if p_recipe is null or p_viewer is null then
    return null;
  end if;

  select r.user_id into v_owner from public.recipes r where r.id = p_recipe;
  if v_owner is null then
    return null;
  end if;

  -- 1, 2: styles.
  select nullif(s.sketch_style, '') into v_default_style from public.settings s where s.id = 1;
  v_default_style := coalesce(v_default_style, 'cezanne');

  select nullif(s.sketch_style, ''), s.sketch_seed into v_own_style, v_seed
    from public.settings s where s.user_id = p_viewer;
  if v_own_style = 'random' then
    v_random := true;
    v_own_style := public.random_picture_style(p_recipe, v_seed);
  end if;
  v_own_style := coalesce(v_own_style, v_default_style);

  select nullif(s.sketch_style, ''), s.sketch_seed into v_owner_style, v_owner_seed
    from public.settings s where s.user_id = v_owner;
  if v_owner_style = 'random' then
    v_owner_style := public.random_picture_style(p_recipe, v_owner_seed);
  end if;
  v_owner_style := coalesce(v_owner_style, v_default_style);

  select * into v_mine from public.recipe_picture_choices c
   where c.user_id = p_viewer and c.recipe_id = p_recipe;
  select * into v_owners from public.recipe_picture_choices c
   where c.user_id = v_owner and c.recipe_id = p_recipe;

  v_recipe_style := nullif(v_mine.style, '');
  v_wanted := coalesce(v_recipe_style, v_own_style);

  -- The viewer's own cover photo, while it is still one of the recipe's. When
  -- it has gone, their own painting-or-photo goes with it and the owner's
  -- applies.
  v_over := coalesce(v_mine.painting_over_photo, v_owners.painting_over_photo);
  if v_mine.photo_url is not null then
    if exists (select 1 from public.recipe_images i
                where i.recipe_id = p_recipe and i.url = v_mine.photo_url) then
      v_photo := v_mine.photo_url;
    elsif v_mine.painting_over_photo is distinct from true then
      v_over := v_owners.painting_over_photo;
    end if;
  end if;

  -- 3: the scene.
  if v_mine.scene_id is not null then
    select s.id into v_scene from public.recipe_scenes s
     where s.id = v_mine.scene_id and s.recipe_id = p_recipe
       and exists (select 1 from public.scene_pictures p where p.scene_id = s.id);
  end if;
  if v_scene is null and v_owners.scene_id is not null then
    select s.id into v_scene from public.recipe_scenes s
     where s.id = v_owners.scene_id and s.recipe_id = p_recipe
       and exists (select 1 from public.scene_pictures p where p.scene_id = s.id);
  end if;
  if v_scene is null then
    select s.id into v_scene from public.recipe_scenes s
     where s.recipe_id = p_recipe
       and (s.created_by is null or s.created_by = v_owner)
       and exists (select 1 from public.scene_pictures p where p.scene_id = s.id)
     order by s.created_at desc, s.id desc
     limit 1;
  end if;

  if v_scene is not null then
    -- 4: the style.
    select x.style into v_style
      from (values (1, v_wanted), (2, v_default_style), (3, v_owner_style)) as x (rank, style)
     where exists (select 1 from public.scene_pictures p where p.scene_id = v_scene and p.style = x.style)
     order by x.rank
     limit 1;
    if v_style is null then
      select p.style into v_style from public.scene_pictures p
       where p.scene_id = v_scene
       order by p.created_at, p.id
       limit 1;
    end if;

    -- 5: the picture of every style the scene has.
    select coalesce(jsonb_object_agg(st.style, coalesce(
             (select c.picture_id
                from public.scene_picture_choices c
                join public.scene_pictures p on p.id = c.picture_id
               where c.user_id = p_viewer and c.scene_id = v_scene and c.style = st.style
                 and p.scene_id = v_scene and p.style = st.style),
             (select c.picture_id
                from public.scene_picture_choices c
                join public.scene_pictures p on p.id = c.picture_id
               where c.user_id = v_owner and c.scene_id = v_scene and c.style = st.style
                 and p.scene_id = v_scene and p.style = st.style),
             (select p.id from public.scene_pictures p
               where p.scene_id = v_scene and p.style = st.style
               order by p.created_at, p.id
               limit 1)
           )), '{}'::jsonb)
      into v_shown
      from (select distinct p.style from public.scene_pictures p where p.scene_id = v_scene) st;

    select * into v_picture from public.scene_pictures p
     where p.id = (v_shown ->> v_style)::uuid;
  end if;

  -- 6, and everything the app reads.
  return jsonb_build_object(
    'scene_id', v_scene,
    'style', v_style,
    'wanted_style', v_wanted,
    'own_style', v_own_style,
    'recipe_style', v_recipe_style,
    'picture_id', v_picture.id,
    'url', v_picture.url,
    'variant', v_picture.variant,
    'shown', v_shown,
    'painting_over_photo', v_over,
    'photo_url', v_photo,
    'owner_painting_over_photo', v_owners.painting_over_photo,
    'random_style', v_random
  );
end;
$$;

revoke all on function public.picture_view(uuid, uuid) from public, anon, authenticated;
grant execute on function public.picture_view(uuid, uuid) to service_role;

-- The reader's own cover photo as a computed field, beside painting and
-- painting_over_photo: `select *, cover_photo` on recipes. null: follow the
-- recipe's own image_url.
create or replace function public.cover_photo(r public.recipes)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select public.picture_view(r.id, public.picture_viewer(r.id)) ->> 'photo_url'
$$;

revoke all on function public.cover_photo(public.recipes) from public, anon;
grant execute on function public.cover_photo(public.recipes) to authenticated, service_role;
