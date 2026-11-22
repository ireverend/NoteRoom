-- NoteRoom - Step 1 Update: Profile Fields, Font Preference, and RLS Privilege Fix
-- Run this entire script once in Supabase Dashboard -> SQL Editor.
--
-- What this script does:
-- 1. Adds optional department, study_year, and font (5 allowed fonts, default 'georgia')
--    columns to public.profiles.
-- 2. Updates handle_new_user() so new signups also save their initial font choice.
-- 3. Backfills a member profile row for any existing user who signed up before this fix.
-- 4. Fixes the 42501 "permission denied for table profiles" bug by granting least-privilege
--    SQL permissions to the 'authenticated' role (while revoking all access from 'anon').
--    Notably, 'role' is NOT included in the column-level UPDATE grant — giving double
--    protection alongside the prevent_profile_role_escalation trigger and Row Level Security.
-- 5. Keeps Row Level Security enabled, keeps role escalation protection, and keeps the
--    @stu.aydin.edu.tr email signup check intact.

-- ============================================================================
-- 1. Add department, study_year, and font columns to public.profiles
-- ============================================================================

alter table public.profiles
  add column if not exists department text not null default '',
  add column if not exists study_year text not null default '',
  add column if not exists font text not null default 'georgia';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'profiles_font_check'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_font_check
      check (font in ('georgia', 'lora', 'inter', 'open_sans', 'arial'));
  end if;
end;
$$;

-- ============================================================================
-- 2. Update handle_new_user() to include font preference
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
  meta_font text;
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

  meta_font := lower(trim(coalesce(new.raw_user_meta_data ->> 'font', 'georgia')));
  if meta_font not in ('georgia', 'lora', 'inter', 'open_sans', 'arial') then
    meta_font := 'georgia';
  end if;

  insert into public.profiles (id, display_name, preferred_language, theme, font, role)
  values (
    new.id,
    coalesce(meta_display_name, fallback_name),
    meta_language,
    meta_theme,
    meta_font,
    'member'
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

-- ============================================================================
-- 3. Backfill any existing auth.users row missing a profile
-- ============================================================================

insert into public.profiles (id, display_name, preferred_language, theme, font, role)
select
  u.id,
  coalesce(
    nullif(trim(coalesce(u.raw_user_meta_data ->> 'display_name', '')), ''),
    split_part(coalesce(u.email, ''), '@', 1)
  ),
  case
    when lower(trim(coalesce(u.raw_user_meta_data ->> 'preferred_language', 'tr'))) in ('tr', 'en')
      then lower(trim(u.raw_user_meta_data ->> 'preferred_language'))
    else 'tr'
  end,
  case
    when lower(trim(coalesce(u.raw_user_meta_data ->> 'theme', 'system'))) in ('light', 'dark', 'system')
      then lower(trim(u.raw_user_meta_data ->> 'theme'))
    else 'system'
  end,
  'georgia',
  'member'
from auth.users u
where not exists (
  select 1 from public.profiles p where p.id = u.id
);

-- ============================================================================
-- 4. Tighten prevent_profile_role_escalation() search_path
-- ============================================================================

create or replace function public.prevent_profile_role_escalation()
returns trigger
language plpgsql
set search_path = public, auth
as $$
begin
  if new.role is distinct from old.role and coalesce(auth.role(), '') = 'authenticated' then
    raise exception 'You are not allowed to change your role.'
      using errcode = 'insufficient_privilege';
  end if;

  return new;
end;
$$;

-- ============================================================================
-- 5. Fix 42501 permission denied: least-privilege SQL grants + RLS
-- ============================================================================

-- Unauthenticated visitors must have zero access to profiles
revoke all on table public.profiles from anon;
revoke all on table public.profiles from public;

-- Authenticated users get schema usage + SELECT + column-restricted INSERT/UPDATE.
-- Notice 'role', 'id', and 'created_at' are NOT granted for UPDATE, so regular users
-- can never modify their own role even before the trigger runs.
grant usage on schema public to authenticated;
grant select on table public.profiles to authenticated;
grant insert (id, display_name, department, study_year, preferred_language, theme, font, role)
  on table public.profiles to authenticated;
grant update (display_name, department, study_year, preferred_language, theme, font)
  on table public.profiles to authenticated;

-- Ensure Row Level Security remains enabled and enforced for every row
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
