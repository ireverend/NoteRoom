-- NoteRoom - Step 6 Fix: Allow attaching/deleting files and editing/deleting posts & comments
-- without granting SELECT on posts.author_id or comments.author_id.
-- Run this entire script once in Supabase Dashboard -> SQL Editor.
--
-- Exact cause of "[42501] permission denied for table posts":
-- Step 6 revoked SELECT on public.posts.author_id (and public.comments.author_id) from
-- `authenticated` so nobody can read or filter by author_id on anonymous items.
-- However, the RLS policies on public.post_files (INSERT and DELETE) contained subqueries
-- reading `public.posts.author_id` as the logged-in user (`authenticated`), causing Postgres
-- to fail with 42501 when attaching or deleting files.
--
-- Fix:
-- Replace those direct author_id reads in RLS policies with SECURITY DEFINER boolean helpers
-- (fixed search_path = public, revoked from public/anon) that only check `author_id = auth.uid()`
-- for the caller themself — never exposing any author_id or accepting another user's ID.

-- ============================================================================
-- 1. Safe boolean author-check helpers (SECURITY DEFINER, fixed search_path)
-- ============================================================================

create or replace function public.is_post_author(target_post_id uuid)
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
      and p.author_id = auth.uid()
  );
$$;

create or replace function public.is_post_author_in_course(target_post_id uuid)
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
      and p.author_id = auth.uid()
      and public.is_course_member(p.course_id)
  );
$$;

create or replace function public.is_comment_author(target_comment_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null and exists (
    select 1
    from public.comments c
    where c.id = target_comment_id
      and c.author_id = auth.uid()
  );
$$;

create or replace function public.is_comment_author_in_course(target_comment_id uuid)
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
      and c.author_id = auth.uid()
      and public.is_course_member(p.course_id)
  );
$$;

-- Restrict execution strictly to authenticated users (anon/public cannot execute)
revoke all on function public.is_post_author(uuid) from public, anon;
grant execute on function public.is_post_author(uuid) to authenticated;

revoke all on function public.is_post_author_in_course(uuid) from public, anon;
grant execute on function public.is_post_author_in_course(uuid) to authenticated;

revoke all on function public.is_comment_author(uuid) from public, anon;
grant execute on function public.is_comment_author(uuid) to authenticated;

revoke all on function public.is_comment_author_in_course(uuid) from public, anon;
grant execute on function public.is_comment_author_in_course(uuid) to authenticated;

-- ============================================================================
-- 2. Update public.post_files RLS policies (fixes file attach & file delete)
-- ============================================================================

drop policy if exists "Post authors can attach files to their own posts" on public.post_files;
create policy "Post authors can attach files to their own posts"
  on public.post_files
  for insert
  to authenticated
  with check (public.is_post_author_in_course(post_id));

drop policy if exists "Authors and admins can remove post files" on public.post_files;
create policy "Authors and admins can remove post files"
  on public.post_files
  for delete
  to authenticated
  using (public.is_post_author(post_id) or public.is_admin());

-- ============================================================================
-- 3. Harden public.posts & public.comments UPDATE/DELETE policies the same way
-- ============================================================================

drop policy if exists "Authors can edit their own posts" on public.posts;
create policy "Authors can edit their own posts"
  on public.posts
  for update
  to authenticated
  using (public.is_post_author_in_course(id))
  with check (public.is_post_author_in_course(id));

drop policy if exists "Authors and admins can delete posts" on public.posts;
create policy "Authors and admins can delete posts"
  on public.posts
  for delete
  to authenticated
  using (public.is_post_author(id) or public.is_admin());

drop policy if exists "Authors can edit their own comments" on public.comments;
create policy "Authors can edit their own comments"
  on public.comments
  for update
  to authenticated
  using (public.is_comment_author_in_course(id))
  with check (public.is_comment_author_in_course(id));

drop policy if exists "Authors and admins can delete comments" on public.comments;
create policy "Authors and admins can delete comments"
  on public.comments
  for delete
  to authenticated
  using (public.is_comment_author(id) or public.is_admin());
