-- NoteRoom - Build Step 1 SQL Setup
-- Run this entire script once in Supabase Dashboard -> SQL Editor.
--
-- What this script sets up:
-- 1. Database-level email domain check on auth.users:
--    Only addresses ending in @stu.aydin.edu.tr can sign up (even if someone bypasses the website form).
-- 2. public.profiles table:
--    Stores display_name, preferred_language ('tr' or 'en'), theme ('system', 'light', or 'dark'),
--    and role ('member' or 'admin', defaulting to 'member').
-- 3. Automatic profile creation when a user signs up.
-- 4. Row Level Security (RLS) so each user can only read and edit their own profile,
--    and a trigger preventing users from promoting themselves to 'admin'.

-- ============================================================================
-- 1. Enforce @stu.aydin.edu.tr email restriction in the database
-- ============================================================================

create or replace function public.enforce_aydin_student_email()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  normalized_email text;
begin
  normalized_email := lower(trim(coalesce(new.email, '')));

  if normalized_email = '' or (
    normalized_email !~ '^[^@\s]+@stu\.aydin\.edu\.tr$'
    -- =========================================================================
    -- TEMPORARY TEST ONLY: REMOVE BEFORE LAUNCH
    -- Allows one exact personal test email so signup & 6-digit OTP can be tested
    -- before launch. Does NOT allow other @gmail.com addresses.
    -- =========================================================================
    and normalized_email <> 'sadeqsadeq405@gmail.com'
  ) then
    raise exception 'Only @stu.aydin.edu.tr email addresses are allowed.'
      using errcode = 'check_violation';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_enforce_aydin_student_email on auth.users;

create trigger trg_enforce_aydin_student_email
  before insert or update of email on auth.users
  for each row
  execute function public.enforce_aydin_student_email();

-- ============================================================================
-- 2. Create the profiles table
-- ============================================================================

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  preferred_language text not null default 'tr'
    constraint profiles_preferred_language_check check (preferred_language in ('tr', 'en')),
  theme text not null default 'system'
    constraint profiles_theme_check check (theme in ('light', 'dark', 'system')),
  role text not null default 'member'
    constraint profiles_role_check check (role in ('member', 'admin')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Keep updated_at current on every update
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_updated_at on public.profiles;

create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row
  execute function public.set_updated_at();

-- ============================================================================
-- 3. Prevent regular users from changing their own role to 'admin'
-- ============================================================================

create or replace function public.prevent_profile_role_escalation()
returns trigger
language plpgsql
as $$
begin
  if new.role is distinct from old.role and coalesce(auth.role(), '') = 'authenticated' then
    raise exception 'You are not allowed to change your role.'
      using errcode = 'insufficient_privilege';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_prevent_profile_role_escalation on public.profiles;

create trigger trg_prevent_profile_role_escalation
  before update on public.profiles
  for each row
  execute function public.prevent_profile_role_escalation();

-- ============================================================================
-- 4. Automatically create a profile row whenever a new user signs up
-- ============================================================================

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  meta_display_name text;
  meta_language text;
  meta_theme text;
  fallback_name text;
begin
  fallback_name := split_part(coalesce(new.email, ''), '@', 1);
  meta_display_name := nullif(trim(coalesce(new.raw_user_meta_data ->> 'display_name', '')), '');

  meta_language := lower(trim(coalesce(new.raw_user_meta_data ->> 'preferred_language', 'tr')));
  if meta_language not in ('tr', 'en') then
    meta_language := 'tr';
  end if;

  meta_theme := lower(trim(coalesce(new.raw_user_meta_data ->> 'theme', 'system')));
  if meta_theme not in ('light', 'dark', 'system') then
    meta_theme := 'system';
  end if;

  insert into public.profiles (id, display_name, preferred_language, theme, role)
  values (
    new.id,
    coalesce(meta_display_name, fallback_name),
    meta_language,
    meta_theme,
    'member'
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;

create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function public.handle_new_user();

-- ============================================================================
-- 5. Enable Row Level Security (RLS) on profiles
-- ============================================================================

alter table public.profiles enable row level security;

drop policy if exists "Users can read their own profile" on public.profiles;
create policy "Users can read their own profile"
  on public.profiles
  for select
  to authenticated
  using (auth.uid() = id);

drop policy if exists "Users can update their own profile" on public.profiles;
create policy "Users can update their own profile"
  on public.profiles
  for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

drop policy if exists "Users can insert their own member profile" on public.profiles;
create policy "Users can insert their own member profile"
  on public.profiles
  for insert
  to authenticated
  with check (auth.uid() = id and role = 'member');
