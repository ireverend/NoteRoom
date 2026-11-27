-- NoteRoom - Step 9 SQL Setup: "How to use NoteRoom" Walkthrough Flag & Password Reset Rate-Limit Guard
-- Run this entire script once in Supabase Dashboard -> SQL Editor (after step8_roles_approvals_rooms.sql).
--
-- What this migration does:
-- 1. Adds walkthrough_done (boolean default false) to public.profiles, marks all EXISTING
--    accounts as walkthrough_done = true so existing users skip the first-time walkthrough,
--    and grants authenticated users column-level SELECT/INSERT/UPDATE on walkthrough_done.
-- 2. Updates handle_new_user() so newly registered accounts start with onboarding_done = false
--    and walkthrough_done = false (and defaults: language 'en', font 'inter', theme 'system').
-- 3. Ensures public.password_reset_rate_limit_events and public.check_password_reset_rate_limit()
--    exist with anon/authenticated EXECUTE grants (table remains locked down with RLS + REVOKE ALL).

-- ============================================================================
-- 1. Add walkthrough_done flag (existing users -> true, new users -> false)
-- ============================================================================

do $$
begin
  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'profiles'
      and column_name = 'walkthrough_done'
  ) then
    alter table public.profiles
      add column walkthrough_done boolean not null default false;

    -- Existing users skip the one-time walkthrough automatically
    update public.profiles
      set walkthrough_done = true;
  end if;
end;
$$;

grant select (walkthrough_done) on table public.profiles to authenticated;
grant insert (walkthrough_done) on table public.profiles to authenticated;
grant update (walkthrough_done) on table public.profiles to authenticated;

-- ============================================================================
-- 2. Update handle_new_user() to set onboarding_done = false & walkthrough_done = false
-- ============================================================================

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  fallback_name text;
  meta_display_name text;
  meta_language text;
  meta_theme text;
  meta_font text;
  meta_terms_at timestamptz;
begin
  fallback_name := split_part(coalesce(new.email, ''), '@', 1);
  meta_display_name := nullif(trim(coalesce(new.raw_user_meta_data ->> 'display_name', '')), '');
  meta_language := coalesce(nullif(new.raw_user_meta_data ->> 'preferred_language', ''), 'en');
  meta_theme := coalesce(nullif(new.raw_user_meta_data ->> 'theme', ''), 'system');
  meta_font := coalesce(nullif(new.raw_user_meta_data ->> 'font', ''), 'inter');

  if meta_language not in ('tr', 'en') then
    meta_language := 'en';
  end if;
  if meta_theme not in ('system', 'light', 'dark') then
    meta_theme := 'system';
  end if;
  if meta_font not in ('georgia', 'lora', 'inter', 'open_sans', 'arial') then
    meta_font := 'inter';
  end if;

  if nullif(new.raw_user_meta_data ->> 'accepted_terms_at', '') is not null then
    begin
      meta_terms_at := (new.raw_user_meta_data ->> 'accepted_terms_at')::timestamptz;
    exception when others then
      meta_terms_at := now();
    end;
  else
    meta_terms_at := now();
  end if;

  insert into public.profiles (
    id,
    display_name,
    preferred_language,
    theme,
    font,
    role,
    accepted_terms_at,
    onboarding_done,
    walkthrough_done
  )
  values (
    new.id,
    coalesce(meta_display_name, fallback_name),
    meta_language,
    meta_theme,
    meta_font,
    'member',
    meta_terms_at,
    false,
    false
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

-- ============================================================================
-- 3. Ensure 6-digit password reset rate limiting is present & properly granted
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
