-- NoteRoom - Step 3 Update: Fixed Post Categories & Optional Week
-- Run this entire script once in Supabase Dashboard -> SQL Editor (after step3_posts_storage.sql).
--
-- What this script does:
-- 1. Adds a required `category` column to public.posts limited to 9 fixed values:
--    lecture_notes, quiz, midterm, final, homework, lab, question, review, other.
-- 2. Migrates existing posts: posts with a week become 'lecture_notes'; others become 'other'.
-- 3. Makes `week` optional (nullable, still 1..20 whenever set).
-- 4. Removes the old free-text `topic` column and updates insert/update triggers & get_course_posts().
-- 5. Keeps all existing Row Level Security policies, rate limits, storage policies, and grants intact,
--    and grants column-level access to the new `category` column for `authenticated`.

-- ============================================================================
-- 1. Add category column, migrate existing posts, make week nullable, drop topic
-- ============================================================================

alter table public.posts
  add column if not exists category text not null default 'lecture_notes';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'posts_category_check'
      and conrelid = 'public.posts'::regclass
  ) then
    alter table public.posts
      add constraint posts_category_check
      check (
        category in (
          'lecture_notes',
          'quiz',
          'midterm',
          'final',
          'homework',
          'lab',
          'question',
          'review',
          'other'
        )
      );
  end if;
end;
$$;

-- Migrate existing posts before dropping topic:
-- posts with a week -> 'lecture_notes', posts without a week -> 'other'
do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'posts'
      and column_name = 'topic'
  ) then
    update public.posts
    set category = case
      when week is not null then 'lecture_notes'
      else 'other'
    end;
  end if;
end;
$$;

-- Make week optional (nullable, still 1..20 when set)
alter table public.posts
  alter column week drop not null;

alter table public.posts
  drop constraint if exists posts_week_range_check;

alter table public.posts
  add constraint posts_week_range_check
  check (week is null or (week between 1 and 20));

-- Drop the old free-text topic column
alter table public.posts
  drop constraint if exists posts_topic_length_check;

alter table public.posts
  drop column if exists topic;

create index if not exists idx_posts_course_category
  on public.posts (course_id, category);

-- ============================================================================
-- 2. Update post insert/update triggers (no longer reference topic)
-- ============================================================================

create or replace function public.enforce_post_insert_rules()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  recent_posts integer;
begin
  new.title := trim(coalesce(new.title, ''));
  new.category := lower(trim(coalesce(new.category, 'lecture_notes')));
  new.body := coalesce(new.body, '');

  select count(*)::integer
  into recent_posts
  from public.post_rate_limit_events e
  where e.user_id = new.author_id
    and e.created_at > now() - interval '1 hour';

  if recent_posts >= 20 then
    raise exception 'Post rate limit exceeded (maximum 20 posts per hour).'
      using errcode = 'check_violation';
  end if;

  insert into public.post_rate_limit_events (user_id)
  values (new.author_id);

  delete from public.post_rate_limit_events e
  where e.user_id = new.author_id
    and e.created_at < now() - interval '24 hours';

  return new;
end;
$$;

create or replace function public.enforce_post_update_rules()
returns trigger
language plpgsql
as $$
begin
  if new.course_id is distinct from old.course_id
     or new.author_id is distinct from old.author_id
     or new.created_at is distinct from old.created_at then
    raise exception 'Cannot modify immutable post fields.'
      using errcode = 'insufficient_privilege';
  end if;

  new.title := trim(coalesce(new.title, ''));
  new.category := lower(trim(coalesce(new.category, old.category)));
  new.body := coalesce(new.body, '');
  return new;
end;
$$;

-- ============================================================================
-- 3. Recreate get_course_posts() returning category and nullable week
-- ============================================================================

drop function if exists public.get_course_posts(uuid);

create function public.get_course_posts(target_course_id uuid)
returns table (
  id uuid,
  course_id uuid,
  author_id uuid,
  author_display_name text,
  title text,
  body text,
  week smallint,
  category text,
  created_at timestamptz,
  updated_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public, auth
as $$
begin
  if auth.uid() is null then
    return;
  end if;

  if not (public.is_course_member(target_course_id) or public.is_admin()) then
    return;
  end if;

  return query
  select
    p.id,
    p.course_id,
    p.author_id,
    coalesce(
      nullif(trim(pr.display_name), ''),
      split_part(coalesce(u.email::text, ''), '@', 1)
    ) as author_display_name,
    p.title,
    p.body,
    p.week,
    p.category,
    p.created_at,
    p.updated_at
  from public.posts p
  left join public.profiles pr on pr.id = p.author_id
  left join auth.users u on u.id = p.author_id
  where p.course_id = target_course_id
  order by p.created_at desc;
end;
$$;

-- ============================================================================
-- 4. Refresh least-privilege column GRANTs on public.posts and RPC execute grant
-- ============================================================================

revoke all on table public.posts from public, anon, authenticated;

grant usage on schema public to authenticated;
grant select (id, course_id, author_id, title, body, week, category, created_at, updated_at)
  on table public.posts to authenticated;
grant insert (course_id, author_id, title, body, week, category)
  on table public.posts to authenticated;
grant update (title, body, week, category)
  on table public.posts to authenticated;
grant delete on table public.posts to authenticated;

revoke all on function public.enforce_post_insert_rules() from public, anon, authenticated;
revoke all on function public.enforce_post_update_rules() from public, anon, authenticated;

revoke all on function public.get_course_posts(uuid) from public, anon;
grant execute on function public.get_course_posts(uuid) to authenticated;
