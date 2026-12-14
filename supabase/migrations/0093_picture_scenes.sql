-- Pictures of dishes: scenes, a picture per style, and each person's choices.
--
-- Until now a recipe had one drawing (recipes.sketch_url), painted in the one
-- style the admin chose for everyone. People like different styles, and the
-- pictures all looked alike because the style was asked to carry the scene
-- too. From here on:
--
--   recipe_scenes          what a picture shows (viewpoint, moment, place),
--                          written for the image model; several per recipe,
--                          none ever thrown away by itself.
--   scene_pictures         a scene painted in one style; every style is
--                          painted ahead, so switching never calls an AI, and
--                          a repaint adds a picture rather than replacing one.
--   picture_jobs           styles handed to Gemini's Batch mode, waiting to be
--                          collected.
--   recipe_picture_choices one person's choices for one recipe: the scene,
--                          a style for this recipe only, painting or photo.
--   scene_picture_choices  which of a scene's pictures of one style a person
--                          sees, when there is more than one.
--
-- Everyone who sees a recipe (the owner and connected accounts) may choose for
-- themselves; only the owner's choices reach anyone else, as the default for
-- whoever has not chosen. Scenes, pictures and jobs are written by the server
-- only (service key), after it has checked who may see the recipe.
--
-- Which picture a person sees is decided in one function, picture_view(), and
-- nowhere else. The browser gets it as two computed fields on recipes
-- (painting, painting_over_photo), so every select of recipes that names them
-- gets the viewer's picture, and as one RPC for the overview (my_picture_view).

-- ── Tables ──────────────────────────────────────────────────────────────────

create table if not exists public.recipe_scenes (
  id uuid primary key default gen_random_uuid(),
  recipe_id uuid not null references public.recipes (id) on delete cascade,
  -- Two to four English sentences for the image model; '' for a drawing made
  -- before scenes existed, whose setting is rebuilt in code.
  scene text not null default '',
  title_en text not null,
  title_de text not null,
  -- The viewpoint, moment and place picked for it, so the next scene can be
  -- asked to differ.
  direction text,
  kind text not null default 'scene' check (kind in ('scene', 'legacy')),
  created_at timestamptz not null default now(),
  -- Who asked for it. A scene someone else made never becomes the owner's
  -- default by itself; null is the server (painting after a save, the admin
  -- backfill) and counts as the owner's. No foreign key on purpose: with
  -- `on delete set null`, deleting the account of a connected person who
  -- painted the newest scene would turn it into a null, the owner's, and the
  -- owner, everyone following them and the public link would switch to it.
  -- A deleted account's id stays and simply names nobody (as
  -- recipe_collections.recipe_id keeps a deleted recipe's id).
  created_by uuid
);

create index if not exists recipe_scenes_recipe_idx
  on public.recipe_scenes (recipe_id, created_at desc);

create table if not exists public.scene_pictures (
  id uuid primary key default gen_random_uuid(),
  scene_id uuid not null references public.recipe_scenes (id) on delete cascade,
  -- An id from shared/sketchPrompt.ts, or 'marker' for an old drawing. No
  -- CHECK: the list lives in code, and the rules below work on any string.
  style text not null,
  variant text,
  url text not null,
  storage_path text,
  -- The prompt as sent, so a picture can be judged and repainted.
  prompt text,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null
);

create index if not exists scene_pictures_scene_style_idx
  on public.scene_pictures (scene_id, style, created_at);

create table if not exists public.picture_jobs (
  id uuid primary key default gen_random_uuid(),
  scene_id uuid not null references public.recipe_scenes (id) on delete cascade,
  style text not null,
  variant text,
  prompt text not null,
  batch_name text,
  status text not null default 'waiting' check (status in ('waiting', 'done', 'failed')),
  tries int not null default 0,
  error text,
  -- Whose scene choice the finished picture may set (the person who asked).
  choose_for uuid references auth.users (id) on delete set null,
  requested_at timestamptz not null default now(),
  collected_at timestamptz
);

create index if not exists picture_jobs_scene_idx on public.picture_jobs (scene_id, style);
create index if not exists picture_jobs_status_idx on public.picture_jobs (status, batch_name);

-- Null in any column means "as the owner": scene_id the owner's scene, style
-- one's own style, painting_over_photo the owner's choice.
create table if not exists public.recipe_picture_choices (
  user_id uuid references auth.users (id) on delete cascade,
  recipe_id uuid references public.recipes (id) on delete cascade,
  -- A deleted scene leaves the person on the default rather than on nothing.
  scene_id uuid references public.recipe_scenes (id) on delete set null,
  -- Written from the browser, so bounded; which ids exist is the code's
  -- business, as for settings.sketch_style.
  style text check (char_length(style) <= 40),
  painting_over_photo boolean,
  primary key (user_id, recipe_id)
);

create index if not exists recipe_picture_choices_recipe_idx on public.recipe_picture_choices (recipe_id);
create index if not exists recipe_picture_choices_scene_idx on public.recipe_picture_choices (scene_id);

create table if not exists public.scene_picture_choices (
  user_id uuid references auth.users (id) on delete cascade,
  scene_id uuid references public.recipe_scenes (id) on delete cascade,
  style text not null,
  picture_id uuid not null references public.scene_pictures (id) on delete cascade,
  primary key (user_id, scene_id, style)
);

create index if not exists scene_picture_choices_scene_idx on public.scene_picture_choices (scene_id);
create index if not exists scene_picture_choices_picture_idx on public.scene_picture_choices (picture_id);

comment on table public.recipe_scenes is
  'What a picture of a dish shows. Written by the server only; read by whoever can read the recipe.';
comment on table public.scene_pictures is
  'A scene painted in one style; several per style are kept. Written by the server only.';
comment on table public.picture_jobs is
  'Styles handed to Gemini''s Batch mode, waiting to be collected. Written by the server only.';
comment on table public.recipe_picture_choices is
  'One person''s choices for one recipe''s pictures; null columns follow the owner''s row. Read by picture_view().';
comment on table public.scene_picture_choices is
  'Which picture of a style a person sees in a scene; none: the owner''s, else the oldest. Read by picture_view().';
comment on column public.settings.sketch_style is
  'On a person''s own row: their own style of pictures. On the global row (id = 1): the default for everyone who has not chosen. An id from shared/sketchPrompt.ts; null: not chosen (the global default is cezanne).';

-- ── Who may read and write ──────────────────────────────────────────────────
-- Supabase grants everything on a new table to anon and authenticated. Scenes,
-- pictures and jobs are only read from the browser (the overview, "Being
-- painted…"); the choice tables are a person's own rows.

alter table public.recipe_scenes enable row level security;
alter table public.scene_pictures enable row level security;
alter table public.picture_jobs enable row level security;
alter table public.recipe_picture_choices enable row level security;
alter table public.scene_picture_choices enable row level security;

revoke all on public.recipe_scenes, public.scene_pictures, public.picture_jobs from anon, authenticated;
grant select on public.recipe_scenes, public.scene_pictures, public.picture_jobs to authenticated;

revoke all on public.recipe_picture_choices, public.scene_picture_choices from anon, authenticated;
grant select, insert, update, delete on public.recipe_picture_choices, public.scene_picture_choices to authenticated;

-- The subqueries run under the caller's RLS on recipes, which already widens
-- to connected accounts: whoever can read the recipe can read its pictures.
drop policy if exists "recipe_scenes_select" on public.recipe_scenes;
create policy "recipe_scenes_select"
  on public.recipe_scenes for select to authenticated
  using (exists (select 1 from public.recipes r where r.id = recipe_scenes.recipe_id));

drop policy if exists "scene_pictures_select" on public.scene_pictures;
create policy "scene_pictures_select"
  on public.scene_pictures for select to authenticated
  using (exists (
    select 1
      from public.recipe_scenes s
      join public.recipes r on r.id = s.recipe_id
     where s.id = scene_pictures.scene_id
  ));

drop policy if exists "picture_jobs_select" on public.picture_jobs;
create policy "picture_jobs_select"
  on public.picture_jobs for select to authenticated
  using (exists (
    select 1
      from public.recipe_scenes s
      join public.recipes r on r.id = s.recipe_id
     where s.id = picture_jobs.scene_id
  ));

-- A choice names a scene of the same recipe, and a picture of the same scene
-- and style. picture_view() checks both again, but scene ids are not secrets
-- in this app, and a choice pointing elsewhere would show a picture of a
-- recipe the person cannot read.
drop policy if exists "recipe_picture_choices_select" on public.recipe_picture_choices;
create policy "recipe_picture_choices_select"
  on public.recipe_picture_choices for select to authenticated
  using (user_id = (select auth.uid()));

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
  );

drop policy if exists "recipe_picture_choices_delete" on public.recipe_picture_choices;
create policy "recipe_picture_choices_delete"
  on public.recipe_picture_choices for delete to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "scene_picture_choices_select" on public.scene_picture_choices;
create policy "scene_picture_choices_select"
  on public.scene_picture_choices for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "scene_picture_choices_insert" on public.scene_picture_choices;
create policy "scene_picture_choices_insert"
  on public.scene_picture_choices for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1
        from public.scene_pictures p
        join public.recipe_scenes s on s.id = p.scene_id
        join public.recipes r on r.id = s.recipe_id
       where p.id = scene_picture_choices.picture_id
         and p.scene_id = scene_picture_choices.scene_id
         and p.style = scene_picture_choices.style
    )
  );

drop policy if exists "scene_picture_choices_update" on public.scene_picture_choices;
create policy "scene_picture_choices_update"
  on public.scene_picture_choices for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1
        from public.scene_pictures p
        join public.recipe_scenes s on s.id = p.scene_id
        join public.recipes r on r.id = s.recipe_id
       where p.id = scene_picture_choices.picture_id
         and p.scene_id = scene_picture_choices.scene_id
         and p.style = scene_picture_choices.style
    )
  );

drop policy if exists "scene_picture_choices_delete" on public.scene_picture_choices;
create policy "scene_picture_choices_delete"
  on public.scene_picture_choices for delete to authenticated
  using (user_id = (select auth.uid()));

-- ── Which picture a person sees ─────────────────────────────────────────────
-- The rules live here and only here; the server, the computed fields, the
-- overview, the public link and pictures_in_use() all ask this function.
--
--   1. own_style: the viewer's settings.sketch_style, else the global row's,
--      else cezanne.
--   2. wanted_style: the viewer's style for this recipe, else own_style.
--   3. Scene: the viewer's chosen scene, else the owner's, else the newest
--      scene made by the owner or the server. A chosen scene counts only if
--      it is this recipe's and has a picture; a scene without one is never
--      shown, so the person keeps the one before.
--   4. Style: wanted_style if the scene has it, else the admin's default,
--      else the owner's own style, else the style of the scene's oldest
--      picture. So a style still in the batch shows something, never a gap.
--   5. Picture of a style: the viewer's choice, else the owner's, else the
--      oldest. `shown` applies this to every style the scene has.
--   6. painting_over_photo: the viewer's, else the owner's, else null.
--
-- SECURITY DEFINER because it reads other people's choice rows (the owner's),
-- and service role only because it answers for any viewer it is given: the
-- browser reaches it through the functions below, which pass the caller.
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

  select nullif(s.sketch_style, '') into v_own_style from public.settings s where s.user_id = p_viewer;
  v_own_style := coalesce(v_own_style, v_default_style);

  select nullif(s.sketch_style, '') into v_owner_style from public.settings s where s.user_id = v_owner;
  v_owner_style := coalesce(v_owner_style, v_default_style);

  select * into v_mine from public.recipe_picture_choices c
   where c.user_id = p_viewer and c.recipe_id = p_recipe;
  select * into v_owners from public.recipe_picture_choices c
   where c.user_id = v_owner and c.recipe_id = p_recipe;

  v_recipe_style := nullif(v_mine.style, '');
  v_wanted := coalesce(v_recipe_style, v_own_style);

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
    'painting_over_photo', coalesce(v_mine.painting_over_photo, v_owners.painting_over_photo)
  );
end;
$$;

revoke all on function public.picture_view(uuid, uuid) from public, anon, authenticated;
grant execute on function public.picture_view(uuid, uuid) to service_role;

-- Whose view the browser gets for a recipe: the caller's, if they own it or
-- are connected to its owner; the owner's, for the server's service key;
-- otherwise nobody's (null). The owner is read from the table by id: a
-- computed field takes a whole recipes row, and one made up by the caller
-- could name anyone as owner. Called only from the functions below.
create or replace function public.picture_viewer(p_recipe uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select case
           when auth.uid() is null then
             case when auth.role() = 'service_role' then o.user_id end
           when o.user_id = auth.uid()
             or o.user_id in (select public.linked_user_ids()) then auth.uid()
         end
    from public.recipes o
   where o.id = p_recipe
$$;

revoke all on function public.picture_viewer(uuid) from public, anon, authenticated;

-- Computed fields: `select *, painting, painting_over_photo` on recipes gives
-- each row the picture its reader sees. A realtime row has neither.
create or replace function public.painting(r public.recipes)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select public.picture_view(r.id, public.picture_viewer(r.id)) ->> 'url'
$$;

create or replace function public.painting_over_photo(r public.recipes)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (public.picture_view(r.id, public.picture_viewer(r.id)) ->> 'painting_over_photo')::boolean
$$;

revoke all on function public.painting(public.recipes) from public, anon;
revoke all on function public.painting_over_photo(public.recipes) from public, anon;
grant execute on function public.painting(public.recipes) to authenticated, service_role;
grant execute on function public.painting_over_photo(public.recipes) to authenticated, service_role;

-- The overview's view, for the person asking. Null for a recipe they cannot
-- see. The server answers for a caller with picture_view() instead: under the
-- service key there is no auth.uid().
create or replace function public.my_picture_view(p_recipe uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case
           when auth.uid() is null then null
           else public.picture_view(p_recipe, public.picture_viewer(p_recipe))
         end
$$;

revoke all on function public.my_picture_view(uuid) from public, anon;
grant execute on function public.my_picture_view(uuid) to authenticated;

-- What somebody sees of a recipe's pictures, so the owner's delete can refuse
-- it: the scene of the owner and of everyone with a choice row for the
-- recipe, and of each style in it the picture shown to that person. A person
-- who sees the photo uses none of them, so a mistaken "Create a picture" on a
-- recipe with a photo of the dish can be undone. People who never chose see
-- the owner's view (in their own style, whose picture is in the owner's
-- `shown` too), so they add nothing.
create or replace function public.pictures_in_use(p_recipe uuid)
returns table (scene_id uuid, picture_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  with recipe as (
    select r.user_id,
           coalesce(btrim(r.image_url), '') = '' or r.cover_shows_dish is false as no_photo_of_dish
      from public.recipes r
     where r.id = p_recipe
  ),
  people as (
    select recipe.user_id as person from recipe
    union
    select c.user_id from public.recipe_picture_choices c where c.recipe_id = p_recipe
    union
    select c.user_id
      from public.scene_picture_choices c
      join public.recipe_scenes s on s.id = c.scene_id
     where s.recipe_id = p_recipe
  ),
  views as (
    select public.picture_view(p_recipe, people.person) as v from people
  )
  select distinct (views.v ->> 'scene_id')::uuid, shown.value::uuid
    from views
    cross join recipe
    cross join lateral jsonb_each_text(views.v -> 'shown') as shown
   where views.v ->> 'scene_id' is not null
     and (coalesce((views.v ->> 'painting_over_photo')::boolean, false) or recipe.no_photo_of_dish)
$$;

revoke all on function public.pictures_in_use(uuid) from public, anon, authenticated;
grant execute on function public.pictures_in_use(uuid) to service_role;

-- ── The public link shows what the owner sees ───────────────────────────────
-- Same columns as 0088. sketch_url is the owner's painting (the drawing kept
-- on the row until the recipe has scenes); a painting the owner chose over
-- the photo makes the photo read as "not the dish", which is what the shared
-- recipePicture() rule needs to show the painting.
create or replace function public.get_shared_recipe(p_token uuid)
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
    coalesce(pv.v ->> 'url', r.sketch_url),
    -- An explicit choice of the photo shows it, whatever the cover check said
    -- (recipePicture() reads cover_shows_dish = true as "show the photo").
    case (pv.v ->> 'painting_over_photo')::boolean
      when true then false
      when false then true
      else r.cover_shows_dish
    end,
    r.yield_unit
  from public.recipes r
  cross join lateral (select public.picture_view(r.id, r.user_id) as v) pv
  where r.public_share_token = p_token
    and p_token is not null
  limit 1;
$$;

revoke all on function public.get_shared_recipe(uuid) from public;
grant execute on function public.get_shared_recipe(uuid) to anon, authenticated;

-- ── A connection that ends ──────────────────────────────────────────────────
-- Each side's choices for the other's recipes go with it; the scenes and
-- pictures they painted stay with the recipe (created_by is only a name).
-- SECURITY DEFINER because whoever ends it may not delete the other side's
-- rows. Two links can join the same two people (one each way); while one is
-- left they are still connected.
create or replace function public.account_links_forget_choices()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.addressee_id is null then
    return null;
  end if;

  if exists (
    select 1 from public.account_links l
     where l.status = 'accepted'
       and ((l.requester_id = old.requester_id and l.addressee_id = old.addressee_id)
         or (l.requester_id = old.addressee_id and l.addressee_id = old.requester_id))
  ) then
    return null;
  end if;

  delete from public.recipe_picture_choices c
   using public.recipes r
   where r.id = c.recipe_id
     and ((c.user_id = old.requester_id and r.user_id = old.addressee_id)
       or (c.user_id = old.addressee_id and r.user_id = old.requester_id));

  delete from public.scene_picture_choices c
   using public.recipe_scenes s, public.recipes r
   where s.id = c.scene_id
     and r.id = s.recipe_id
     and ((c.user_id = old.requester_id and r.user_id = old.addressee_id)
       or (c.user_id = old.addressee_id and r.user_id = old.requester_id));

  return null;
end;
$$;

revoke all on function public.account_links_forget_choices() from public, anon, authenticated;

drop trigger if exists account_links_forget_choices on public.account_links;
create trigger account_links_forget_choices
  after delete on public.account_links
  for each row execute function public.account_links_forget_choices();

-- ── The global row ──────────────────────────────────────────────────────────
-- Two new AI tasks: writing a scene, and the free picture of Surprise me.
-- Added where missing, so a model the admin already chose stays.
update public.settings
   set task_models = jsonb_build_object('scene', 'claude-sonnet-5-5', 'surprise', 'claude-opus-5-5')
                     || coalesce(task_models, '{}'::jsonb)
 where id = 1;

-- The black marker is no longer offered. A stored 'marker' as anyone's style
-- would ask for pictures nobody paints any more; null is the default.
update public.settings set sketch_style = null where sketch_style = 'marker';

-- ── Today's drawings become earlier scenes ──────────────────────────────────
-- Until now a drawing was a gallery picture (recipe_images.source = 'sketch')
-- and, for the one shown, recipes.sketch_url. Each becomes a scene of kind
-- 'legacy' with one picture, so it is kept and can be chosen like any other
-- scene; the scene holding sketch_url is the newest legacy scene, which makes
-- it the default as before. The gallery rows are removed (the drawings are
-- scenes now, not photos); the files stay in the bucket, they are in use.
-- Where a drawing was the recipe's cover (image_url), the photo comes back as
-- the cover and the owner is set to keep seeing the painting over it, so what
-- they saw does not change. Run once below; safe to run again: a url that
-- already has a picture is skipped, and nothing else is touched.
create or replace function public.scenes_from_drawings()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_prefix constant text := '/storage/v1/object/public/recipe-images/';
  v_row record;
  v_scene uuid;
  v_at timestamptz;
  v_newest timestamptz;
  v_style text;
  v_path text;
  v_bare text;
  v_made integer := 0;
begin
  -- The drawings of every recipe: its sketch gallery rows and sketch_url, one
  -- row per distinct url, sketch_url last so it can be made the newest.
  for v_row in
    with found as (
      select i.recipe_id, i.url, min(i.created_at) as created_at,
             min(i.storage_path) as storage_path, false as is_current
        from public.recipe_images i
       where i.source = 'sketch'
       group by i.recipe_id, i.url
      union all
      select r.id, r.sketch_url, r.created_at, null, true
        from public.recipes r
       where r.sketch_url is not null and r.sketch_url <> ''
    ), merged as (
      select f.recipe_id, f.url,
             -- the gallery row's time wins over the recipe's own
             (array_agg(f.created_at order by f.is_current))[1] as created_at,
             max(f.storage_path) as storage_path,
             bool_or(f.is_current) as is_current
        from found f
       group by f.recipe_id, f.url
    )
    select m.*
      from merged m
     where not exists (select 1
                         from public.scene_pictures p
                         join public.recipe_scenes s on s.id = p.scene_id
                        where s.recipe_id = m.recipe_id and p.url = m.url)
     order by m.recipe_id, m.is_current, m.created_at
  loop
    v_at := v_row.created_at;
    if v_row.is_current then
      -- Newest legacy scene of the recipe, whatever the dates say.
      select max(s.created_at) into v_newest
        from public.recipe_scenes s
       where s.recipe_id = v_row.recipe_id and s.kind = 'legacy';
      if v_newest is not null and v_newest >= v_at then
        v_at := v_newest + interval '1 millisecond';
      end if;
    end if;

    -- The style is in the file name: <recipe id>-<style>-<8 hex>.<ext>. Any
    -- other name is a drawing from before the style was named: the marker.
    v_bare := split_part(v_row.url, '?', 1);
    v_style := substring(v_bare from '-([a-z]+)-[0-9a-f]{8}\.[A-Za-z0-9]+$');
    if v_style is null or v_style not in
       ('baroque', 'impressionism', 'cezanne', 'cubism', 'pop', 'modern', 'surprise', 'marker') then
      v_style := 'marker';
    end if;

    v_path := v_row.storage_path;
    if v_path is null and position(v_prefix in v_bare) > 0 then
      v_path := substring(v_bare from position(v_prefix in v_bare) + length(v_prefix));
    end if;

    insert into public.recipe_scenes (recipe_id, scene, title_en, title_de, kind, created_at, created_by)
    values (v_row.recipe_id, '', 'Earlier picture', 'Früheres Bild', 'legacy', v_at, null)
    returning id into v_scene;

    insert into public.scene_pictures (scene_id, style, url, storage_path, created_at, created_by)
    values (v_scene, v_style, v_row.url, v_path, v_at, null);

    v_made := v_made + 1;
  end loop;

  -- A drawing that was the cover: the owner keeps seeing the painting over the
  -- recipe's photo, and the cover goes back to the first photo (none: null).
  insert into public.recipe_picture_choices (user_id, recipe_id, painting_over_photo)
  select r.user_id, r.id, true
    from public.recipes r
   where r.image_url is not null
     and (r.image_url = r.sketch_url
          or exists (select 1 from public.recipe_images i
                      where i.recipe_id = r.id and i.source = 'sketch' and i.url = r.image_url))
  on conflict (user_id, recipe_id) do update set painting_over_photo = true;

  update public.recipes r
     set image_url = (select i.url
                        from public.recipe_images i
                       where i.recipe_id = r.id and i.source <> 'sketch'
                       order by i.sort_order, i.created_at
                       limit 1)
   where r.image_url is not null
     and (r.image_url = r.sketch_url
          or exists (select 1 from public.recipe_images i
                      where i.recipe_id = r.id and i.source = 'sketch' and i.url = r.image_url));

  delete from public.recipe_images where source = 'sketch';

  return v_made;
end;
$$;

revoke all on function public.scenes_from_drawings() from public, anon, authenticated;
grant execute on function public.scenes_from_drawings() to service_role;

select public.scenes_from_drawings();
