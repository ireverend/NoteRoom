-- NoteRoom - Build Step 6 SQL Setup: Database-Enforced Optional Anonymous Posting & Commenting
-- Run this entire script once in Supabase Dashboard -> SQL Editor (after Steps 1–5).
--
-- How anonymity is enforced in the database (never relying on the frontend):
-- 1. Adds is_anonymous (boolean default false) to public.posts (existing posts stay false;
--    public.comments already has is_anonymous default false).
-- 2. REVOKES SELECT on author_id from `authenticated` on BOTH public.posts and public.comments.
--    Direct Supabase queries CANNOT read author_id or even filter WHERE author_id = <uuid>
--    (Postgres rejects both with 42501 permission denied).
-- 3. Replaces get_course_posts(), get_course_comments(), and get_post_comments() so that for
--    any anonymous item:
--    - Other normal members receive author_id = NULL, author_display_name = NULL, is_own = false.
--    - The author themself receives is_own = true (and their own author_id) so they can edit/delete.
--    - Admins receive the real author_id and real author_display_name, plus is_anonymous = true.
-- 4. Locks is_anonymous immutable after creation (not in UPDATE grants AND enforced in triggers),
--    so editing a post or comment can NEVER change anonymity or reveal the author.
-- 5. Removes user_id from Storage file paths (now course_id/post_id/<uuid>-...) so file paths
--    and signed URLs never leak the uploader's user_id, while keeping legacy Step 3 files readable
--    and deletable by their owner or admins.
-- 6. Updates admin_list_reports() to include target_is_anonymous (admin-only).

-- ============================================================================
-- 1. Add is_anonymous column to public.posts (existing posts stay false)
-- ============================================================================

alter table public.posts
  add column if not exists is_anonymous boolean not null default false;

-- ============================================================================
-- 2. Update triggers on public.posts and public.comments
-- ============================================================================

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
  new.category := lower(trim(coalesce(new.category, 'lecture_notes')));
  new.body := coalesce(new.body, '');
  new.is_anonymous := coalesce(new.is_anonymous, false);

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

  delete from public.post_rate_limit_events e
  where e.user_id = new.author_id
    and e.created_at < now() - interval '24 hours';

  return new;
end;
$$;

create or replace function public.enforce_post_update_rules()
returns trigger
language plpgsql
as $$
begin
  if new.course_id is distinct from old.course_id
     or new.author_id is distinct from old.author_id
     or new.is_anonymous is distinct from old.is_anonymous
     or new.created_at is distinct from old.created_at then
    raise exception 'Cannot modify immutable post fields.'
      using errcode = 'insufficient_privilege';
  end if;

  new.title := trim(coalesce(new.title, ''));
  new.category := lower(trim(coalesce(new.category, old.category)));
  new.body := coalesce(new.body, '');
  return new;
end;
$$;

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
  new.is_anonymous := coalesce(new.is_anonymous, false);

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

-- ============================================================================
-- 3. Remove user_id from Storage paths (new format: course_id/post_id/<uuid>...)
-- ============================================================================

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

  -- Storage path MUST be course_id/post_id/<filename> and MUST NOT contain author_id
  expected_prefix := parent_post.course_id::text || '/' || new.post_id::text || '/';

  if position(expected_prefix in coalesce(new.storage_path, '')) <> 1
     or position('..' in new.storage_path) > 0
     or position(parent_post.author_id::text in new.storage_path) > 0 then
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

-- Helper for storage INSERT policy: verifies path is course_id/post_id/... for caller's own post
create or replace function public.can_upload_post_file(object_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  caller_id uuid := auth.uid();
  parts text[];
  path_course_id uuid;
  path_post_id uuid;
begin
  if caller_id is null or object_name is null then
    return false;
  end if;

  parts := string_to_array(object_name, '/');
  if array_length(parts, 1) < 3 then
    return false;
  end if;

  path_course_id := public.try_parse_uuid(parts[1]);
  path_post_id := public.try_parse_uuid(parts[2]);

  if path_course_id is null or path_post_id is null then
    return false;
  end if;

  if not public.is_course_member(path_course_id) then
    return false;
  end if;

  return exists (
    select 1
    from public.posts p
    where p.id = path_post_id
      and p.course_id = path_course_id
      and p.author_id = caller_id
  );
end;
$$;

revoke all on function public.can_upload_post_file(text) from public, anon;
grant execute on function public.can_upload_post_file(text) to authenticated;

drop policy if exists "Course members can upload to course folder" on storage.objects;
create policy "Course members can upload to course folder"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'course-files'
    and public.can_upload_post_file(name)
  );

drop policy if exists "Users can delete own uploads and admins can delete course files" on storage.objects;
create policy "Users can delete own uploads and admins can delete course files"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'course-files'
    and (
      owner = auth.uid()
      or public.is_admin()
    )
  );

-- ============================================================================
-- 4. Anonymity-safe RPCs for reading posts and comments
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
  updated_at timestamptz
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
    p.updated_at
  from public.posts p
  left join public.profiles pr on pr.id = p.author_id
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
  updated_at timestamptz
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
    c.updated_at
  from public.comments c
  join public.posts p on p.id = c.post_id
  left join public.profiles pr on pr.id = c.author_id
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
  updated_at timestamptz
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
    c.updated_at
  from public.comments c
  left join public.profiles pr on pr.id = c.author_id
  where c.post_id = target_post_id
  order by c.created_at asc;
end;
$$;

-- ============================================================================
-- 5. Update admin_list_reports() to expose target_is_anonymous (admin only)
-- ============================================================================

drop function if exists public.admin_list_reports(text);

create function public.admin_list_reports(filter_status text default 'open')
returns table (
  id uuid,
  target_type text,
  target_id uuid,
  reason text,
  note text,
  status text,
  created_at timestamptz,
  resolved_at timestamptz,
  target_exists boolean,
  target_is_anonymous boolean,
  target_title text,
  target_body text,
  target_post_id uuid,
  course_id uuid,
  course_name text,
  author_id uuid,
  author_display_name text,
  author_email text,
  author_is_member boolean,
  reporter_display_name text,
  distinct_reporter_count integer
)
language plpgsql
stable
security definer
set search_path = public, auth
as $$
begin
  if not public.is_admin() then
    raise exception 'Admin access required.'
      using errcode = 'insufficient_privilege';
  end if;

  if filter_status not in ('open', 'resolved', 'dismissed') then
    filter_status := 'open';
  end if;

  return query
  select
    r.id,
    r.target_type,
    r.target_id,
    r.reason,
    r.note,
    r.status,
    r.created_at,
    r.resolved_at,
    ((r.target_type = 'post' and p.id is not null)
      or (r.target_type = 'comment' and c.id is not null)) as target_exists,
    coalesce(
      case when r.target_type = 'post' then p.is_anonymous else c.is_anonymous end,
      false
    ) as target_is_anonymous,
    coalesce(p.title, cp.title, '') as target_title,
    coalesce(
      case when r.target_type = 'post' then p.body else c.body end,
      ''
    ) as target_body,
    coalesce(p.id, c.post_id) as target_post_id,
    co.id as course_id,
    coalesce(co.name, '') as course_name,
    coalesce(p.author_id, c.author_id) as author_id,
    coalesce(
      nullif(trim(ap.display_name), ''),
      split_part(coalesce(au.email::text, ''), '@', 1),
      ''
    ) as author_display_name,
    coalesce(au.email::text, '') as author_email,
    (
      co.id is not null
      and coalesce(p.author_id, c.author_id) is not null
      and exists (
        select 1
        from public.memberships m
        where m.course_id = co.id
          and m.user_id = coalesce(p.author_id, c.author_id)
      )
    ) as author_is_member,
    coalesce(
      nullif(trim(rp.display_name), ''),
      split_part(coalesce(ru.email::text, ''), '@', 1),
      ''
    ) as reporter_display_name,
    (
      select count(distinct r2.reporter_id)::integer
      from public.reports r2
      where r2.target_type = r.target_type
        and r2.target_id = r.target_id
    ) as distinct_reporter_count
  from public.reports r
  left join public.posts p
    on r.target_type = 'post' and p.id = r.target_id
  left join public.comments c
    on r.target_type = 'comment' and c.id = r.target_id
  left join public.posts cp
    on cp.id = c.post_id
  left join public.courses co
    on co.id = coalesce(p.course_id, cp.course_id)
  left join public.profiles ap
    on ap.id = coalesce(p.author_id, c.author_id)
  left join auth.users au
    on au.id = coalesce(p.author_id, c.author_id)
  left join public.profiles rp
    on rp.id = r.reporter_id
  left join auth.users ru
    on ru.id = r.reporter_id
  where r.status = filter_status
  order by r.created_at desc;
end;
$$;

-- ============================================================================
-- 6. Tighten column-level GRANTs: REVOKE SELECT on author_id from authenticated
-- ============================================================================

-- public.posts: NO SELECT on author_id; is_anonymous insertable on creation, NEVER updatable
revoke all on table public.posts from public, anon, authenticated;
grant usage on schema public to authenticated;

grant select (id, course_id, is_anonymous, title, body, week, category, created_at, updated_at)
  on table public.posts to authenticated;
grant insert (course_id, author_id, is_anonymous, title, body, week, category)
  on table public.posts to authenticated;
grant update (title, body, week, category)
  on table public.posts to authenticated;
grant delete on table public.posts to authenticated;

-- public.comments: NO SELECT on author_id; is_anonymous insertable on creation, NEVER updatable
revoke all on table public.comments from public, anon, authenticated;

grant select (id, post_id, is_anonymous, body, created_at, updated_at)
  on table public.comments to authenticated;
grant insert (post_id, author_id, is_anonymous, body)
  on table public.comments to authenticated;
grant update (body)
  on table public.comments to authenticated;
grant delete on table public.comments to authenticated;

-- Function execute grants
revoke all on function public.enforce_post_insert_rules() from public, anon, authenticated;
revoke all on function public.enforce_post_update_rules() from public, anon, authenticated;
revoke all on function public.enforce_comment_insert_rules() from public, anon, authenticated;
revoke all on function public.enforce_post_file_rules() from public, anon, authenticated;

revoke all on function public.get_course_posts(uuid) from public, anon;
grant execute on function public.get_course_posts(uuid) to authenticated;

revoke all on function public.get_course_comments(uuid) from public, anon;
grant execute on function public.get_course_comments(uuid) to authenticated;

revoke all on function public.get_post_comments(uuid) from public, anon;
grant execute on function public.get_post_comments(uuid) to authenticated;

revoke all on function public.admin_list_reports(text) from public, anon;
grant execute on function public.admin_list_reports(text) to authenticated;
