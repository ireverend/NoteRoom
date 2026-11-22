-- NoteRoom - Build Step 2 SQL Setup: Courses, Join Codes, and Rooms
-- Run this entire script once in Supabase Dashboard -> SQL Editor.
--
-- What this script sets up:
-- 1. public.courses: id, name, code (unique, 8 uppercase unambiguous chars), created_by, created_at.
-- 2. public.memberships: (user_id, course_id) unique primary key, joined_at.
-- 3. public.join_code_attempts: internal per-user failed join-attempt tracker (10/hour limit).
-- 4. Least-privilege SQL GRANTs (revoking everything from anon/public) + Row Level Security:
--    - Normal users CANNOT browse courses or insert into memberships directly.
--    - Normal users can read only courses they belong to, read their own memberships,
--      leave a room (delete their own membership), and join ONLY via join_course(code).
--    - Admins (profiles.role = 'admin', checked in Postgres) can create/rename courses,
--      reset codes, read all courses & memberships, and remove any member.
--    - No course deletion is granted.
-- 5. Keeps the existing @stu.aydin.edu.tr signup check and role self-escalation protection intact.

-- Ensure pgcrypto is available for cryptographically random join codes
create extension if not exists pgcrypto with schema extensions;

-- ============================================================================
-- 1. Create tables: courses, memberships, join_code_attempts
-- ============================================================================

create table if not exists public.courses (
  id uuid primary key default gen_random_uuid(),
  name text not null
    constraint courses_name_length_check check (char_length(trim(name)) between 1 and 120),
  code text not null unique
    constraint courses_code_format_check check (code ~ '^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$'),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.memberships (
  user_id uuid not null references auth.users(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (user_id, course_id)
);

create index if not exists idx_memberships_course_id
  on public.memberships (course_id);

create table if not exists public.join_code_attempts (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  attempted_at timestamptz not null default now()
);

create index if not exists idx_join_code_attempts_user_time
  on public.join_code_attempts (user_id, attempted_at desc);

-- ============================================================================
-- 2. Database-level authorization & code-generation helpers
-- ============================================================================

create or replace function public.is_admin()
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
      and p.role = 'admin'
  );
$$;

create or replace function public.is_course_member(target_course_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.memberships m
    where m.course_id = target_course_id
      and m.user_id = auth.uid()
  );
$$;

-- Unambiguous 8-character uppercase code generator (excludes 0/O and 1/I/L)
create or replace function public.generate_course_code()
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  alphabet_len constant integer := length(alphabet);
  raw_bytes bytea;
  candidate text;
  i integer;
  idx integer;
  attempt integer := 0;
begin
  loop
    attempt := attempt + 1;
    if attempt > 25 then
      raise exception 'Could not generate a unique course code.';
    end if;

    raw_bytes := gen_random_bytes(8);
    candidate := '';
    for i in 0..7 loop
      idx := (get_byte(raw_bytes, i) % alphabet_len) + 1;
      candidate := candidate || substr(alphabet, idx, 1);
    end loop;

    exit when not exists (
      select 1 from public.courses c where c.code = candidate
    );
  end loop;

  return candidate;
end;
$$;

-- Automatically generate code and record creator on course insert
create or replace function public.set_course_defaults()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  new.name := trim(coalesce(new.name, ''));
  new.code := public.generate_course_code();
  new.created_by := auth.uid();
  return new;
end;
$$;

drop trigger if exists trg_courses_set_defaults on public.courses;

create trigger trg_courses_set_defaults
  before insert on public.courses
  for each row
  execute function public.set_course_defaults();

-- ============================================================================
-- 3. Join course RPC with rate limiting (10 failed attempts per hour per user)
-- ============================================================================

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
begin
  if caller_id is null then
    raise exception 'Authentication required.'
      using errcode = 'insufficient_privilege';
  end if;

  -- Check rate limit first so we do not leak valid codes while throttled
  select count(*)::integer
  into failed_attempts
  from public.join_code_attempts a
  where a.user_id = caller_id
    and a.attempted_at > now() - interval '1 hour';

  if failed_attempts >= 10 then
    return jsonb_build_object('status', 'rate_limited');
  end if;

  -- Normalize by stripping spaces/hyphens and uppercasing
  normalized := upper(regexp_replace(coalesce(code, ''), '[\s-]+', '', 'g'));

  select c.id, c.name
  into matched_course
  from public.courses c
  where c.code = normalized;

  if not found then
    insert into public.join_code_attempts (user_id)
    values (caller_id);

    -- Clean up old attempt rows older than 24 hours for this user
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

  insert into public.memberships (user_id, course_id)
  values (caller_id, matched_course.id)
  on conflict (user_id, course_id) do nothing;

  return jsonb_build_object(
    'status', 'joined',
    'course_id', matched_course.id,
    'course_name', matched_course.name
  );
end;
$$;

-- ============================================================================
-- 4. Room member count helper (returns count only for room members or admins)
-- ============================================================================

create or replace function public.get_room_member_count(target_course_id uuid)
returns integer
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    return null;
  end if;

  if not (public.is_course_member(target_course_id) or public.is_admin()) then
    return null;
  end if;

  return (
    select count(*)::integer
    from public.memberships m
    where m.course_id = target_course_id
  );
end;
$$;

-- ============================================================================
-- 5. Admin-only RPCs (enforced in Postgres via public.is_admin())
-- ============================================================================

create or replace function public.admin_reset_course_code(target_course_id uuid)
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  new_code text;
begin
  if not public.is_admin() then
    raise exception 'Admin access required.'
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
  if not public.is_admin() then
    raise exception 'Admin access required.'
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

-- ============================================================================
-- 6. Explicit least-privilege GRANTs and REVOKEs
-- ============================================================================

-- Revoke everything from anon and public on all new tables
revoke all on table public.courses from public, anon, authenticated;
revoke all on table public.memberships from public, anon, authenticated;
revoke all on table public.join_code_attempts from public, anon, authenticated;

-- Schema usage for authenticated
grant usage on schema public to authenticated;

-- courses:
-- - SELECT: members see only their own joined courses via RLS; admins see all.
-- - INSERT (name only): admins only via RLS; code & created_by are set by trigger.
-- - UPDATE (name only): admins only via RLS; code resets go through admin_reset_course_code().
-- - DELETE: NOT granted (no course deletion in Step 2).
grant select (id, name, code, created_by, created_at) on table public.courses to authenticated;
grant insert (name) on table public.courses to authenticated;
grant update (name) on table public.courses to authenticated;

-- memberships:
-- - SELECT: own memberships or admin via RLS.
-- - INSERT: NOT granted (joining happens ONLY through join_course(code)).
-- - UPDATE: NOT granted.
-- - DELETE: own membership (leave room) or admin (remove member) via RLS.
grant select (user_id, course_id, joined_at) on table public.memberships to authenticated;
grant delete on table public.memberships to authenticated;

-- join_code_attempts: NO direct grants to authenticated at all (RPC-only).

-- Function execute grants
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

revoke all on function public.is_course_member(uuid) from public, anon;
grant execute on function public.is_course_member(uuid) to authenticated;

revoke all on function public.generate_course_code() from public, anon, authenticated;
revoke all on function public.set_course_defaults() from public, anon, authenticated;

revoke all on function public.join_course(text) from public, anon;
grant execute on function public.join_course(text) to authenticated;

revoke all on function public.get_room_member_count(uuid) from public, anon;
grant execute on function public.get_room_member_count(uuid) to authenticated;

revoke all on function public.admin_reset_course_code(uuid) from public, anon;
grant execute on function public.admin_reset_course_code(uuid) to authenticated;

revoke all on function public.admin_list_course_members() from public, anon;
grant execute on function public.admin_list_course_members() to authenticated;

-- ============================================================================
-- 7. Enable Row Level Security (RLS) on all Step 2 tables
-- ============================================================================

alter table public.courses enable row level security;
alter table public.memberships enable row level security;
alter table public.join_code_attempts enable row level security;

-- courses policies
drop policy if exists "Members and admins can read allowed courses" on public.courses;
create policy "Members and admins can read allowed courses"
  on public.courses
  for select
  to authenticated
  using (public.is_course_member(id) or public.is_admin());

drop policy if exists "Admins can create courses" on public.courses;
create policy "Admins can create courses"
  on public.courses
  for insert
  to authenticated
  with check (public.is_admin());

drop policy if exists "Admins can update courses" on public.courses;
create policy "Admins can update courses"
  on public.courses
  for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- memberships policies
drop policy if exists "Users can read own memberships and admins can read all" on public.memberships;
create policy "Users can read own memberships and admins can read all"
  on public.memberships
  for select
  to authenticated
  using (auth.uid() = user_id or public.is_admin());

drop policy if exists "Users can leave rooms and admins can remove members" on public.memberships;
create policy "Users can leave rooms and admins can remove members"
  on public.memberships
  for delete
  to authenticated
  using (auth.uid() = user_id or public.is_admin());
