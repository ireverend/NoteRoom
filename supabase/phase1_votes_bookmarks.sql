-- NoteRoom - Phase 1 SQL Setup: Private Votes & Private Bookmarks
-- Run this entire script once in Supabase Dashboard -> SQL Editor (after Steps 1–7 & Polish Round 1).
--
-- Security design:
-- 1. public.votes is completely private: ALL privileges are revoked from public, anon, and authenticated,
--    and RLS is enabled with zero direct policies. Nobody (not even authors or admins) can query who voted.
-- 2. Voting happens exclusively through public.cast_vote(target_type, target_id, vote_value), which:
--    - Verifies caller is a member of the item's course
--    - Blocks voting on your own post or comment
--    - Enforces a database rate limit (60 vote actions per user per hour)
--    - Never leaks anonymous author identity or any voter identity
--    - Returns only (net_score, user_vote)
-- 3. get_course_posts(), get_course_comments(), and get_post_comments() are updated to include
--    net_score (aggregate total) and user_vote (caller's own vote only: -1, 0, or 1), while preserving
--    all Step 6 anonymity rules.
-- 4. public.bookmarks is strictly private to each user (RLS user_id = auth.uid(), anon revoked,
--    only posts in courses the user belongs to can be bookmarked, and deleting a post cascades its bookmarks).

-- ============================================================================
-- 1. Private votes table & rate-limit table (zero direct client access)
-- ============================================================================

create table if not exists public.votes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  target_type text not null check (target_type in ('post', 'comment')),
  target_id uuid not null,
  value smallint not null check (value in (-1, 1)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint votes_one_per_user_per_item unique (user_id, target_type, target_id)
);

create index if not exists idx_votes_target
  on public.votes (target_type, target_id);

create index if not exists idx_votes_user_created
  on public.votes (user_id, created_at desc);

create table if not exists public.vote_rate_limit_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists idx_vote_rate_limit_user_created
  on public.vote_rate_limit_events (user_id, created_at desc);

-- Lock down both tables completely: no role can read/write directly (not even admins)
revoke all on table public.votes from public, anon, authenticated;
revoke all on table public.vote_rate_limit_events from public, anon, authenticated;

alter table public.votes enable row level security;
alter table public.vote_rate_limit_events enable row level security;

-- Clean up orphan votes automatically when a post or comment is deleted
create or replace function public.cleanup_post_votes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.votes
  where target_type = 'post'
    and target_id = old.id;
  return old;
end;
$$;

create or replace function public.cleanup_comment_votes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.votes
  where target_type = 'comment'
    and target_id = old.id;
  return old;
end;
$$;

revoke all on function public.cleanup_post_votes() from public, anon, authenticated;
revoke all on function public.cleanup_comment_votes() from public, anon, authenticated;

drop trigger if exists trg_cleanup_post_votes on public.posts;
create trigger trg_cleanup_post_votes
  after delete on public.posts
  for each row
  execute function public.cleanup_post_votes();

drop trigger if exists trg_cleanup_comment_votes on public.comments;
create trigger trg_cleanup_comment_votes
  after delete on public.comments
  for each row
  execute function public.cleanup_comment_votes();

-- ============================================================================
-- 2. Secure cast_vote() RPC (authenticated members only, rate-limited)
-- ============================================================================

create or replace function public.cast_vote(
  target_type_in text,
  target_id_in uuid,
  vote_value smallint
)
returns table (
  net_score integer,
  user_vote smallint
)
language plpgsql
security definer
set search_path = public
as $$
declare
  caller_id uuid := auth.uid();
  target_course_id uuid;
  target_author_id uuid;
  recent_votes integer;
  computed_score integer;
  computed_user_vote smallint;
begin
  if caller_id is null then
    raise exception 'Authentication required.'
      using errcode = 'insufficient_privilege';
  end if;

  if target_type_in not in ('post', 'comment') or target_id_in is null then
    raise exception 'Invalid vote target.'
      using errcode = 'check_violation';
  end if;

  if vote_value not in (-1, 0, 1) then
    raise exception 'Vote value must be -1, 0, or 1.'
      using errcode = 'check_violation';
  end if;

  if target_type_in = 'post' then
    select p.course_id, p.author_id
    into target_course_id, target_author_id
    from public.posts p
    where p.id = target_id_in;
  else
    select p.course_id, c.author_id
    into target_course_id, target_author_id
    from public.comments c
    join public.posts p on p.id = c.post_id
    where c.id = target_id_in;
  end if;

  if target_course_id is null or not public.is_course_member(target_course_id) then
    raise exception 'Not allowed to vote on this item.'
      using errcode = 'insufficient_privilege';
  end if;

  if target_author_id = caller_id then
    raise exception 'You cannot vote on your own content.'
      using errcode = 'check_violation';
  end if;

  -- Enforce rate limit: max 60 vote actions per user per hour
  select count(*)::integer
  into recent_votes
  from public.vote_rate_limit_events e
  where e.user_id = caller_id
    and e.created_at > now() - interval '1 hour';

  if recent_votes >= 60 then
    raise exception 'Vote rate limit exceeded (maximum 60 votes per hour).'
      using errcode = 'check_violation';
  end if;

  insert into public.vote_rate_limit_events (user_id)
  values (caller_id);

  delete from public.vote_rate_limit_events e
  where e.user_id = caller_id
    and e.created_at < now() - interval '24 hours';

  if vote_value = 0 then
    delete from public.votes v
    where v.user_id = caller_id
      and v.target_type = target_type_in
      and v.target_id = target_id_in;
  else
    insert into public.votes (user_id, target_type, target_id, value, updated_at)
    values (caller_id, target_type_in, target_id_in, vote_value, now())
    on conflict (user_id, target_type, target_id)
    do update
      set value = excluded.value,
          updated_at = now();
  end if;

  select coalesce(sum(v.value), 0)::integer
  into computed_score
  from public.votes v
  where v.target_type = target_type_in
    and v.target_id = target_id_in;

  select coalesce(
    (
      select v.value
      from public.votes v
      where v.user_id = caller_id
        and v.target_type = target_type_in
        and v.target_id = target_id_in
    ),
    0::smallint
  )
  into computed_user_vote;

  return query select computed_score, computed_user_vote;
end;
$$;

revoke all on function public.cast_vote(text, uuid, smallint) from public, anon;
grant execute on function public.cast_vote(text, uuid, smallint) to authenticated;

-- ============================================================================
-- 3. Update feed RPCs to return net_score & caller's user_vote (anonymity preserved)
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

drop function if exists public.get_course_comments(uuid);

create function public.get_course_comments(target_course_id uuid)
returns table (
  id uuid,
  post_id uuid,
  author_id uuid,
  author_display_name text,
  is_anonymous boolean,
  is_own boolean,
  body text,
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
    c.id,
    c.post_id,
    case
      when not c.is_anonymous or c.author_id = caller_id or caller_is_admin
        then c.author_id
      else null
    end as author_id,
    case
      when not c.is_anonymous or caller_is_admin
        then coalesce(nullif(trim(pr.display_name), ''), '')
      else null
    end as author_display_name,
    c.is_anonymous,
    (c.author_id = caller_id) as is_own,
    c.body,
    c.created_at,
    c.updated_at,
    coalesce(vs.net_score, 0)::integer as net_score,
    coalesce(uv.value, 0::smallint) as user_vote
  from public.comments c
  join public.posts p on p.id = c.post_id
  left join public.profiles pr on pr.id = c.author_id
  left join (
    select v.target_id, sum(v.value)::integer as net_score
    from public.votes v
    where v.target_type = 'comment'
    group by v.target_id
  ) vs on vs.target_id = c.id
  left join public.votes uv
    on uv.target_type = 'comment'
    and uv.target_id = c.id
    and uv.user_id = caller_id
  where p.course_id = target_course_id
  order by c.created_at asc;
end;
$$;

drop function if exists public.get_post_comments(uuid);

create function public.get_post_comments(target_post_id uuid)
returns table (
  id uuid,
  post_id uuid,
  author_id uuid,
  author_display_name text,
  is_anonymous boolean,
  is_own boolean,
  body text,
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
  parent_course_id uuid;
begin
  if caller_id is null then
    return;
  end if;

  select p.course_id
  into parent_course_id
  from public.posts p
  where p.id = target_post_id;

  if parent_course_id is null then
    return;
  end if;

  caller_is_admin := public.is_admin();

  if not (public.is_course_member(parent_course_id) or caller_is_admin) then
    return;
  end if;

  return query
  select
    c.id,
    c.post_id,
    case
      when not c.is_anonymous or c.author_id = caller_id or caller_is_admin
        then c.author_id
      else null
    end as author_id,
    case
      when not c.is_anonymous or caller_is_admin
        then coalesce(nullif(trim(pr.display_name), ''), '')
      else null
    end as author_display_name,
    c.is_anonymous,
    (c.author_id = caller_id) as is_own,
    c.body,
    c.created_at,
    c.updated_at,
    coalesce(vs.net_score, 0)::integer as net_score,
    coalesce(uv.value, 0::smallint) as user_vote
  from public.comments c
  left join public.profiles pr on pr.id = c.author_id
  left join (
    select v.target_id, sum(v.value)::integer as net_score
    from public.votes v
    where v.target_type = 'comment'
    group by v.target_id
  ) vs on vs.target_id = c.id
  left join public.votes uv
    on uv.target_type = 'comment'
    and uv.target_id = c.id
    and uv.user_id = caller_id
  where c.post_id = target_post_id
  order by c.created_at asc;
end;
$$;

revoke all on function public.get_course_posts(uuid) from public, anon;
grant execute on function public.get_course_posts(uuid) to authenticated;

revoke all on function public.get_course_comments(uuid) from public, anon;
grant execute on function public.get_course_comments(uuid) to authenticated;

revoke all on function public.get_post_comments(uuid) from public, anon;
grant execute on function public.get_post_comments(uuid) to authenticated;

-- ============================================================================
-- 4. Private bookmarks table (explicit GRANTs, anon revoked, RLS on)
-- ============================================================================

create table if not exists public.bookmarks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  post_id uuid not null references public.posts(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint bookmarks_one_per_user_per_post unique (user_id, post_id)
);

create index if not exists idx_bookmarks_user_created
  on public.bookmarks (user_id, created_at desc);

create index if not exists idx_bookmarks_post
  on public.bookmarks (post_id);

-- Safe helper checking course membership for a post without exposing author_id
create or replace function public.can_bookmark_post(target_post_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null and exists (
    select 1
    from public.posts p
    where p.id = target_post_id
      and public.is_course_member(p.course_id)
  );
$$;

revoke all on function public.can_bookmark_post(uuid) from public, anon;
grant execute on function public.can_bookmark_post(uuid) to authenticated;

revoke all on table public.bookmarks from public, anon, authenticated;
grant usage on schema public to authenticated;

grant select (id, user_id, post_id, created_at)
  on table public.bookmarks to authenticated;
grant insert (user_id, post_id)
  on table public.bookmarks to authenticated;
grant delete on table public.bookmarks to authenticated;

alter table public.bookmarks enable row level security;

drop policy if exists "Users can read their own bookmarks" on public.bookmarks;
create policy "Users can read their own bookmarks"
  on public.bookmarks
  for select
  to authenticated
  using (user_id = auth.uid());

drop policy if exists "Course members can bookmark posts in their courses" on public.bookmarks;
create policy "Course members can bookmark posts in their courses"
  on public.bookmarks
  for insert
  to authenticated
  with check (
    user_id = auth.uid()
    and public.can_bookmark_post(post_id)
  );

drop policy if exists "Users can remove their own bookmarks" on public.bookmarks;
create policy "Users can remove their own bookmarks"
  on public.bookmarks
  for delete
  to authenticated
  using (user_id = auth.uid());
