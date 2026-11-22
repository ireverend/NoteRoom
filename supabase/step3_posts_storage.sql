-- NoteRoom - Build Step 3 SQL Setup: Posts, Post Files, Rate Limit, and Private Storage
-- Run this entire script once in Supabase Dashboard -> SQL Editor (after Steps 1 & 2).
--
-- What this script sets up:
-- 1. public.posts: id, course_id, author_id, title (<=120), body (<=10,000),
--    week (1..20), topic (<=60), created_at, updated_at.
-- 2. public.post_files: id, post_id, storage_path, file_type, size (<=10 MB), created_at,
--    with a database trigger enforcing max 5 files per post and valid course/author path prefix.
-- 3. Database-enforced rate limit: max 20 posts per user per hour.
-- 4. Least-privilege SQL GRANTs (revoking everything from anon/public) + Row Level Security
--    using existing public.is_admin() and public.is_course_member().
-- 5. Private Supabase Storage bucket 'course-files' enforcing JPG/PNG/WebP/PDF only and 10 MB max,
--    with storage.objects RLS policies restricting read/upload to course members and delete to own uploads (or admins).

-- ============================================================================
-- 1. Helper: safe UUID parser for storage paths
-- ============================================================================

create or replace function public.try_parse_uuid(input text)
returns uuid
language plpgsql
immutable
as $$
begin
  if input is null or input !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return null;
  end if;
  return input::uuid;
end;
$$;

revoke all on function public.try_parse_uuid(text) from public, anon;
grant execute on function public.try_parse_uuid(text) to authenticated;

-- ============================================================================
-- 2. Create tables: posts, post_files, and internal post_rate_limit_events
-- ============================================================================

create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  title text not null
    constraint posts_title_length_check check (char_length(trim(title)) between 1 and 120),
  body text not null default ''
    constraint posts_body_length_check check (char_length(body) <= 10000),
  week smallint not null
    constraint posts_week_range_check check (week between 1 and 20),
  topic text not null
    constraint posts_topic_length_check check (char_length(trim(topic)) between 1 and 60),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_posts_course_created
  on public.posts (course_id, created_at desc);

create index if not exists idx_posts_course_week
  on public.posts (course_id, week);

create index if not exists idx_posts_author_created
  on public.posts (author_id, created_at desc);

create table if not exists public.post_files (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  storage_path text not null unique,
  file_type text not null
    constraint post_files_type_check
      check (file_type in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')),
  size integer not null
    constraint post_files_size_check check (size > 0 and size <= 10485760),
  created_at timestamptz not null default now()
);

create index if not exists idx_post_files_post_id
  on public.post_files (post_id, created_at asc);

-- Internal rate-limit log (prevents delete-and-repost bypass; no direct user access)
create table if not exists public.post_rate_limit_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists idx_post_rate_limit_user_time
  on public.post_rate_limit_events (user_id, created_at desc);

-- ============================================================================
-- 3. Triggers for posts and post_files
-- ============================================================================

-- Keep updated_at current on post edits
drop trigger if exists trg_posts_updated_at on public.posts;

create trigger trg_posts_updated_at
  before update on public.posts
  for each row
  execute function public.set_updated_at();

-- Trim fields & enforce max 20 posts per user per hour on INSERT
create or replace function public.enforce_post_insert_rules()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  recent_posts integer;
begin
  new.title := trim(coalesce(new.title, ''));
  new.topic := trim(coalesce(new.topic, ''));
  new.body := coalesce(new.body, '');

  select count(*)::integer
  into recent_posts
  from public.post_rate_limit_events e
  where e.user_id = new.author_id
    and e.created_at > now() - interval '1 hour';

  if recent_posts >= 20 then
    raise exception 'Post rate limit exceeded (maximum 20 posts per hour).'
      using errcode = 'check_violation';
  end if;

  insert into public.post_rate_limit_events (user_id)
  values (new.author_id);

  -- Clean up old events older than 24 hours for this user
  delete from public.post_rate_limit_events e
  where e.user_id = new.author_id
    and e.created_at < now() - interval '24 hours';

  return new;
end;
$$;

drop trigger if exists trg_posts_before_insert on public.posts;

create trigger trg_posts_before_insert
  before insert on public.posts
  for each row
  execute function public.enforce_post_insert_rules();

-- Trim fields & forbid changing immutable columns on UPDATE
create or replace function public.enforce_post_update_rules()
returns trigger
language plpgsql
as $$
begin
  if new.course_id is distinct from old.course_id
     or new.author_id is distinct from old.author_id
     or new.created_at is distinct from old.created_at then
    raise exception 'Cannot modify immutable post fields.'
      using errcode = 'insufficient_privilege';
  end if;

  new.title := trim(coalesce(new.title, ''));
  new.topic := trim(coalesce(new.topic, ''));
  new.body := coalesce(new.body, '');
  return new;
end;
$$;

drop trigger if exists trg_posts_before_update on public.posts;

create trigger trg_posts_before_update
  before update on public.posts
  for each row
  execute function public.enforce_post_update_rules();

-- Enforce max 5 files per post AND validate storage_path belongs to course/author
create or replace function public.enforce_post_file_rules()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  parent_post record;
  existing_count integer;
  expected_prefix text;
begin
  select p.course_id, p.author_id
  into parent_post
  from public.posts p
  where p.id = new.post_id;

  if not found then
    raise exception 'Post not found.'
      using errcode = 'foreign_key_violation';
  end if;

  expected_prefix := parent_post.course_id::text || '/' || parent_post.author_id::text || '/';

  if position(expected_prefix in coalesce(new.storage_path, '')) <> 1
     or position('..' in new.storage_path) > 0 then
    raise exception 'Invalid file storage path.'
      using errcode = 'check_violation';
  end if;

  select count(*)::integer
  into existing_count
  from public.post_files f
  where f.post_id = new.post_id;

  if existing_count >= 5 then
    raise exception 'Maximum 5 files per post.'
      using errcode = 'check_violation';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_post_files_before_insert on public.post_files;

create trigger trg_post_files_before_insert
  before insert on public.post_files
  for each row
  execute function public.enforce_post_file_rules();

-- ============================================================================
-- 4. Room posts feed RPC (returns safe author display names without exposing profiles)
-- ============================================================================

create or replace function public.get_course_posts(target_course_id uuid)
returns table (
  id uuid,
  course_id uuid,
  author_id uuid,
  author_display_name text,
  title text,
  body text,
  week smallint,
  topic text,
  created_at timestamptz,
  updated_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public, auth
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
    p.id,
    p.course_id,
    p.author_id,
    coalesce(
      nullif(trim(pr.display_name), ''),
      split_part(coalesce(u.email::text, ''), '@', 1)
    ) as author_display_name,
    p.title,
    p.body,
    p.week,
    p.topic,
    p.created_at,
    p.updated_at
  from public.posts p
  left join public.profiles pr on pr.id = p.author_id
  left join auth.users u on u.id = p.author_id
  where p.course_id = target_course_id
  order by p.created_at desc;
end;
$$;

-- ============================================================================
-- 5. Explicit least-privilege GRANTs and REVOKEs
-- ============================================================================

revoke all on table public.posts from public, anon, authenticated;
revoke all on table public.post_files from public, anon, authenticated;
revoke all on table public.post_rate_limit_events from public, anon, authenticated;

grant usage on schema public to authenticated;

-- posts: column-restricted grants
grant select (id, course_id, author_id, title, body, week, topic, created_at, updated_at)
  on table public.posts to authenticated;
grant insert (course_id, author_id, title, body, week, topic)
  on table public.posts to authenticated;
grant update (title, body, week, topic)
  on table public.posts to authenticated;
grant delete on table public.posts to authenticated;

-- post_files: column-restricted grants (no UPDATE needed)
grant select (id, post_id, storage_path, file_type, size, created_at)
  on table public.post_files to authenticated;
grant insert (post_id, storage_path, file_type, size)
  on table public.post_files to authenticated;
grant delete on table public.post_files to authenticated;

-- Internal trigger functions: revoke direct execution
revoke all on function public.enforce_post_insert_rules() from public, anon, authenticated;
revoke all on function public.enforce_post_update_rules() from public, anon, authenticated;
revoke all on function public.enforce_post_file_rules() from public, anon, authenticated;

-- Room feed RPC: authenticated only
revoke all on function public.get_course_posts(uuid) from public, anon;
grant execute on function public.get_course_posts(uuid) to authenticated;

-- ============================================================================
-- 6. Enable Row Level Security (RLS) on all Step 3 tables
-- ============================================================================

alter table public.posts enable row level security;
alter table public.post_files enable row level security;
alter table public.post_rate_limit_events enable row level security;

-- posts policies
drop policy if exists "Course members and admins can read posts" on public.posts;
create policy "Course members and admins can read posts"
  on public.posts
  for select
  to authenticated
  using (public.is_course_member(course_id) or public.is_admin());

drop policy if exists "Course members can create their own posts" on public.posts;
create policy "Course members can create their own posts"
  on public.posts
  for insert
  to authenticated
  with check (public.is_course_member(course_id) and author_id = auth.uid());

drop policy if exists "Authors can edit their own posts" on public.posts;
create policy "Authors can edit their own posts"
  on public.posts
  for update
  to authenticated
  using (author_id = auth.uid() and public.is_course_member(course_id))
  with check (author_id = auth.uid() and public.is_course_member(course_id));

drop policy if exists "Authors and admins can delete posts" on public.posts;
create policy "Authors and admins can delete posts"
  on public.posts
  for delete
  to authenticated
  using (author_id = auth.uid() or public.is_admin());

-- post_files policies
drop policy if exists "Course members and admins can read post files" on public.post_files;
create policy "Course members and admins can read post files"
  on public.post_files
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

drop policy if exists "Post authors can attach files to their own posts" on public.post_files;
create policy "Post authors can attach files to their own posts"
  on public.post_files
  for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.posts p
      where p.id = post_id
        and p.author_id = auth.uid()
        and public.is_course_member(p.course_id)
    )
  );

drop policy if exists "Authors and admins can remove post files" on public.post_files;
create policy "Authors and admins can remove post files"
  on public.post_files
  for delete
  to authenticated
  using (
    exists (
      select 1
      from public.posts p
      where p.id = post_id
        and (p.author_id = auth.uid() or public.is_admin())
    )
  );

-- ============================================================================
-- 7. Private Supabase Storage bucket & storage.objects RLS policies
-- ============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'course-files',
  'course-files',
  false,
  10485760,
  array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
)
on conflict (id) do update
  set public = false,
      file_size_limit = 10485760,
      allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

drop policy if exists "Course members and admins can read course files" on storage.objects;
create policy "Course members and admins can read course files"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'course-files'
    and (
      public.is_course_member(public.try_parse_uuid((storage.foldername(name))[1]))
      or public.is_admin()
    )
  );

drop policy if exists "Course members can upload to course folder" on storage.objects;
create policy "Course members can upload to course folder"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'course-files'
    and public.is_course_member(public.try_parse_uuid((storage.foldername(name))[1]))
    and (storage.foldername(name))[2] = auth.uid()::text
  );

drop policy if exists "Users can delete own uploads and admins can delete course files" on storage.objects;
create policy "Users can delete own uploads and admins can delete course files"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'course-files'
    and (
      ((storage.foldername(name))[2] = auth.uid()::text and owner = auth.uid())
      or public.is_admin()
    )
  );
