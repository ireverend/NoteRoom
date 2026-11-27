-- NoteRoom - Step 8 SQL Setup: Three Roles (owner/admin/member), Change Requests,
-- Professor Name, Auto-Join on Course Create, and Per-User Room Reordering.
-- Run this entire script once in Supabase Dashboard -> SQL Editor (after fix_rpc_week_smallint.sql).
--
-- Security & Authority Model:
-- - owner: full authority (anonymous authors, member emails, delete courses, reset codes,
--   remove members, promote/demote admins, read feedback, approve/reject change requests).
-- - admin (minimal authority): create courses (auto-joins), rename own created courses,
--   read join code of own created courses (read-only), delete posts/comments in rooms they
--   belong to, view/handle reports in rooms they belong to (without anonymous authors or
--   member emails), and submit change_requests for code reset or course deletion.
-- - member: unchanged; cannot reach any staff page, cannot read course join codes directly.
-- - Nobody can ever change their own role; roles change ONLY via owner_set_user_role().

-- ============================================================================
-- 1. Roles migration: owner, admin, member (safe, idempotent)
-- ============================================================================

alter table public.profiles
  drop constraint if exists profiles_role_check;

alter table public.profiles
  add constraint profiles_role_check
  check (role in ('owner', 'admin', 'member'));

-- Safely promote existing admin account(s) to owner ONLY if no owner exists yet
do $$
begin
  if not exists (select 1 from public.profiles where role = 'owner') then
    update public.profiles
      set role = 'owner'
      where role = 'admin';
  end if;
end;
$$;

-- Keep strict protection against self-role-escalation while allowing owner_set_user_role()
create or replace function public.prevent_profile_role_escalation()
returns trigger
language plpgsql
set search_path = public, auth
as $$
begin
  if new.role is distinct from old.role
     and coalesce(current_setting('noteroom.allow_role_change', true), '') <> 'true'
     and coalesce(auth.role(), '') = 'authenticated' then
    raise exception 'You are not allowed to change your role.'
      using errcode = 'insufficient_privilege';
  end if;

  return new;
end;
$$;

-- Role helper functions (fixed search_path, authenticated only)
create or replace function public.is_owner()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.role = 'owner'
  );
$$;

create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.role in ('owner', 'admin')
  );
$$;

-- Keep is_admin() aligned with strict owner-only legacy safety; all policies below
-- explicitly use is_owner() or is_staff() so authority is never ambiguous.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_owner();
$$;

revoke all on function public.is_owner() from public, anon;
grant execute on function public.is_owner() to authenticated;

revoke all on function public.is_staff() from public, anon;
grant execute on function public.is_staff() to authenticated;

revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- ============================================================================
-- 2. Courses: professor_name, auto-join creator, strict code & update/delete rules
-- ============================================================================

alter table public.courses
  add column if not exists professor_name text not null default '';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'courses_professor_name_length_check'
      and conrelid = 'public.courses'::regclass
  ) then
    alter table public.courses
      add constraint courses_professor_name_length_check
      check (char_length(professor_name) <= 120);
  end if;
end;
$$;

-- Memberships: per-user sort_order (new rooms placed at the end)
alter table public.memberships
  add column if not exists sort_order integer not null default 0;

-- Backfill sequential sort_order for existing memberships once
do $$
begin
  if not exists (select 1 from public.memberships where sort_order <> 0) then
    with ranked as (
      select
        user_id,
        course_id,
        (row_number() over (partition by user_id order by joined_at asc) - 1)::integer as rn
      from public.memberships
    )
    update public.memberships m
    set sort_order = r.rn
    from ranked r
    where m.user_id = r.user_id
      and m.course_id = r.course_id;
  end if;
end;
$$;

create index if not exists idx_memberships_user_sort
  on public.memberships (user_id, sort_order asc, joined_at asc);

-- Require professor_name on NEW courses & trim fields
create or replace function public.set_course_defaults()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  new.name := trim(coalesce(new.name, ''));
  new.professor_name := trim(coalesce(new.professor_name, ''));
  if char_length(new.professor_name) < 1 then
    raise exception 'Professor name is required.'
      using errcode = 'check_violation';
  end if;
  new.code := public.generate_course_code();
  new.created_by := auth.uid();
  return new;
end;
$$;

create or replace function public.enforce_course_update_rules()
returns trigger
language plpgsql
as $$
begin
  new.name := trim(coalesce(new.name, ''));
  new.professor_name := trim(coalesce(new.professor_name, ''));
  return new;
end;
$$;

revoke all on function public.enforce_course_update_rules() from public, anon, authenticated;

drop trigger if exists trg_courses_before_update on public.courses;
create trigger trg_courses_before_update
  before update on public.courses
  for each row
  execute function public.enforce_course_update_rules();

-- Automatically join the creator to a newly created course at the end of their list
create or replace function public.auto_join_course_creator()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  next_order integer;
begin
  if new.created_by is not null then
    select coalesce(max(m.sort_order), -1) + 1
    into next_order
    from public.memberships m
    where m.user_id = new.created_by;

    insert into public.memberships (user_id, course_id, sort_order)
    values (new.created_by, new.id, next_order)
    on conflict (user_id, course_id) do nothing;
  end if;
  return new;
end;
$$;

revoke all on function public.auto_join_course_creator() from public, anon, authenticated;

drop trigger if exists trg_courses_auto_join_creator on public.courses;
create trigger trg_courses_auto_join_creator
  after insert on public.courses
  for each row
  execute function public.auto_join_course_creator();

-- Update join_course() so newly joined rooms always land at the end of the user's list
create or replace function public.join_course(code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  caller_id uuid := auth.uid();
  normalized text;
  failed_attempts integer;
  matched_course record;
  next_order integer;
begin
  if caller_id is null then
    raise exception 'Authentication required.'
      using errcode = 'insufficient_privilege';
  end if;

  select count(*)::integer
  into failed_attempts
  from public.join_code_attempts a
  where a.user_id = caller_id
    and a.attempted_at > now() - interval '1 hour';

  if failed_attempts >= 10 then
    return jsonb_build_object('status', 'rate_limited');
  end if;

  normalized := upper(regexp_replace(coalesce(code, ''), '[\s-]+', '', 'g'));

  select c.id, c.name
  into matched_course
  from public.courses c
  where c.code = normalized;

  if not found then
    insert into public.join_code_attempts (user_id)
    values (caller_id);

    delete from public.join_code_attempts a
    where a.user_id = caller_id
      and a.attempted_at < now() - interval '24 hours';

    return jsonb_build_object('status', 'invalid_code');
  end if;

  if exists (
    select 1
    from public.memberships m
    where m.user_id = caller_id
      and m.course_id = matched_course.id
  ) then
    return jsonb_build_object(
      'status', 'already_joined',
      'course_id', matched_course.id,
      'course_name', matched_course.name
    );
  end if;

  select coalesce(max(m.sort_order), -1) + 1
  into next_order
  from public.memberships m
  where m.user_id = caller_id;

  insert into public.memberships (user_id, course_id, sort_order)
  values (caller_id, matched_course.id, next_order)
  on conflict (user_id, course_id) do nothing;

  return jsonb_build_object(
    'status', 'joined',
    'course_id', matched_course.id,
    'course_name', matched_course.name
  );
end;
$$;

revoke all on function public.join_course(text) from public, anon;
grant execute on function public.join_course(text) to authenticated;

-- Per-user atomic room reordering RPC
create or replace function public.reorder_my_rooms(ordered_course_ids uuid[])
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  caller_id uuid := auth.uid();
  i integer;
begin
  if caller_id is null then
    raise exception 'Authentication required.'
      using errcode = 'insufficient_privilege';
  end if;

  if ordered_course_ids is null or array_length(ordered_course_ids, 1) is null then
    return;
  end if;

  for i in 1..array_length(ordered_course_ids, 1) loop
    update public.memberships
    set sort_order = i - 1
    where user_id = caller_id
      and course_id = ordered_course_ids[i];
  end loop;
end;
$$;

revoke all on function public.reorder_my_rooms(uuid[]) from public, anon;
grant execute on function public.reorder_my_rooms(uuid[]) to authenticated;

-- Safe RPC for My Rooms: returns join code ONLY for owner or the admin who created it
create or replace function public.get_my_rooms()
returns table (
  id uuid,
  name text,
  professor_name text,
  joined_at timestamptz,
  sort_order integer,
  is_creator boolean,
  code text,
  pending_delete_request boolean,
  pending_reset_request boolean
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  caller_id uuid := auth.uid();
  caller_is_owner boolean;
  caller_is_staff boolean;
begin
  if caller_id is null then
    return;
  end if;

  caller_is_owner := public.is_owner();
  caller_is_staff := public.is_staff();

  return query
  select
    c.id,
    c.name,
    c.professor_name,
    m.joined_at,
    m.sort_order,
    (c.created_by = caller_id) as is_creator,
    case
      when caller_is_owner or (caller_is_staff and c.created_by = caller_id)
        then c.code
      else null
    end as code,
    case
      when caller_is_staff and not caller_is_owner and c.created_by = caller_id then exists (
        select 1
        from public.change_requests cr
        where cr.course_id = c.id
          and cr.request_type = 'delete_course'
          and cr.status = 'pending'
      )
      else false
    end as pending_delete_request,
    case
      when caller_is_staff and not caller_is_owner and c.created_by = caller_id then exists (
        select 1
        from public.change_requests cr
        where cr.course_id = c.id
          and cr.request_type = 'reset_code'
          and cr.status = 'pending'
      )
      else false
    end as pending_reset_request
  from public.memberships m
  join public.courses c on c.id = m.course_id
  where m.user_id = caller_id
  order by m.sort_order asc, m.joined_at asc;
end;
$$;

-- Courses & memberships GRANTs and RLS updated for owner/staff/member
-- Notably, courses.code is NOT directly selectable by authenticated (enforces code privacy!)
revoke all on table public.courses from public, anon, authenticated;
grant usage on schema public to authenticated;
grant select (id, name, professor_name, created_by, created_at) on table public.courses to authenticated;
grant insert (name, professor_name) on table public.courses to authenticated;
grant update (name, professor_name) on table public.courses to authenticated;

drop policy if exists "Members and admins can read allowed courses" on public.courses;
create policy "Members and admins can read allowed courses"
  on public.courses
  for select
  to authenticated
  using (
    public.is_course_member(id)
    or public.is_owner()
    or (public.is_staff() and created_by = auth.uid())
  );

drop policy if exists "Admins can create courses" on public.courses;
create policy "Admins can create courses"
  on public.courses
  for insert
  to authenticated
  with check (public.is_staff());

drop policy if exists "Admins can update courses" on public.courses;
create policy "Admins can update courses"
  on public.courses
  for update
  to authenticated
  using (
    public.is_owner()
    or (public.is_staff() and created_by = auth.uid())
  )
  with check (
    public.is_owner()
    or (public.is_staff() and created_by = auth.uid())
  );

-- Memberships: admins CANNOT read others' memberships or remove members; users can update own sort_order
revoke all on table public.memberships from public, anon, authenticated;
grant select (user_id, course_id, joined_at, sort_order) on table public.memberships to authenticated;
grant update (sort_order) on table public.memberships to authenticated;
grant delete on table public.memberships to authenticated;

drop policy if exists "Users can read own memberships and admins can read all" on public.memberships;
create policy "Users can read own memberships and admins can read all"
  on public.memberships
  for select
  to authenticated
  using (auth.uid() = user_id or public.is_owner());

drop policy if exists "Users can reorder their own memberships" on public.memberships;
create policy "Users can reorder their own memberships"
  on public.memberships
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can leave rooms and admins can remove members" on public.memberships;
create policy "Users can leave rooms and admins can remove members"
  on public.memberships
  for delete
  to authenticated
  using (auth.uid() = user_id or public.is_owner());

-- ============================================================================
-- 3. Change requests table (admin submits; owner approves/rejects via secure RPCs)
-- ============================================================================

create table if not exists public.change_requests (
  id uuid primary key default gen_random_uuid(),
  course_id uuid references public.courses(id) on delete set null,
  course_name text not null default '',
  request_type text not null check (request_type in ('delete_course', 'reset_code')),
  requested_by uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  decided_by uuid references auth.users(id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_change_requests_status_created
  on public.change_requests (status, created_at desc);

create unique index if not exists idx_change_requests_one_pending_per_course_type
  on public.change_requests (course_id, request_type)
  where (status = 'pending' and course_id is not null);

create or replace function public.is_course_creator(target_course_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null and exists (
    select 1
    from public.courses c
    where c.id = target_course_id
      and c.created_by = auth.uid()
  );
$$;

revoke all on function public.is_course_creator(uuid) from public, anon;
grant execute on function public.is_course_creator(uuid) to authenticated;

create or replace function public.can_request_course_change(target_course_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null
    and public.is_staff()
    and not public.is_owner()
    and public.is_course_creator(target_course_id);
$$;

revoke all on function public.can_request_course_change(uuid) from public, anon;
grant execute on function public.can_request_course_change(uuid) to authenticated;

create or replace function public.enforce_change_request_insert_rules()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_course_name text;
begin
  if new.course_id is null then
    raise exception 'Course is required.'
      using errcode = 'check_violation';
  end if;

  select c.name into v_course_name
  from public.courses c
  where c.id = new.course_id;

  if v_course_name is null then
    raise exception 'Course not found.'
      using errcode = 'foreign_key_violation';
  end if;

  new.course_name := v_course_name;
  new.status := 'pending';
  new.decided_by := null;
  new.decided_at := null;
  return new;
end;
$$;

revoke all on function public.enforce_change_request_insert_rules() from public, anon, authenticated;

drop trigger if exists trg_change_requests_before_insert on public.change_requests;
create trigger trg_change_requests_before_insert
  before insert on public.change_requests
  for each row
  execute function public.enforce_change_request_insert_rules();

revoke all on table public.change_requests from public, anon, authenticated;
grant select (id, course_id, course_name, request_type, requested_by, status, decided_by, decided_at, created_at)
  on table public.change_requests to authenticated;
grant insert (course_id, request_type, requested_by)
  on table public.change_requests to authenticated;

alter table public.change_requests enable row level security;

drop policy if exists "Owner reads all requests and admins read their own" on public.change_requests;
create policy "Owner reads all requests and admins read their own"
  on public.change_requests
  for select
  to authenticated
  using (
    public.is_owner()
    or (public.is_staff() and requested_by = auth.uid())
  );

drop policy if exists "Admins can create change requests for their courses" on public.change_requests;
create policy "Admins can create change requests for their courses"
  on public.change_requests
  for insert
  to authenticated
  with check (
    requested_by = auth.uid()
    and public.can_request_course_change(course_id)
  );

-- Now grant execute on get_my_rooms() (created above, references change_requests)
revoke all on function public.get_my_rooms() from public, anon;
grant execute on function public.get_my_rooms() to authenticated;

-- ============================================================================
-- 4. Update Staff & Owner RPCs (courses, codes, deletion, requests, roles)
-- ============================================================================

-- Staff: create a new course (returns generated code cleanly without needing direct SELECT on courses.code)
create or replace function public.staff_create_course(
  course_name text,
  course_professor_name text
)
returns table (
  id uuid,
  name text,
  professor_name text,
  code text,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_name text := trim(coalesce(course_name, ''));
  v_prof text := trim(coalesce(course_professor_name, ''));
begin
  if auth.uid() is null or not public.is_staff() then
    raise exception 'Staff access required.'
      using errcode = 'insufficient_privilege';
  end if;

  if char_length(v_name) < 1 or char_length(v_name) > 120 then
    raise exception 'Course name must be between 1 and 120 characters.'
      using errcode = 'check_violation';
  end if;

  if char_length(v_prof) < 1 or char_length(v_prof) > 120 then
    raise exception 'Professor name must be between 1 and 120 characters.'
      using errcode = 'check_violation';
  end if;

  return query
  insert into public.courses (name, professor_name)
  values (v_name, v_prof)
  returning
    courses.id,
    courses.name,
    courses.professor_name,
    courses.code,
    courses.created_at;
end;
$$;

revoke all on function public.staff_create_course(text, text) from public, anon;
grant execute on function public.staff_create_course(text, text) to authenticated;

-- Staff course list: owner sees all courses with codes; admin sees created/joined courses
-- with code ONLY on courses they created.
create or replace function public.staff_list_courses()
returns table (
  id uuid,
  name text,
  professor_name text,
  code text,
  created_by uuid,
  is_creator boolean,
  created_at timestamptz,
  member_count integer,
  pending_delete_request boolean,
  pending_reset_request boolean
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  caller_id uuid := auth.uid();
  caller_is_owner boolean;
begin
  if caller_id is null or not public.is_staff() then
    raise exception 'Staff access required.'
      using errcode = 'insufficient_privilege';
  end if;

  caller_is_owner := public.is_owner();

  return query
  select
    c.id,
    c.name,
    c.professor_name,
    case
      when caller_is_owner or c.created_by = caller_id then c.code
      else null
    end as code,
    c.created_by,
    (c.created_by = caller_id) as is_creator,
    c.created_at,
    (select count(*)::integer from public.memberships m where m.course_id = c.id) as member_count,
    exists (
      select 1 from public.change_requests cr
      where cr.course_id = c.id and cr.request_type = 'delete_course' and cr.status = 'pending'
    ) as pending_delete_request,
    exists (
      select 1 from public.change_requests cr
      where cr.course_id = c.id and cr.request_type = 'reset_code' and cr.status = 'pending'
    ) as pending_reset_request
  from public.courses c
  where caller_is_owner
     or c.created_by = caller_id
  order by c.created_at desc;
end;
$$;

revoke all on function public.staff_list_courses() from public, anon;
grant execute on function public.staff_list_courses() to authenticated;

-- Owner-only: reset join code (admins CANNOT call this)
create or replace function public.admin_reset_course_code(target_course_id uuid)
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  new_code text;
begin
  if not public.is_owner() then
    raise exception 'Owner access required.'
      using errcode = 'insufficient_privilege';
  end if;

  new_code := public.generate_course_code();

  update public.courses
  set code = new_code
  where id = target_course_id;

  if not found then
    raise exception 'Course not found.'
      using errcode = 'no_data_found';
  end if;

  return new_code;
end;
$$;

revoke all on function public.admin_reset_course_code(uuid) from public, anon;
grant execute on function public.admin_reset_course_code(uuid) to authenticated;

-- Owner-only: list course members with emails (admins CANNOT call this)
create or replace function public.admin_list_course_members()
returns table (
  course_id uuid,
  user_id uuid,
  display_name text,
  email text,
  department text,
  study_year text,
  role text,
  joined_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public, auth
as $$
begin
  if not public.is_owner() then
    raise exception 'Owner access required.'
      using errcode = 'insufficient_privilege';
  end if;

  return query
  select
    m.course_id,
    m.user_id,
    coalesce(nullif(trim(p.display_name), ''), split_part(coalesce(u.email::text, ''), '@', 1)) as display_name,
    coalesce(u.email::text, '') as email,
    coalesce(p.department, '') as department,
    coalesce(p.study_year, '') as study_year,
    coalesce(p.role, 'member') as role,
    m.joined_at
  from public.memberships m
  join auth.users u on u.id = m.user_id
  left join public.profiles p on p.id = m.user_id
  order by m.joined_at asc;
end;
$$;

revoke all on function public.admin_list_course_members() from public, anon;
grant execute on function public.admin_list_course_members() to authenticated;

-- Owner-only: collect ALL storage paths inside a course before deleting it
create or replace function public.owner_get_course_storage_paths(target_course_id uuid)
returns text[]
language plpgsql
stable
security definer
set search_path = public, storage
as $$
declare
  paths text[];
begin
  if not public.is_owner() then
    raise exception 'Owner access required.'
      using errcode = 'insufficient_privilege';
  end if;

  select coalesce(array_agg(distinct path), '{}'::text[])
  into paths
  from (
    select f.storage_path as path
    from public.post_files f
    join public.posts p on p.id = f.post_id
    where p.course_id = target_course_id

    union

    select o.name as path
    from storage.objects o
    where o.bucket_id = 'course-files'
      and o.name like (target_course_id::text || '/%')
  ) combined
  where path is not null and path <> '';

  return paths;
end;
$$;

revoke all on function public.owner_get_course_storage_paths(uuid) from public, anon;
grant execute on function public.owner_get_course_storage_paths(uuid) to authenticated;

-- Owner-only: delete a course + its reports, posts, comments, memberships, bookmarks, votes
create or replace function public.owner_delete_course(
  target_course_id uuid,
  confirm_name text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_course_name text;
begin
  if not public.is_owner() then
    raise exception 'Owner access required.'
      using errcode = 'insufficient_privilege';
  end if;

  select c.name into v_course_name
  from public.courses c
  where c.id = target_course_id;

  if v_course_name is null then
    raise exception 'Course not found.'
      using errcode = 'no_data_found';
  end if;

  if trim(coalesce(confirm_name, '')) <> trim(v_course_name) then
    raise exception 'Course name confirmation does not match.'
      using errcode = 'check_violation';
  end if;

  -- Delete reports targeting posts or comments inside this course
  delete from public.reports r
  where (
    r.target_type = 'post'
    and r.target_id in (select p.id from public.posts p where p.course_id = target_course_id)
  ) or (
    r.target_type = 'comment'
    and r.target_id in (
      select cm.id from public.comments cm
      join public.posts p on p.id = cm.post_id
      where p.course_id = target_course_id
    )
  );

  -- Mark any other pending requests on this course as rejected before deleting course
  update public.change_requests
  set status = 'rejected',
      decided_by = auth.uid(),
      decided_at = now()
  where course_id = target_course_id
    and status = 'pending';

  -- Suppress per-post/comment/member removal notifications during full course deletion
  perform set_config('noteroom.deleting_course', 'true', true);

  -- Delete the course (cascades memberships, posts, post_files, comments, bookmarks; triggers clean up votes)
  delete from public.courses where id = target_course_id;
end;
$$;

revoke all on function public.owner_delete_course(uuid, text) from public, anon;
grant execute on function public.owner_delete_course(uuid, text) to authenticated;

-- Owner-only: list change requests
create or replace function public.owner_list_change_requests(filter_status text default 'pending')
returns table (
  id uuid,
  course_id uuid,
  course_name text,
  professor_name text,
  course_exists boolean,
  request_type text,
  status text,
  requested_by_name text,
  decided_by_name text,
  created_at timestamptz,
  decided_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public, auth
as $$
begin
  if not public.is_owner() then
    raise exception 'Owner access required.'
      using errcode = 'insufficient_privilege';
  end if;

  if filter_status not in ('pending', 'approved', 'rejected') then
    filter_status := 'pending';
  end if;

  return query
  select
    cr.id,
    cr.course_id,
    coalesce(c.name, cr.course_name, '') as course_name,
    coalesce(c.professor_name, '') as professor_name,
    (c.id is not null) as course_exists,
    cr.request_type,
    cr.status,
    coalesce(nullif(trim(rp.display_name), ''), split_part(coalesce(ru.email::text, ''), '@', 1), '') as requested_by_name,
    coalesce(nullif(trim(dp.display_name), ''), split_part(coalesce(du.email::text, ''), '@', 1), '') as decided_by_name,
    cr.created_at,
    cr.decided_at
  from public.change_requests cr
  left join public.courses c on c.id = cr.course_id
  left join public.profiles rp on rp.id = cr.requested_by
  left join auth.users ru on ru.id = cr.requested_by
  left join public.profiles dp on dp.id = cr.decided_by
  left join auth.users du on du.id = cr.decided_by
  where cr.status = filter_status
  order by cr.created_at desc;
end;
$$;

revoke all on function public.owner_list_change_requests(text) from public, anon;
grant execute on function public.owner_list_change_requests(text) to authenticated;

-- Extend notifications table to support admin change-request approved/rejected notices
alter table public.notifications
  drop constraint if exists notifications_type_check;

alter table public.notifications
  add constraint notifications_type_check
  check (
    type in (
      'new_post',
      'new_comment',
      'report_resolved',
      'report_dismissed',
      'content_removed',
      'course_removed',
      'request_approved',
      'request_rejected'
    )
  );

alter table public.notifications
  drop constraint if exists notifications_target_type_check;

alter table public.notifications
  add constraint notifications_target_type_check
  check (
    target_type is null
    or target_type in ('post', 'comment', 'delete_course', 'reset_code')
  );

-- Update get_my_notifications() to resolve links cleanly for request decision notifications
create or replace function public.get_my_notifications(limit_in integer default 50)
returns table (
  id uuid,
  type text,
  course_id uuid,
  post_id uuid,
  comment_id uuid,
  is_anonymous_actor boolean,
  actor_display_name text,
  course_name text,
  post_title text,
  target_type text,
  is_read boolean,
  created_at timestamptz,
  target_exists boolean
)
language plpgsql
security definer
set search_path = public
as $$
declare
  caller_id uuid := auth.uid();
  caller_is_owner boolean;
  safe_limit integer;
begin
  if caller_id is null then
    return;
  end if;

  delete from public.notifications n
  where n.user_id = caller_id
    and n.created_at < now() - interval '60 days';

  caller_is_owner := public.is_owner();
  safe_limit := least(greatest(coalesce(limit_in, 50), 1), 100);

  return query
  select
    n.id,
    n.type,
    n.course_id,
    n.post_id,
    n.comment_id,
    n.is_anonymous_actor,
    case when n.is_anonymous_actor then null else n.actor_display_name end as actor_display_name,
    n.course_name,
    n.post_title,
    n.target_type,
    n.is_read,
    n.created_at,
    case
      when n.type = 'course_removed' then false
      when n.type in ('request_approved', 'request_rejected') then (
        n.course_id is not null
        and exists (select 1 from public.courses c where c.id = n.course_id)
      )
      when n.post_id is not null and n.course_id is not null then (
        exists (
          select 1 from public.posts p
          where p.id = n.post_id and p.course_id = n.course_id
        )
        and (
          caller_is_owner
          or exists (
            select 1 from public.memberships m
            where m.course_id = n.course_id and m.user_id = caller_id
          )
        )
      )
      when n.course_id is not null and n.type <> 'content_removed' then (
        exists (select 1 from public.courses c where c.id = n.course_id)
        and (
          caller_is_owner
          or exists (
            select 1 from public.memberships m
            where m.course_id = n.course_id and m.user_id = caller_id
          )
        )
      )
      else false
    end as target_exists
  from public.notifications n
  where n.user_id = caller_id
    and n.created_at >= now() - interval '60 days'
  order by n.created_at desc
  limit safe_limit;
end;
$$;

revoke all on function public.get_my_notifications(integer) from public, anon;
grant execute on function public.get_my_notifications(integer) to authenticated;

-- Owner-only: approve or reject a change request (executes action inside secure function
-- and notifies the requesting admin of approval or rejection)
create or replace function public.owner_approve_change_request(
  target_request_id uuid,
  confirm_name text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  req record;
  v_course_name text;
  v_new_code text;
begin
  if not public.is_owner() then
    raise exception 'Owner access required.'
      using errcode = 'insufficient_privilege';
  end if;

  select * into req
  from public.change_requests
  where id = target_request_id
  for update;

  if not found or req.status <> 'pending' then
    raise exception 'Pending request not found.'
      using errcode = 'no_data_found';
  end if;

  if req.course_id is null then
    raise exception 'Course no longer exists.'
      using errcode = 'no_data_found';
  end if;

  select c.name into v_course_name
  from public.courses c
  where c.id = req.course_id;

  if v_course_name is null then
    raise exception 'Course no longer exists.'
      using errcode = 'no_data_found';
  end if;

  if req.request_type = 'reset_code' then
    v_new_code := public.generate_course_code();

    update public.courses
    set code = v_new_code
    where id = req.course_id;

    update public.change_requests
    set status = 'approved',
        decided_by = auth.uid(),
        decided_at = now()
    where id = target_request_id;

    if req.requested_by is not null and req.requested_by <> auth.uid() then
      insert into public.notifications (
        user_id, type, course_id, is_anonymous_actor, actor_display_name,
        course_name, post_title, target_type
      )
      values (
        req.requested_by, 'request_approved', req.course_id, false, null,
        v_course_name, '', 'reset_code'
      );
    end if;

    return jsonb_build_object('status', 'approved', 'new_code', v_new_code);
  elsif req.request_type = 'delete_course' then
    if trim(coalesce(confirm_name, '')) <> trim(v_course_name) then
      raise exception 'Course name confirmation does not match.'
        using errcode = 'check_violation';
    end if;

    -- Mark this request approved BEFORE deleting the course (course_id will become NULL via ON DELETE SET NULL)
    update public.change_requests
    set status = 'approved',
        course_name = v_course_name,
        decided_by = auth.uid(),
        decided_at = now()
    where id = target_request_id;

    perform public.owner_delete_course(req.course_id, confirm_name);

    if req.requested_by is not null and req.requested_by <> auth.uid() then
      insert into public.notifications (
        user_id, type, course_id, is_anonymous_actor, actor_display_name,
        course_name, post_title, target_type
      )
      values (
        req.requested_by, 'request_approved', null, false, null,
        v_course_name, '', 'delete_course'
      );
    end if;

    return jsonb_build_object('status', 'approved');
  end if;

  raise exception 'Unsupported request type.'
    using errcode = 'check_violation';
end;
$$;

create or replace function public.owner_reject_change_request(target_request_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  req record;
  v_course_name text;
begin
  if not public.is_owner() then
    raise exception 'Owner access required.'
      using errcode = 'insufficient_privilege';
  end if;

  select * into req
  from public.change_requests
  where id = target_request_id
    and status = 'pending'
  for update;

  if not found then
    raise exception 'Pending request not found.'
      using errcode = 'no_data_found';
  end if;

  select c.name into v_course_name
  from public.courses c
  where c.id = req.course_id;

  update public.change_requests
  set status = 'rejected',
      decided_by = auth.uid(),
      decided_at = now()
  where id = target_request_id;

  if req.requested_by is not null and req.requested_by <> auth.uid() then
    insert into public.notifications (
      user_id, type, course_id, is_anonymous_actor, actor_display_name,
      course_name, post_title, target_type
    )
    values (
      req.requested_by, 'request_rejected', req.course_id, false, null,
      coalesce(v_course_name, req.course_name, ''), '', req.request_type
    );
  end if;
end;
$$;

revoke all on function public.owner_approve_change_request(uuid, text) from public, anon;
grant execute on function public.owner_approve_change_request(uuid, text) to authenticated;

revoke all on function public.owner_reject_change_request(uuid) from public, anon;
grant execute on function public.owner_reject_change_request(uuid) to authenticated;

-- Owner-only: promote member -> admin or demote admin -> member by email
create or replace function public.owner_set_user_role(
  target_email text,
  new_role text
)
returns table (
  user_id uuid,
  display_name text,
  email text,
  role text
)
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  normalized_email text := lower(trim(coalesce(target_email, '')));
  v_user_id uuid;
  v_current_role text;
  v_display_name text;
begin
  if not public.is_owner() then
    raise exception 'Owner access required.'
      using errcode = 'insufficient_privilege';
  end if;

  if new_role not in ('admin', 'member') then
    raise exception 'Role must be admin or member.'
      using errcode = 'check_violation';
  end if;

  select u.id into v_user_id
  from auth.users u
  where lower(u.email::text) = normalized_email
  limit 1;

  if v_user_id is null then
    raise exception 'User not found.'
      using errcode = 'no_data_found';
  end if;

  if v_user_id = auth.uid() then
    raise exception 'You cannot change your own role.'
      using errcode = 'insufficient_privilege';
  end if;

  select p.role, coalesce(nullif(trim(p.display_name), ''), split_part(normalized_email, '@', 1))
  into v_current_role, v_display_name
  from public.profiles p
  where p.id = v_user_id;

  if v_current_role = 'owner' then
    raise exception 'Owner role cannot be changed.'
      using errcode = 'insufficient_privilege';
  end if;

  perform set_config('noteroom.allow_role_change', 'true', true);

  update public.profiles
  set role = new_role
  where id = v_user_id;

  return query select v_user_id, v_display_name, normalized_email, new_role;
end;
$$;

create or replace function public.owner_list_staff()
returns table (
  user_id uuid,
  display_name text,
  email text,
  role text,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public, auth
as $$
begin
  if not public.is_owner() then
    raise exception 'Owner access required.'
      using errcode = 'insufficient_privilege';
  end if;

  return query
  select
    p.id as user_id,
    coalesce(nullif(trim(p.display_name), ''), split_part(coalesce(u.email::text, ''), '@', 1)) as display_name,
    coalesce(u.email::text, '') as email,
    p.role,
    p.created_at
  from public.profiles p
  join auth.users u on u.id = p.id
  where p.role in ('owner', 'admin')
  order by case when p.role = 'owner' then 0 else 1 end, p.created_at asc;
end;
$$;

revoke all on function public.owner_set_user_role(text, text) from public, anon;
grant execute on function public.owner_set_user_role(text, text) to authenticated;

revoke all on function public.owner_list_staff() from public, anon;
grant execute on function public.owner_list_staff() to authenticated;

-- ============================================================================
-- 5. Scope Posts, Comments, Files, Storage, Reports, Feedback & Anonymity
--    strictly to Owner vs Room-Member Admin!
-- ============================================================================

create or replace function public.is_post_in_member_course(target_post_id uuid)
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

create or replace function public.is_comment_in_member_course(target_comment_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null and exists (
    select 1
    from public.comments c
    join public.posts p on p.id = c.post_id
    where c.id = target_comment_id
      and public.is_course_member(p.course_id)
  );
$$;

create or replace function public.is_report_in_member_course(
  p_target_type text,
  p_target_id uuid
)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_course_id uuid;
begin
  if auth.uid() is null or p_target_id is null then
    return false;
  end if;

  if p_target_type = 'post' then
    select p.course_id into v_course_id from public.posts p where p.id = p_target_id;
  elsif p_target_type = 'comment' then
    select p.course_id into v_course_id
    from public.comments c
    join public.posts p on p.id = c.post_id
    where c.id = p_target_id;
  else
    return false;
  end if;

  return v_course_id is not null and public.is_course_member(v_course_id);
end;
$$;

create or replace function public.is_post_in_created_course(target_post_id uuid)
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
      and public.is_course_creator(p.course_id)
  );
$$;

create or replace function public.is_comment_in_created_course(target_comment_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null and exists (
    select 1
    from public.comments c
    join public.posts p on p.id = c.post_id
    where c.id = target_comment_id
      and public.is_course_creator(p.course_id)
  );
$$;

create or replace function public.is_report_in_created_course(
  p_target_type text,
  p_target_id uuid
)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_course_id uuid;
begin
  if auth.uid() is null or p_target_id is null then
    return false;
  end if;

  if p_target_type = 'post' then
    select p.course_id into v_course_id from public.posts p where p.id = p_target_id;
  elsif p_target_type = 'comment' then
    select p.course_id into v_course_id
    from public.comments c
    join public.posts p on p.id = c.post_id
    where c.id = p_target_id;
  else
    return false;
  end if;

  return v_course_id is not null and public.is_course_creator(v_course_id);
end;
$$;

revoke all on function public.is_post_in_member_course(uuid) from public, anon;
grant execute on function public.is_post_in_member_course(uuid) to authenticated;

revoke all on function public.is_comment_in_member_course(uuid) from public, anon;
grant execute on function public.is_comment_in_member_course(uuid) to authenticated;

revoke all on function public.is_report_in_member_course(text, uuid) from public, anon;
grant execute on function public.is_report_in_member_course(text, uuid) to authenticated;

revoke all on function public.is_post_in_created_course(uuid) from public, anon;
grant execute on function public.is_post_in_created_course(uuid) to authenticated;

revoke all on function public.is_comment_in_created_course(uuid) from public, anon;
grant execute on function public.is_comment_in_created_course(uuid) to authenticated;

revoke all on function public.is_report_in_created_course(text, uuid) from public, anon;
grant execute on function public.is_report_in_created_course(text, uuid) to authenticated;

-- Posts policies: only owner sees non-member rooms; admins can delete posts ONLY in rooms they CREATED
drop policy if exists "Course members and admins can read posts" on public.posts;
create policy "Course members and admins can read posts"
  on public.posts
  for select
  to authenticated
  using (public.is_course_member(course_id) or public.is_owner());

drop policy if exists "Authors and admins can delete posts" on public.posts;
create policy "Authors and admins can delete posts"
  on public.posts
  for delete
  to authenticated
  using (
    public.is_post_author(id)
    or public.is_owner()
    or (public.is_staff() and public.is_course_creator(course_id))
  );

-- Post files policies
drop policy if exists "Course members and admins can read post files" on public.post_files;
create policy "Course members and admins can read post files"
  on public.post_files
  for select
  to authenticated
  using (
    public.is_owner()
    or public.is_post_in_member_course(post_id)
  );

drop policy if exists "Authors and admins can remove post files" on public.post_files;
create policy "Authors and admins can remove post files"
  on public.post_files
  for delete
  to authenticated
  using (
    public.is_post_author(post_id)
    or public.is_owner()
    or (public.is_staff() and public.is_post_in_created_course(post_id))
  );

-- Comments policies
drop policy if exists "Course members and admins can read comments" on public.comments;
create policy "Course members and admins can read comments"
  on public.comments
  for select
  to authenticated
  using (
    public.is_owner()
    or public.is_post_in_member_course(post_id)
  );

drop policy if exists "Authors and admins can delete comments" on public.comments;
create policy "Authors and admins can delete comments"
  on public.comments
  for delete
  to authenticated
  using (
    public.is_comment_author(id)
    or public.is_owner()
    or (public.is_staff() and public.is_comment_in_created_course(id))
  );

-- Storage policies: owner has global access; admins can delete files ONLY in rooms they CREATED
drop policy if exists "Course members and admins can read course files" on storage.objects;
create policy "Course members and admins can read course files"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'course-files'
    and (
      owner = auth.uid()
      or public.is_course_member(public.try_parse_uuid((storage.foldername(name))[1]))
      or public.is_owner()
    )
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
      or public.is_owner()
      or (
        public.is_staff()
        and public.is_course_creator(public.try_parse_uuid((storage.foldername(name))[1]))
      )
    )
  );

-- Reports policies: owner sees/handles all; admins see/handle ONLY rooms they CREATED
drop policy if exists "Reporters can read own reports and admins can read all" on public.reports;
create policy "Reporters can read own reports and admins can read all"
  on public.reports
  for select
  to authenticated
  using (
    reporter_id = auth.uid()
    or public.is_owner()
    or (public.is_staff() and public.is_report_in_created_course(target_type, target_id))
  );

drop policy if exists "Admins can update report status" on public.reports;
create policy "Admins can update report status"
  on public.reports
  for update
  to authenticated
  using (
    public.is_owner()
    or (public.is_staff() and public.is_report_in_created_course(target_type, target_id))
  )
  with check (
    public.is_owner()
    or (public.is_staff() and public.is_report_in_created_course(target_type, target_id))
  );

-- Feedback policy: OWNER ONLY (admins CANNOT read feedback)
drop policy if exists "Only admins can read feedback" on public.feedback;
create policy "Only admins can read feedback"
  on public.feedback
  for select
  to authenticated
  using (public.is_owner());

-- Update admin_list_reports(): owner sees everything (real anonymous author & emails);
-- admins see ONLY rooms they belong to, NEVER anonymous author, NEVER author emails!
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
declare
  caller_is_owner boolean;
begin
  if not public.is_staff() then
    raise exception 'Staff access required.'
      using errcode = 'insufficient_privilege';
  end if;

  caller_is_owner := public.is_owner();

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
    case
      when caller_is_owner
        or not coalesce(case when r.target_type = 'post' then p.is_anonymous else c.is_anonymous end, false)
        then coalesce(p.author_id, c.author_id)
      else null
    end as author_id,
    case
      when caller_is_owner
        or not coalesce(case when r.target_type = 'post' then p.is_anonymous else c.is_anonymous end, false)
        then coalesce(nullif(trim(ap.display_name), ''), '')
      else ''
    end as author_display_name,
    case
      when caller_is_owner then coalesce(au.email::text, '')
      else ''
    end as author_email,
    (
      caller_is_owner
      and co.id is not null
      and coalesce(p.author_id, c.author_id) is not null
      and exists (
        select 1
        from public.memberships m
        where m.course_id = co.id
          and m.user_id = coalesce(p.author_id, c.author_id)
      )
    ) as author_is_member,
    coalesce(nullif(trim(rp.display_name), ''), '') as reporter_display_name,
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
  where r.status = filter_status
    and (
      caller_is_owner
      or (co.id is not null and co.created_by = auth.uid())
    )
  order by r.created_at desc;
end;
$$;

revoke all on function public.admin_list_reports(text) from public, anon;
grant execute on function public.admin_list_reports(text) to authenticated;

-- Update notification triggers so admin deletions in their rooms also notify authors,
-- while only owner can remove members.
create or replace function public.notify_on_admin_delete_post()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_course_name text;
begin
  if coalesce(current_setting('noteroom.deleting_course', true), '') = 'true' then
    return old;
  end if;

  if auth.uid() is null or auth.uid() = old.author_id or not public.is_staff() then
    return old;
  end if;

  select c.name into v_course_name
  from public.courses c
  where c.id = old.course_id;

  insert into public.notifications (
    user_id, type, course_id, post_id,
    is_anonymous_actor, actor_display_name, course_name, post_title, target_type
  )
  values (
    old.author_id, 'content_removed', old.course_id, null,
    false, null, coalesce(v_course_name, ''), coalesce(old.title, ''), 'post'
  );

  return old;
end;
$$;

create or replace function public.notify_on_admin_delete_comment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_course_id uuid;
  v_course_name text;
  v_post_title text;
begin
  if coalesce(current_setting('noteroom.deleting_course', true), '') = 'true' then
    return old;
  end if;

  if auth.uid() is null or auth.uid() = old.author_id or not public.is_staff() then
    return old;
  end if;

  select p.course_id, c.name, p.title
  into v_course_id, v_course_name, v_post_title
  from public.posts p
  left join public.courses c on c.id = p.course_id
  where p.id = old.post_id;

  if v_course_id is null then
    return old;
  end if;

  insert into public.notifications (
    user_id, type, course_id, post_id,
    is_anonymous_actor, actor_display_name, course_name, post_title, target_type
  )
  values (
    old.author_id, 'content_removed', v_course_id, old.post_id,
    false, null, coalesce(v_course_name, ''), coalesce(v_post_title, ''), 'comment'
  );

  return old;
end;
$$;

create or replace function public.notify_on_admin_remove_member()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_course_name text;
begin
  if coalesce(current_setting('noteroom.deleting_course', true), '') = 'true' then
    return old;
  end if;

  if auth.uid() is null or auth.uid() = old.user_id or not public.is_owner() then
    return old;
  end if;

  select c.name into v_course_name
  from public.courses c
  where c.id = old.course_id;

  insert into public.notifications (
    user_id, type, course_id, is_anonymous_actor, actor_display_name, course_name
  )
  values (
    old.user_id, 'course_removed', old.course_id, false, null, coalesce(v_course_name, '')
  );

  return old;
end;
$$;

-- Note: get_course_posts, get_course_comments, get_post_comments, get_my_activity_bookmarks,
-- get_room_member_count, and get_my_notifications already call public.is_admin(), which now
-- strictly checks public.is_owner() — guaranteeing ONLY the owner sees anonymous authors
-- or accesses rooms they haven't joined!
