-- NoteRoom - Build Step 4 SQL Setup: Flat Comments on Posts
-- Run this entire script once in Supabase Dashboard -> SQL Editor (after Steps 1–3).
--
-- What this script sets up:
-- 1. public.comments: id, post_id (ON DELETE CASCADE), author_id, body (1..2000 chars, non-empty),
--    is_anonymous (boolean default false, no UI yet), created_at, updated_at.
-- 2. Database-enforced rate limit: max 30 comments per user per hour via internal
--    public.comment_rate_limit_events table (zero direct user access).
-- 3. Least-privilege SQL GRANTs (revoking everything from public and anon) + Row Level Security
--    using existing public.is_admin() and public.is_course_member(), resolving course via public.posts.
-- 4. Safe read RPCs (get_course_comments, get_post_comments) returning ONLY author display_name
--    from public.profiles for users in the same course — never exposing emails or other profile fields.

-- ============================================================================
-- 1. Create tables: comments and internal comment_rate_limit_events
-- ============================================================================

create table if not exists public.comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  body text not null
    constraint comments_body_length_check
      check (char_length(trim(body)) >= 1 and char_length(body) <= 2000),
  is_anonymous boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_comments_post_created
  on public.comments (post_id, created_at asc);

create index if not exists idx_comments_author_created
  on public.comments (author_id, created_at desc);

-- Internal rate-limit log (prevents delete-and-recomment bypass; no direct user access)
create table if not exists public.comment_rate_limit_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists idx_comment_rate_limit_user_time
  on public.comment_rate_limit_events (user_id, created_at desc);

-- ============================================================================
-- 2. Triggers on public.comments
-- ============================================================================

drop trigger if exists trg_comments_updated_at on public.comments;

create trigger trg_comments_updated_at
  before update on public.comments
  for each row
  execute function public.set_updated_at();

-- Trim body & enforce max 30 comments per user per hour on INSERT
create or replace function public.enforce_comment_insert_rules()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  recent_comments integer;
begin
  new.body := trim(coalesce(new.body, ''));
  new.is_anonymous := false;

  select count(*)::integer
  into recent_comments
  from public.comment_rate_limit_events e
  where e.user_id = new.author_id
    and e.created_at > now() - interval '1 hour';

  if recent_comments >= 30 then
    raise exception 'Comment rate limit exceeded (maximum 30 comments per hour).'
      using errcode = 'check_violation';
  end if;

  insert into public.comment_rate_limit_events (user_id)
  values (new.author_id);

  delete from public.comment_rate_limit_events e
  where e.user_id = new.author_id
    and e.created_at < now() - interval '24 hours';

  return new;
end;
$$;

drop trigger if exists trg_comments_before_insert on public.comments;

create trigger trg_comments_before_insert
  before insert on public.comments
  for each row
  execute function public.enforce_comment_insert_rules();

-- Trim body & forbid modifying immutable fields on UPDATE
create or replace function public.enforce_comment_update_rules()
returns trigger
language plpgsql
as $$
begin
  if new.post_id is distinct from old.post_id
     or new.author_id is distinct from old.author_id
     or new.is_anonymous is distinct from old.is_anonymous
     or new.created_at is distinct from old.created_at then
    raise exception 'Cannot modify immutable comment fields.'
      using errcode = 'insufficient_privilege';
  end if;

  new.body := trim(coalesce(new.body, ''));
  return new;
end;
$$;

drop trigger if exists trg_comments_before_update on public.comments;

create trigger trg_comments_before_update
  before update on public.comments
  for each row
  execute function public.enforce_comment_update_rules();

-- ============================================================================
-- 3. Safe comment read RPCs (display_name only, never exposing emails/profiles)
-- ============================================================================

create or replace function public.get_course_comments(target_course_id uuid)
returns table (
  id uuid,
  post_id uuid,
  author_id uuid,
  author_display_name text,
  body text,
  created_at timestamptz,
  updated_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    return;
  end if;

  if not (public.is_course_member(target_course_id) or public.is_admin()) then
    return;
  end if;

  return query
  select
    c.id,
    c.post_id,
    c.author_id,
    coalesce(nullif(trim(pr.display_name), ''), '') as author_display_name,
    c.body,
    c.created_at,
    c.updated_at
  from public.comments c
  join public.posts p on p.id = c.post_id
  left join public.profiles pr on pr.id = c.author_id
  where p.course_id = target_course_id
  order by c.created_at asc;
end;
$$;

create or replace function public.get_post_comments(target_post_id uuid)
returns table (
  id uuid,
  post_id uuid,
  author_id uuid,
  author_display_name text,
  body text,
  created_at timestamptz,
  updated_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  parent_course_id uuid;
begin
  if auth.uid() is null then
    return;
  end if;

  select p.course_id
  into parent_course_id
  from public.posts p
  where p.id = target_post_id;

  if parent_course_id is null then
    return;
  end if;

  if not (public.is_course_member(parent_course_id) or public.is_admin()) then
    return;
  end if;

  return query
  select
    c.id,
    c.post_id,
    c.author_id,
    coalesce(nullif(trim(pr.display_name), ''), '') as author_display_name,
    c.body,
    c.created_at,
    c.updated_at
  from public.comments c
  left join public.profiles pr on pr.id = c.author_id
  where c.post_id = target_post_id
  order by c.created_at asc;
end;
$$;

-- ============================================================================
-- 4. Explicit least-privilege GRANTs and REVOKEs
-- ============================================================================

revoke all on table public.comments from public, anon, authenticated;
revoke all on table public.comment_rate_limit_events from public, anon, authenticated;

grant usage on schema public to authenticated;

-- comments: column-restricted grants (is_anonymous not writable by clients in Step 4)
grant select (id, post_id, author_id, body, is_anonymous, created_at, updated_at)
  on table public.comments to authenticated;
grant insert (post_id, author_id, body)
  on table public.comments to authenticated;
grant update (body)
  on table public.comments to authenticated;
grant delete on table public.comments to authenticated;

-- Internal trigger functions: revoke direct execution
revoke all on function public.enforce_comment_insert_rules() from public, anon, authenticated;
revoke all on function public.enforce_comment_update_rules() from public, anon, authenticated;

-- Read RPCs: authenticated only
revoke all on function public.get_course_comments(uuid) from public, anon;
grant execute on function public.get_course_comments(uuid) to authenticated;

revoke all on function public.get_post_comments(uuid) from public, anon;
grant execute on function public.get_post_comments(uuid) to authenticated;

-- ============================================================================
-- 5. Enable Row Level Security (RLS) on comments & comment_rate_limit_events
-- ============================================================================

alter table public.comments enable row level security;
alter table public.comment_rate_limit_events enable row level security;

drop policy if exists "Course members and admins can read comments" on public.comments;
create policy "Course members and admins can read comments"
  on public.comments
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.posts p
      where p.id = post_id
        and (public.is_course_member(p.course_id) or public.is_admin())
    )
  );

drop policy if exists "Course members can create their own comments" on public.comments;
create policy "Course members can create their own comments"
  on public.comments
  for insert
  to authenticated
  with check (
    author_id = auth.uid()
    and exists (
      select 1
      from public.posts p
      where p.id = post_id
        and public.is_course_member(p.course_id)
    )
  );

drop policy if exists "Authors can edit their own comments" on public.comments;
create policy "Authors can edit their own comments"
  on public.comments
  for update
  to authenticated
  using (
    author_id = auth.uid()
    and exists (
      select 1
      from public.posts p
      where p.id = post_id
        and public.is_course_member(p.course_id)
    )
  )
  with check (
    author_id = auth.uid()
    and exists (
      select 1
      from public.posts p
      where p.id = post_id
        and public.is_course_member(p.course_id)
    )
  );

drop policy if exists "Authors and admins can delete comments" on public.comments;
create policy "Authors and admins can delete comments"
  on public.comments
  for delete
  to authenticated
  using (author_id = auth.uid() or public.is_admin());
