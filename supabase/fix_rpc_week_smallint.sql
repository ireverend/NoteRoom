-- NoteRoom - Bug Fix SQL: Fix Postgres 42804 (smallint vs integer) on week column
-- Run this entire script once in Supabase Dashboard -> SQL Editor.
--
-- Root cause found in live Postgres logs:
--   public.posts.week has type smallint (int2), while get_course_posts(),
--   get_my_activity_posts(), and get_my_activity_bookmarks() declared `week integer` (int4)
--   in RETURNS TABLE (...) and selected raw p.week.
--   Postgres rejected every call with SQLSTATE 42804:
--     "Returned type smallint does not match expected type integer"
--   That caused room feeds and Your Activity to return empty arrays (making rooms look
--   wiped even though all courses, posts, comments, files, and memberships were intact).
--
-- What this script fixes:
-- 1. Recreates get_course_posts(uuid), get_my_activity_posts(), and get_my_activity_bookmarks()
--    with `week smallint` matching public.posts.week, keeping all Step 6 anonymity rules,
--    Phase 1 private-vote aggregation, and explicit authenticated-only EXECUTE grants intact.
-- 2. Revokes stray table-level TRUNCATE / REFERENCES / TRIGGER privileges on public.profiles
--    from authenticated (keeping all required column SELECT/INSERT/UPDATE grants intact).

-- ============================================================================
-- 1. Fix get_course_posts(uuid): week smallint
-- ============================================================================

drop function if exists public.get_course_posts(uuid);

create function public.get_course_posts(target_course_id uuid)
returns table (
  id uuid,
  course_id uuid,
  author_id uuid,
  author_display_name text,
  is_anonymous boolean,
  is_own boolean,
  title text,
  body text,
  week smallint,
  category text,
  created_at timestamptz,
  updated_at timestamptz,
  net_score integer,
  user_vote smallint
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  caller_id uuid := auth.uid();
  caller_is_admin boolean;
begin
  if caller_id is null then
    return;
  end if;

  caller_is_admin := public.is_admin();

  if not (public.is_course_member(target_course_id) or caller_is_admin) then
    return;
  end if;

  return query
  select
    p.id,
    p.course_id,
    case
      when not p.is_anonymous or p.author_id = caller_id or caller_is_admin
        then p.author_id
      else null
    end as author_id,
    case
      when not p.is_anonymous or caller_is_admin
        then coalesce(nullif(trim(pr.display_name), ''), '')
      else null
    end as author_display_name,
    p.is_anonymous,
    (p.author_id = caller_id) as is_own,
    p.title,
    p.body,
    p.week,
    p.category,
    p.created_at,
    p.updated_at,
    coalesce(vs.net_score, 0)::integer as net_score,
    coalesce(uv.value, 0::smallint) as user_vote
  from public.posts p
  left join public.profiles pr on pr.id = p.author_id
  left join (
    select v.target_id, sum(v.value)::integer as net_score
    from public.votes v
    where v.target_type = 'post'
    group by v.target_id
  ) vs on vs.target_id = p.id
  left join public.votes uv
    on uv.target_type = 'post'
    and uv.target_id = p.id
    and uv.user_id = caller_id
  where p.course_id = target_course_id
  order by p.created_at desc;
end;
$$;

revoke all on function public.get_course_posts(uuid) from public, anon;
grant execute on function public.get_course_posts(uuid) to authenticated;

-- ============================================================================
-- 2. Fix get_my_activity_posts(): week smallint
-- ============================================================================

drop function if exists public.get_my_activity_posts();

create function public.get_my_activity_posts()
returns table (
  id uuid,
  course_id uuid,
  course_name text,
  title text,
  category text,
  week smallint,
  is_anonymous boolean,
  net_score integer,
  created_at timestamptz,
  can_open boolean
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  caller_id uuid := auth.uid();
  caller_is_admin boolean;
begin
  if caller_id is null then
    return;
  end if;

  caller_is_admin := public.is_admin();

  return query
  select
    p.id,
    p.course_id,
    coalesce(c.name, '') as course_name,
    p.title,
    p.category,
    p.week,
    p.is_anonymous,
    coalesce(vs.net_score, 0)::integer as net_score,
    p.created_at,
    (
      caller_is_admin
      or exists (
        select 1 from public.memberships m
        where m.course_id = p.course_id and m.user_id = caller_id
      )
    ) as can_open
  from public.posts p
  join public.courses c on c.id = p.course_id
  left join (
    select v.target_id, sum(v.value)::integer as net_score
    from public.votes v
    where v.target_type = 'post'
    group by v.target_id
  ) vs on vs.target_id = p.id
  where p.author_id = caller_id
  order by p.created_at desc;
end;
$$;

revoke all on function public.get_my_activity_posts() from public, anon;
grant execute on function public.get_my_activity_posts() to authenticated;

-- ============================================================================
-- 3. Fix get_my_activity_bookmarks(): week smallint
-- ============================================================================

drop function if exists public.get_my_activity_bookmarks();

create function public.get_my_activity_bookmarks()
returns table (
  post_id uuid,
  course_id uuid,
  course_name text,
  title text,
  body text,
  category text,
  week smallint,
  is_anonymous boolean,
  is_own boolean,
  author_display_name text,
  net_score integer,
  post_created_at timestamptz,
  bookmarked_at timestamptz,
  can_open boolean
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  caller_id uuid := auth.uid();
  caller_is_admin boolean;
begin
  if caller_id is null then
    return;
  end if;

  caller_is_admin := public.is_admin();

  return query
  select
    p.id as post_id,
    p.course_id,
    coalesce(c.name, '') as course_name,
    p.title,
    p.body,
    p.category,
    p.week,
    p.is_anonymous,
    (p.author_id = caller_id) as is_own,
    case
      when not p.is_anonymous or caller_is_admin
        then coalesce(nullif(trim(pr.display_name), ''), '')
      else null
    end as author_display_name,
    coalesce(vs.net_score, 0)::integer as net_score,
    p.created_at as post_created_at,
    b.created_at as bookmarked_at,
    (
      caller_is_admin
      or exists (
        select 1 from public.memberships m
        where m.course_id = p.course_id and m.user_id = caller_id
      )
    ) as can_open
  from public.bookmarks b
  join public.posts p on p.id = b.post_id
  join public.courses c on c.id = p.course_id
  left join public.profiles pr on pr.id = p.author_id
  left join (
    select v.target_id, sum(v.value)::integer as net_score
    from public.votes v
    where v.target_type = 'post'
    group by v.target_id
  ) vs on vs.target_id = p.id
  where b.user_id = caller_id
  order by b.created_at desc;
end;
$$;

revoke all on function public.get_my_activity_bookmarks() from public, anon;
grant execute on function public.get_my_activity_bookmarks() to authenticated;

-- ============================================================================
-- 4. Tighten stray default table privileges on public.profiles
-- ============================================================================

revoke truncate, references, trigger on table public.profiles from authenticated;
