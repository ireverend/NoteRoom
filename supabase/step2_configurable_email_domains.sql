-- NoteRoom - Configurable Allowed Email Domains Setting
-- Run this entire script once in Supabase Dashboard -> SQL Editor.
--
-- What this script does:
-- 1. Creates a single-row public.app_settings table with an `allowed_email_domains` list.
--    - Empty list ('{}') = any valid email address can sign up.
--    - Non-empty list (e.g. array['stu.aydin.edu.tr']) = ONLY emails from those domains can sign up.
-- 2. Sets `allowed_email_domains` to empty ('{}') right now so any valid email can sign up.
-- 3. Updates the auth.users signup trigger to read `allowed_email_domains` from public.app_settings,
--    and removes the old temporary Gmail exception.
-- 4. Exposes a read-only get_allowed_email_domains() RPC so the website forms stay in sync
--    automatically whenever you flip the database setting.
--
-- HOW TO TURN UNI-ONLY BACK ON LATER (one SQL command):
--   update public.app_settings set allowed_email_domains = array['stu.aydin.edu.tr'];
--
-- HOW TO ALLOW ANY EMAIL AGAIN:
--   update public.app_settings set allowed_email_domains = '{}';

-- ============================================================================
-- 1. Create single-row app_settings table
-- ============================================================================

create table if not exists public.app_settings (
  id boolean primary key default true
    constraint app_settings_singleton_check check (id = true),
  allowed_email_domains text[] not null default '{}'::text[],
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_app_settings_updated_at on public.app_settings;

create trigger trg_app_settings_updated_at
  before update on public.app_settings
  for each row
  execute function public.set_updated_at();

-- Initialize (or update) the single settings row to empty list = any valid email allowed
insert into public.app_settings (id, allowed_email_domains)
values (true, '{}'::text[])
on conflict (id) do update
  set allowed_email_domains = '{}'::text[];

-- ============================================================================
-- 2. Lock down app_settings with RLS and REVOKEs
-- ============================================================================

revoke all on table public.app_settings from public, anon, authenticated;
alter table public.app_settings enable row level security;

-- Read-only RPC so auth forms know which domains (if any) are currently required
create or replace function public.get_allowed_email_domains()
returns text[]
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select s.allowed_email_domains from public.app_settings s where s.id = true),
    '{}'::text[]
  );
$$;

revoke all on function public.get_allowed_email_domains() from public;
grant execute on function public.get_allowed_email_domains() to anon, authenticated;

-- ============================================================================
-- 3. Update the database-level email signup trigger (removes temporary Gmail rule)
-- ============================================================================

create or replace function public.enforce_aydin_student_email()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  normalized_email text;
  email_domain text;
  allowed_domains text[];
  is_allowed boolean;
begin
  normalized_email := lower(trim(coalesce(new.email, '')));

  -- Always require a valid email format
  if normalized_email = '' or normalized_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'Please provide a valid email address.'
      using errcode = 'check_violation';
  end if;

  -- Load the configured allowed domain list (empty array = any valid email allowed)
  select coalesce(s.allowed_email_domains, '{}'::text[])
  into allowed_domains
  from public.app_settings s
  where s.id = true;

  if coalesce(array_length(allowed_domains, 1), 0) > 0 then
    email_domain := split_part(normalized_email, '@', 2);

    select exists (
      select 1
      from unnest(allowed_domains) as d(domain_entry)
      where ltrim(lower(trim(d.domain_entry)), '@') = email_domain
    )
    into is_allowed;

    if not coalesce(is_allowed, false) then
      raise exception 'Only emails from allowed domains are permitted.'
        using errcode = 'check_violation';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_enforce_aydin_student_email on auth.users;

create trigger trg_enforce_aydin_student_email
  before insert or update of email on auth.users
  for each row
  execute function public.enforce_aydin_student_email();
