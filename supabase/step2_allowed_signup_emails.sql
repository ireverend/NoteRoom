-- NoteRoom - Allowed Signup Emails (@stu.aydin.edu.tr + SQL-only allowlist)
-- Run this entire script once in Supabase Dashboard -> SQL Editor.
--
-- What this script does:
-- 1. Creates public.allowed_signup_emails (exact addresses, stored lowercase, case-insensitive).
-- 2. Locks down public.allowed_signup_emails completely:
--    - REVOKE ALL from public, anon, and authenticated.
--    - Row Level Security ENABLED with ZERO policies.
--    - Nobody can read or edit it through the app or API — only you in the SQL Editor.
--    - Being in this table NEVER grants admin (profiles.role is always 'member' on signup).
-- 3. Seeds it with sadeqsadeq405@gmail.com.
-- 4. Replaces the auth.users trigger (signups AND email changes) so ONLY:
--    - emails ending in @stu.aydin.edu.tr, OR
--    - exact emails present in public.allowed_signup_emails (case-insensitive)
--    are allowed. Every other exception is removed.
--    Existing accounts keep working because unchanged emails on UPDATE pass through.
--
-- HOW TO ADD AN EMAIL BY HAND IN SQL EDITOR:
--   insert into public.allowed_signup_emails (email) values ('friend@example.com') on conflict do nothing;
--
-- HOW TO REMOVE AN EMAIL BY HAND IN SQL EDITOR:
--   delete from public.allowed_signup_emails where email = lower('friend@example.com');

-- ============================================================================
-- 1. Create public.allowed_signup_emails table
-- ============================================================================

create table if not exists public.allowed_signup_emails (
  email text primary key
    constraint allowed_signup_emails_format_check
      check (email = lower(trim(email)) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  created_at timestamptz not null default now()
);

-- Auto-normalize inserted/updated rows to trimmed lowercase
create or replace function public.normalize_allowed_signup_email()
returns trigger
language plpgsql
as $$
begin
  new.email := lower(trim(coalesce(new.email, '')));
  return new;
end;
$$;

drop trigger if exists trg_normalize_allowed_signup_email on public.allowed_signup_emails;

create trigger trg_normalize_allowed_signup_email
  before insert or update of email on public.allowed_signup_emails
  for each row
  execute function public.normalize_allowed_signup_email();

-- ============================================================================
-- 2. Lock down allowed_signup_emails (REVOKE ALL + RLS ON + NO POLICIES)
-- ============================================================================

revoke all on table public.allowed_signup_emails from public, anon, authenticated;
revoke all on function public.normalize_allowed_signup_email() from public, anon, authenticated;

alter table public.allowed_signup_emails enable row level security;

-- Drop any policies if someone ever added one, so there are zero policies
do $$
declare
  pol record;
begin
  for pol in
    select policyname
    from pg_policies
    where schemaname = 'public'
      and tablename = 'allowed_signup_emails'
  loop
    execute format('drop policy if exists %I on public.allowed_signup_emails', pol.policyname);
  end loop;
end;
$$;

-- Revoke access to the old domain-settings RPC if it exists from an earlier migration
do $$
begin
  if exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'get_allowed_email_domains'
  ) then
    execute 'revoke all on function public.get_allowed_email_domains() from public, anon, authenticated';
  end if;
end;
$$;

-- ============================================================================
-- 3. Seed allowed_signup_emails
-- ============================================================================

insert into public.allowed_signup_emails (email)
values ('sadeqsadeq405@gmail.com')
on conflict (email) do nothing;

-- ============================================================================
-- 4. Enforce @stu.aydin.edu.tr OR allowed_signup_emails on auth.users
-- ============================================================================

create or replace function public.enforce_aydin_student_email()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  normalized_email text;
  is_listed boolean;
begin
  normalized_email := lower(trim(coalesce(new.email, '')));

  -- Let existing accounts keep working when an UPDATE does not change the email
  if tg_op = 'UPDATE' and lower(trim(coalesce(old.email, ''))) = normalized_email then
    return new;
  end if;

  if normalized_email = '' or normalized_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'Please provide a valid email address.'
      using errcode = 'check_violation';
  end if;

  -- Allow @stu.aydin.edu.tr student emails
  if normalized_email ~ '^[^@\s]+@stu\.aydin\.edu\.tr$' then
    return new;
  end if;

  -- Otherwise allow only exact case-insensitive matches in public.allowed_signup_emails
  select exists (
    select 1
    from public.allowed_signup_emails a
    where lower(trim(a.email)) = normalized_email
  )
  into is_listed;

  if coalesce(is_listed, false) then
    return new;
  end if;

  raise exception 'Only @stu.aydin.edu.tr email addresses or allowed signup emails are permitted.'
    using errcode = 'check_violation';
end;
$$;

drop trigger if exists trg_enforce_aydin_student_email on auth.users;

create trigger trg_enforce_aydin_student_email
  before insert or update of email on auth.users
  for each row
  execute function public.enforce_aydin_student_email();
