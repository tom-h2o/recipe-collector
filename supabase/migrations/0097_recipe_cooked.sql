-- Cooked history: the days a person cooked a recipe.
--
-- One row per recipe, person and day. Each person keeps their own: a reader of
-- a connected account's recipe may mark it, and it never shows as the owner's
-- (like recipe_ratings). Rows are added and removed, never changed.
--
-- `cooked_on` is the browser's local date: cooking at 23:30 is that day, not
-- UTC's next one. One day ahead is allowed for that reason; anything later, or
-- before 2000, is a mistake.

create table public.recipe_cooked (
  recipe_id uuid not null references public.recipes (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  cooked_on date not null,
  created_at timestamptz not null default now(),
  primary key (recipe_id, user_id, cooked_on),
  constraint recipe_cooked_day_plausible
    check (cooked_on >= date '2000-01-01' and cooked_on <= current_date + 1)
);

create index recipe_cooked_user_idx on public.recipe_cooked (user_id, recipe_id);

alter table public.recipe_cooked enable row level security;

revoke all on public.recipe_cooked from anon, authenticated;
grant select, insert, delete on public.recipe_cooked to authenticated;
grant all on public.recipe_cooked to service_role;

create policy recipe_cooked_select on public.recipe_cooked
  for select to authenticated
  using (user_id = auth.uid());

-- The recipe must be one the person may read: the subselect runs under
-- recipes_select, so a connected account's recipe counts and a stranger's not.
create policy recipe_cooked_insert on public.recipe_cooked
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.recipes r where r.id = recipe_id)
  );

create policy recipe_cooked_delete on public.recipe_cooked
  for delete to authenticated
  using (user_id = auth.uid());

-- Computed fields: `select *, last_cooked, cooked_count` on recipes gives each
-- row the reader's own history. Under the service key there is no reader:
-- null and 0. A realtime row has neither.
create or replace function public.last_cooked(r public.recipes)
returns date
language sql
stable
set search_path = ''
as $$
  select max(c.cooked_on)
    from public.recipe_cooked c
   where c.recipe_id = r.id
     and c.user_id = auth.uid()
$$;

create or replace function public.cooked_count(r public.recipes)
returns integer
language sql
stable
set search_path = ''
as $$
  select count(*)::integer
    from public.recipe_cooked c
   where c.recipe_id = r.id
     and c.user_id = auth.uid()
$$;

revoke all on function public.last_cooked(public.recipes) from public, anon;
revoke all on function public.cooked_count(public.recipes) from public, anon;
grant execute on function public.last_cooked(public.recipes) to authenticated, service_role;
grant execute on function public.cooked_count(public.recipes) to authenticated, service_role;

-- The usage report (0075): marking a recipe as cooked is activity, like
-- saving anything else. The function as 0075 defined it, plus that one source.
create or replace function public.admin_usage(p_days integer default 30)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with b as (
    select d.days,
           d.today,
           d.today - (d.days - 1) as first_day,
           ((d.today - (d.days - 1))::timestamp at time zone 'utc') as period_start,
           -- Eight weeks, Monday to Sunday, the current one last.
           (date_trunc('week', d.today::timestamp)::date - 49) as first_week
      from (select greatest(1, least(coalesce(p_days, 30), 90)) as days,
                   (now() at time zone 'utc')::date as today) d
  ),
  activity as (
    select distinct a.user_id, a.day
      from (
        select o.user_id, o.day from public.app_opens o
        union all select u.user_id, u.day from public.ai_usage u
        union all select r.user_id, (r.created_at at time zone 'utc')::date from public.recipes r
        union all select i.user_id, (i.created_at at time zone 'utc')::date from public.recipe_imports i
        union all select g.user_id, (g.created_at at time zone 'utc')::date from public.gemini_logs g
                   where g.endpoint <> 'health-check'
        union all select m.user_id, (m.created_at at time zone 'utc')::date from public.meal_plan m
        union all select s.user_id, (s.created_at at time zone 'utc')::date from public.shopping_list s
        union all select p.user_id, (p.created_at at time zone 'utc')::date from public.pantry_items p
        union all select t.user_id, (t.updated_at at time zone 'utc')::date from public.recipe_ratings t
        union all select c.user_id, (c.created_at at time zone 'utc')::date from public.collections c
        union all select h.sender_id, (h.created_at at time zone 'utc')::date from public.recipe_shares h
        union all select l.requester_id, (l.created_at at time zone 'utc')::date from public.account_links l
        union all select k.user_id, (k.created_at at time zone 'utc')::date from public.recipe_cooked k
      ) a, b
     where a.user_id is not null
       and a.day >= least(b.first_day, b.first_week)
  ),
  in_period as (
    select a.user_id, a.day from activity a, b where a.day >= b.first_day
  ),
  logs as (
    select g.user_id, g.endpoint, g.status
      from public.gemini_logs g, b
     where g.created_at >= b.period_start
       and g.endpoint <> 'health-check'
  )
  select jsonb_build_object(
    'days', b.days,
    'first_day', b.first_day,
    'today', b.today,
    'tracking_since', (select min(o.day) from public.app_opens o),
    'totals', jsonb_build_object(
      'active_people', (select count(distinct p.user_id) from in_period p),
      'recipes_added', (select count(*) from public.recipes r where r.created_at >= b.period_start),
      -- find-image is an Unsplash search, not AI (shared/usage.ts).
      'ai_calls', (select count(*) from logs l where l.endpoint <> 'find-image'),
      'iphone_imports', (select count(*) from public.recipe_imports i where i.created_at >= b.period_start),
      'shares_sent', (select count(*) from public.recipe_shares h where h.created_at >= b.period_start),
      'connections_made', (select count(*) from public.account_links l where l.accepted_at >= b.period_start)
    ),
    'weeks', (
      select coalesce(jsonb_agg(w order by w.week_start), '[]'::jsonb)
        from (
          select ws::date as week_start,
                 (select count(distinct a.user_id) from activity a
                   where a.day >= ws::date and a.day < ws::date + 7) as active_people,
                 (select count(*) from public.recipes r
                   where r.created_at >= (ws at time zone 'utc')
                     and r.created_at < ((ws + interval '7 days') at time zone 'utc')) as recipes_added
            from generate_series(b.first_week::timestamp, b.today::timestamp, interval '7 days') ws
        ) w
    ),
    'features', (
      select coalesce(jsonb_agg(f order by f.calls desc, f.endpoint), '[]'::jsonb)
        from (
          select l.endpoint,
                 count(*) as calls,
                 count(distinct l.user_id) as people,
                 count(*) filter (where l.status = 'error') as failed
            from logs l
           group by l.endpoint
        ) f
    ),
    'imports', (
      select coalesce(jsonb_agg(x order by x.count desc, x.source), '[]'::jsonb)
        from (
          select i.source,
                 count(*) as count,
                 count(*) filter (where i.status = 'failed') as failed
            from public.recipe_imports i
           where i.created_at >= b.period_start
           group by i.source
        ) x
    ),
    'people', (
      select coalesce(jsonb_agg(p order by p.last_active desc nulls last, p.email), '[]'::jsonb)
        from (
          select u.id,
                 u.email,
                 u.created_at,
                 u.last_sign_in_at,
                 (select max(a.day) from activity a where a.user_id = u.id) as last_active,
                 (select count(*) from in_period p where p.user_id = u.id) as active_days,
                 (select count(*) from public.recipes r where r.user_id = u.id) as recipes_total,
                 (select count(*) from public.recipes r
                   where r.user_id = u.id and r.created_at >= b.period_start) as recipes_added,
                 (select count(*) from logs l
                   where l.user_id = u.id and l.endpoint <> 'find-image') as ai_calls
            from auth.users u
           order by last_active desc nulls last, u.email
           limit 200
        ) p
    )
  )
  from b;
$$;

revoke all on function public.admin_usage(integer) from public, anon, authenticated;
grant execute on function public.admin_usage(integer) to service_role;
