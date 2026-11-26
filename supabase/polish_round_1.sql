-- NoteRoom - Polish Round 1 SQL Setup
-- Run this entire script once in Supabase Dashboard -> SQL Editor (after Steps 1–7).
--
-- What this script sets up:
-- 1. Changes database defaults on public.profiles for NEW profiles only:
--    preferred_language = 'en', font = 'inter', theme = 'system'.
--    Existing users' saved preferences are NOT modified.
-- 2. Adds onboarding_done (boolean default false) to public.profiles, marks all
--    EXISTING accounts as onboarding_done = true so they never see the onboarding page,
--    and grants authenticated users column-level SELECT/INSERT/UPDATE on onboarding_done.
-- 3. Updates handle_new_user() to use the new defaults ('en', 'inter', 'system')
--    and set onboarding_done = false for new signups.
-- 4. Adds password_reset_rate_limit_events (RLS on, zero direct access) and
--    check_password_reset_rate_limit(email, event_type) to rate-limit forgot-password
--    code requests (5/hour) and code verification attempts (10/hour) per email without
--    ever revealing whether an email has an account.

-- ============================================================================
-- 1. New profile defaults for NEW accounts only (do not alter existing rows)
-- ============================================================================

alter table public.profiles
  alter column preferred_language set default 'en',
  alter column font set default 'inter',
  alter column theme set default 'system';

-- ============================================================================
-- 2. Add onboarding_done flag (existing accounts -> true, new accounts -> false)
-- ============================================================================

do $$
begin
  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'profiles'
      and column_name = 'onboarding_done'
  ) then
    alter table public.profiles
      add column onboarding_done boolean not null default false;

    -- Existing users have already used NoteRoom and must never see the first-login page
    update public.profiles
      set onboarding_done = true;
  end if;
end;
$$;

grant select (onboarding_done) on table public.profiles to authenticated;
grant insert (onboarding_done) on table public.profiles to authenticated;
grant update (onboarding_done) on table public.profiles to authenticated;

-- ============================================================================
-- 3. Update handle_new_user() with new defaults and onboarding_done = false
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
  meta_terms_raw text;
  meta_terms_at timestamptz;
  fallback_name text;
begin
  fallback_name := split_part(coalesce(new.email, ''), '@', 1);
  meta_display_name := nullif(trim(coalesce(new.raw_user_meta_data ->> 'display_name', '')), '');

  meta_language := lower(trim(coalesce(new.raw_user_meta_data ->> 'preferred_language', 'en')));
  if meta_language not in ('tr', 'en') then
    meta_language := 'en';
  end if;

  meta_theme := lower(trim(coalesce(new.raw_user_meta_data ->> 'theme', 'system')));
  if meta_theme not in ('light', 'dark', 'system') then
    meta_theme := 'system';
  end if;

  meta_font := lower(trim(coalesce(new.raw_user_meta_data ->> 'font', 'inter')));
  if meta_font not in ('georgia', 'lora', 'inter', 'open_sans', 'arial') then
    meta_font := 'inter';
  end if;

  meta_terms_raw := nullif(trim(coalesce(new.raw_user_meta_data ->> 'accepted_terms_at', '')), '');
  if meta_terms_raw is not null then
    begin
      meta_terms_at := meta_terms_raw::timestamptz;
    exception when others then
      meta_terms_at := now();
    end;
  else
    meta_terms_at := null;
  end if;

  insert into public.profiles (
    id,
    display_name,
    preferred_language,
    theme,
    font,
    role,
    accepted_terms_at,
    onboarding_done
  )
  values (
    new.id,
    coalesce(meta_display_name, fallback_name),
    meta_language,
    meta_theme,
    meta_font,
    'member',
    meta_terms_at,
    false
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

-- ============================================================================
-- 4. Forgot-password rate limiting (per email hash; never reveals account existence)
-- ============================================================================

create table if not exists public.password_reset_rate_limit_events (
  id uuid primary key default gen_random_uuid(),
  email_hash text not null,
  event_type text not null check (event_type in ('request', 'verify')),
  created_at timestamptz not null default now()
);

create index if not exists idx_pw_reset_rate_limit_lookup
  on public.password_reset_rate_limit_events (email_hash, event_type, created_at desc);

revoke all on table public.password_reset_rate_limit_events from public, anon, authenticated;
alter table public.password_reset_rate_limit_events enable row level security;

create or replace function public.check_password_reset_rate_limit(
  target_email text,
  target_event_type text
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  normalized_email text;
  hashed_email text;
  recent_count integer;
  max_allowed integer;
begin
  normalized_email := lower(trim(coalesce(target_email, '')));
  if normalized_email = '' or target_event_type not in ('request', 'verify') then
    return false;
  end if;

  hashed_email := md5(normalized_email);
  max_allowed := case when target_event_type = 'request' then 5 else 10 end;

  select count(*)::integer
  into recent_count
  from public.password_reset_rate_limit_events e
  where e.email_hash = hashed_email
    and e.event_type = target_event_type
    and e.created_at > now() - interval '1 hour';

  if recent_count >= max_allowed then
    return false;
  end if;

  insert into public.password_reset_rate_limit_events (email_hash, event_type)
  values (hashed_email, target_event_type);

  delete from public.password_reset_rate_limit_events e
  where e.email_hash = hashed_email
    and e.created_at < now() - interval '24 hours';

  return true;
end;
$$;

revoke all on function public.check_password_reset_rate_limit(text, text) from public;
grant execute on function public.check_password_reset_rate_limit(text, text) to anon, authenticated;
