-- NoteRoom - Build Step 5 SQL Setup: Reports and Moderation
-- Run this entire script once in Supabase Dashboard -> SQL Editor (after Steps 1–4).
--
-- What this script sets up:
-- 1. public.reports: id, reporter_id, target_type ('post' | 'comment'), target_id,
--    reason ('spam', 'inappropriate', 'copyright', 'wrong_info', 'harassment', 'other'),
--    note (<= 500 chars), status ('open', 'resolved', 'dismissed'),
--    created_at, resolved_by, resolved_at.
--    Unique constraint on (reporter_id, target_type, target_id) -> one report per user per item.
-- 2. Database-enforced rate limit: max 20 reports per user per hour via internal
--    public.report_rate_limit_events table (zero direct user access).
-- 3. Least-privilege SQL GRANTs (revoking everything from public and anon) + Row Level Security
--    using existing public.is_admin() and public.is_course_member():
--    - Members can report a post or comment ONLY in a course they belong to, and NEVER their own content.
--    - Reporters see ONLY their own reports; admins see all reports and can update status.
--    - Nobody else can see who reported what; authors never learn who reported them.
-- 4. Admin-only RPC admin_list_reports(filter_status) for the /admin/reports queue.

-- ============================================================================
-- 1. Create tables: reports and internal report_rate_limit_events
-- ============================================================================

create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references auth.users(id) on delete cascade,
  target_type text not null
    constraint reports_target_type_check check (target_type in ('post', 'comment')),
  target_id uuid not null,
  reason text not null
    constraint reports_reason_check check (
      reason in ('spam', 'inappropriate', 'copyright', 'wrong_info', 'harassment', 'other')
    ),
  note text not null default ''
    constraint reports_note_length_check check (char_length(note) <= 500),
  status text not null default 'open'
    constraint reports_status_check check (status in ('open', 'resolved', 'dismissed')),
  created_at timestamptz not null default now(),
  resolved_by uuid references auth.users(id) on delete set null,
  resolved_at timestamptz,
  constraint reports_unique_reporter_target unique (reporter_id, target_type, target_id)
);

create index if not exists idx_reports_status_created
  on public.reports (status, created_at desc);

create index if not exists idx_reports_target
  on public.reports (target_type, target_id);

create index if not exists idx_reports_reporter
  on public.reports (reporter_id, target_type, target_id);

-- Internal rate-limit log (no direct user access)
create table if not exists public.report_rate_limit_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists idx_report_rate_limit_user_time
  on public.report_rate_limit_events (user_id, created_at desc);

-- ============================================================================
-- 2. Helper: verify target exists, caller is a member of its course, and NOT its author
-- ============================================================================

create or replace function public.can_report_target(
  p_target_type text,
  p_target_id uuid
)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  caller_id uuid := auth.uid();
  target_course_id uuid;
  target_author_id uuid;
begin
  if caller_id is null or p_target_id is null then
    return false;
  end if;

  if p_target_type = 'post' then
    select p.course_id, p.author_id
    into target_course_id, target_author_id
    from public.posts p
    where p.id = p_target_id;
  elsif p_target_type = 'comment' then
    select p.course_id, c.author_id
    into target_course_id, target_author_id
    from public.comments c
    join public.posts p on p.id = c.post_id
    where c.id = p_target_id;
  else
    return false;
  end if;

  if target_course_id is null or target_author_id is null then
    return false;
  end if;

  if target_author_id = caller_id then
    return false;
  end if;

  return public.is_course_member(target_course_id);
end;
$$;

-- ============================================================================
-- 3. Triggers on public.reports
-- ============================================================================

create or replace function public.enforce_report_insert_rules()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  recent_reports integer;
begin
  new.note := trim(coalesce(new.note, ''));
  new.status := 'open';
  new.resolved_by := null;
  new.resolved_at := null;

  if not public.can_report_target(new.target_type, new.target_id) then
    raise exception 'You cannot report this item.'
      using errcode = 'insufficient_privilege';
  end if;

  select count(*)::integer
  into recent_reports
  from public.report_rate_limit_events e
  where e.user_id = new.reporter_id
    and e.created_at > now() - interval '1 hour';

  if recent_reports >= 20 then
    raise exception 'Report rate limit exceeded (maximum 20 reports per hour).'
      using errcode = 'check_violation';
  end if;

  insert into public.report_rate_limit_events (user_id)
  values (new.reporter_id);

  delete from public.report_rate_limit_events e
  where e.user_id = new.reporter_id
    and e.created_at < now() - interval '24 hours';

  return new;
end;
$$;

drop trigger if exists trg_reports_before_insert on public.reports;

create trigger trg_reports_before_insert
  before insert on public.reports
  for each row
  execute function public.enforce_report_insert_rules();

create or replace function public.enforce_report_update_rules()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.reporter_id is distinct from old.reporter_id
     or new.target_type is distinct from old.target_type
     or new.target_id is distinct from old.target_id
     or new.reason is distinct from old.reason
     or new.note is distinct from old.note
     or new.created_at is distinct from old.created_at then
    raise exception 'Cannot modify immutable report fields.'
      using errcode = 'insufficient_privilege';
  end if;

  if new.status in ('resolved', 'dismissed') then
    new.resolved_by := auth.uid();
    new.resolved_at := now();
  else
    new.resolved_by := null;
    new.resolved_at := null;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_reports_before_update on public.reports;

create trigger trg_reports_before_update
  before update on public.reports
  for each row
  execute function public.enforce_report_update_rules();

-- ============================================================================
-- 4. Admin-only moderation queue RPC
-- ============================================================================

create or replace function public.admin_list_reports(filter_status text default 'open')
returns table (
  id uuid,
  target_type text,
  target_id uuid,
  reason text,
  note text,
  status text,
  created_at timestamptz,
  resolved_at timestamptz,
  target_exists boolean,
  target_title text,
  target_body text,
  target_post_id uuid,
  course_id uuid,
  course_name text,
  author_id uuid,
  author_display_name text,
  author_email text,
  author_is_member boolean,
  reporter_display_name text,
  distinct_reporter_count integer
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

  if filter_status not in ('open', 'resolved', 'dismissed') then
    filter_status := 'open';
  end if;

  return query
  select
    r.id,
    r.target_type,
    r.target_id,
    r.reason,
    r.note,
    r.status,
    r.created_at,
    r.resolved_at,
    ((r.target_type = 'post' and p.id is not null)
      or (r.target_type = 'comment' and c.id is not null)) as target_exists,
    coalesce(p.title, cp.title, '') as target_title,
    coalesce(
      case when r.target_type = 'post' then p.body else c.body end,
      ''
    ) as target_body,
    coalesce(p.id, c.post_id) as target_post_id,
    co.id as course_id,
    coalesce(co.name, '') as course_name,
    coalesce(p.author_id, c.author_id) as author_id,
    coalesce(
      nullif(trim(ap.display_name), ''),
      split_part(coalesce(au.email::text, ''), '@', 1),
      ''
    ) as author_display_name,
    coalesce(au.email::text, '') as author_email,
    (
      co.id is not null
      and coalesce(p.author_id, c.author_id) is not null
      and exists (
        select 1
        from public.memberships m
        where m.course_id = co.id
          and m.user_id = coalesce(p.author_id, c.author_id)
      )
    ) as author_is_member,
    coalesce(
      nullif(trim(rp.display_name), ''),
      split_part(coalesce(ru.email::text, ''), '@', 1),
      ''
    ) as reporter_display_name,
    (
      select count(distinct r2.reporter_id)::integer
      from public.reports r2
      where r2.target_type = r.target_type
        and r2.target_id = r.target_id
    ) as distinct_reporter_count
  from public.reports r
  left join public.posts p
    on r.target_type = 'post' and p.id = r.target_id
  left join public.comments c
    on r.target_type = 'comment' and c.id = r.target_id
  left join public.posts cp
    on cp.id = c.post_id
  left join public.courses co
    on co.id = coalesce(p.course_id, cp.course_id)
  left join public.profiles ap
    on ap.id = coalesce(p.author_id, c.author_id)
  left join auth.users au
    on au.id = coalesce(p.author_id, c.author_id)
  left join public.profiles rp
    on rp.id = r.reporter_id
  left join auth.users ru
    on ru.id = r.reporter_id
  where r.status = filter_status
  order by r.created_at desc;
end;
$$;

-- ============================================================================
-- 5. Explicit least-privilege GRANTs and REVOKEs
-- ============================================================================

revoke all on table public.reports from public, anon, authenticated;
revoke all on table public.report_rate_limit_events from public, anon, authenticated;

grant usage on schema public to authenticated;

-- reports: column-restricted grants (no DELETE; clients cannot set status on INSERT)
grant select (id, reporter_id, target_type, target_id, reason, note, status, created_at, resolved_by, resolved_at)
  on table public.reports to authenticated;
grant insert (reporter_id, target_type, target_id, reason, note)
  on table public.reports to authenticated;
grant update (status)
  on table public.reports to authenticated;

-- Function execute grants
revoke all on function public.can_report_target(text, uuid) from public, anon;
grant execute on function public.can_report_target(text, uuid) to authenticated;

revoke all on function public.enforce_report_insert_rules() from public, anon, authenticated;
revoke all on function public.enforce_report_update_rules() from public, anon, authenticated;

revoke all on function public.admin_list_reports(text) from public, anon;
grant execute on function public.admin_list_reports(text) to authenticated;

-- ============================================================================
-- 6. Enable Row Level Security (RLS) on reports & report_rate_limit_events
-- ============================================================================

alter table public.reports enable row level security;
alter table public.report_rate_limit_events enable row level security;

drop policy if exists "Reporters can read own reports and admins can read all" on public.reports;
create policy "Reporters can read own reports and admins can read all"
  on public.reports
  for select
  to authenticated
  using (reporter_id = auth.uid() or public.is_admin());

drop policy if exists "Course members can report others' content" on public.reports;
create policy "Course members can report others' content"
  on public.reports
  for insert
  to authenticated
  with check (
    reporter_id = auth.uid()
    and public.can_report_target(target_type, target_id)
  );

drop policy if exists "Admins can update report status" on public.reports;
create policy "Admins can update report status"
  on public.reports
  for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());
