-- NoteRoom - Build Step 7 SQL Setup: Legal Consent Timestamp & Self-Service Account Deletion
-- Run this entire script once in Supabase Dashboard -> SQL Editor (after Steps 1–6).
--
-- What this script sets up:
-- 1. Adds accepted_terms_at (timestamptz) to public.profiles so signup consent is recorded.
-- 2. Updates handle_new_user() to save accepted_terms_at from signup metadata.
-- 3. Adds get_own_storage_paths() (SECURITY DEFINER, authenticated only) so the server can
--    remove ALL of the logged-in user's Storage files (including anonymous posts and legacy uploads)
--    via the Storage API before deleting their account — without needing a service_role key.
-- 4. Adds delete_own_account() (SECURITY DEFINER, authenticated only) that deletes ONLY
--    auth.uid()'s own data (reports made by them, comments, posts, memberships, profile,
--    rate-limit logs, and auth.users row) with zero ability to target another user.

-- ============================================================================
-- 1. Add accepted_terms_at column to public.profiles
-- ============================================================================

alter table public.profiles
  add column if not exists accepted_terms_at timestamptz;

-- Ensure authenticated users can read their own accepted_terms_at (not updatable after signup)
grant select (accepted_terms_at) on table public.profiles to authenticated;
grant insert (accepted_terms_at) on table public.profiles to authenticated;

-- ============================================================================
-- 2. Update handle_new_user() to store accepted_terms_at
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

  meta_language := lower(trim(coalesce(new.raw_user_meta_data ->> 'preferred_language', 'tr')));
  if meta_language not in ('tr', 'en') then
    meta_language := 'tr';
  end if;

  meta_theme := lower(trim(coalesce(new.raw_user_meta_data ->> 'theme', 'system')));
  if meta_theme not in ('light', 'dark', 'system') then
    meta_theme := 'system';
  end if;

  meta_font := lower(trim(coalesce(new.raw_user_meta_data ->> 'font', 'lora')));
  if meta_font not in ('georgia', 'lora', 'inter', 'open_sans', 'arial') then
    meta_font := 'lora';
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
    accepted_terms_at
  )
  values (
    new.id,
    coalesce(meta_display_name, fallback_name),
    meta_language,
    meta_theme,
    meta_font,
    'member',
    meta_terms_at
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

-- ============================================================================
-- 3. Collect all Storage file paths owned by the logged-in user (including anonymous posts)
-- ============================================================================

create or replace function public.get_own_storage_paths()
returns text[]
language plpgsql
stable
security definer
set search_path = public, storage
as $$
declare
  caller_id uuid := auth.uid();
  paths text[];
begin
  if caller_id is null then
    raise exception 'Authentication required.'
      using errcode = 'insufficient_privilege';
  end if;

  select coalesce(array_agg(distinct path), '{}'::text[])
  into paths
  from (
    select f.storage_path as path
    from public.post_files f
    join public.posts p on p.id = f.post_id
    where p.author_id = caller_id

    union

    select o.name as path
    from storage.objects o
    where o.bucket_id = 'course-files'
      and o.owner = caller_id
  ) combined
  where path is not null and path <> '';

  return paths;
end;
$$;

revoke all on function public.get_own_storage_paths() from public, anon;
grant execute on function public.get_own_storage_paths() to authenticated;

-- ============================================================================
-- 4. Delete the logged-in user's own account and all associated database records
-- ============================================================================

create or replace function public.delete_own_account()
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  caller_id uuid := auth.uid();
begin
  if caller_id is null then
    raise exception 'Authentication required.'
      using errcode = 'insufficient_privilege';
  end if;

  -- Explicitly clean up user-authored rows (including anonymous posts & comments)
  delete from public.reports where reporter_id = caller_id;
  delete from public.comments where author_id = caller_id;
  delete from public.posts where author_id = caller_id;
  delete from public.memberships where user_id = caller_id;
  delete from public.profiles where id = caller_id;

  -- Delete the auth user (cascades sessions, refresh tokens, identities, and rate-limit logs)
  delete from auth.users where id = caller_id;
end;
$$;

revoke all on function public.delete_own_account() from public, anon;
grant execute on function public.delete_own_account() to authenticated;

-- ============================================================================
-- 5. Ensure users can read/remove their own Storage files even after leaving a course
-- ============================================================================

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
      or public.is_admin()
    )
  );
