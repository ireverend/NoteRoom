-- NoteRoom - Phase 2 SQL Setup: Feedback, Notifications, and Your Activity
-- Run this entire script once in Supabase Dashboard -> SQL Editor (after Phase 1).
--
-- Security & Privacy Highlights:
-- 1. public.feedback: explicit GRANTs, anon revoked, RLS ON. Only admins can SELECT;
--    logged-in users can INSERT their own feedback (rate-limited to 5 per user per hour in DB).
-- 2. public.notifications: explicit GRANTs, anon revoked, RLS ON, NO INSERT grant to clients
--    (browser cannot forge notifications — created ONLY by database triggers).
--    Anonymous posts/comments NEVER store actor_id or actor_display_name (enforced by CHECK constraint).
--    Notifications older than 60 days are pruned automatically.
-- 3. Notification preference toggles on public.profiles (new_posts, comments, reports; all default true).
--    Admin removal notices (content_removed, course_removed) cannot be turned off.
-- 4. Your Activity RPCs (get_my_activity_posts, get_my_activity_comments, get_my_activity_votes,
--    get_my_activity_bookmarks): SECURITY DEFINER, fixed search_path, strictly scoped to auth.uid(),
--    preserving all anonymity and private-votes rules.

-- ============================================================================
-- 1. Feedback table & 5/hour DB rate limit (admin-read only)
-- ============================================================================

create table if not exists public.feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  sender_display_name text not null default '',
  rating numeric(2,1) not null check (
    rating >= 0.5
    and rating <= 5.0
    and (rating * 2) = floor(rating * 2)
  ),
  message text not null check (
    char_length(trim(message)) > 0
    and char_length(message) <= 2000
  ),
  created_at timestamptz not null default now()
);

create index if not exists idx_feedback_created_at
  on public.feedback (created_at desc);

create table if not exists public.feedback_rate_limit_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists idx_feedback_rate_limit_user_created
  on public.feedback_rate_limit_events (user_id, created_at desc);

revoke all on table public.feedback_rate_limit_events from public, anon, authenticated;
alter table public.feedback_rate_limit_events enable row level security;

create or replace function public.enforce_feedback_insert_rules()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  recent_count integer;
begin
  new.message := trim(coalesce(new.message, ''));
  new.sender_display_name := trim(coalesce(new.sender_display_name, ''));

  select count(*)::integer
  into recent_count
  from public.feedback_rate_limit_events e
  where e.user_id = new.user_id
    and e.created_at > now() - interval '1 hour';

  if recent_count >= 5 then
    raise exception 'Feedback rate limit exceeded (maximum 5 per hour).'
      using errcode = 'check_violation';
  end if;

  insert into public.feedback_rate_limit_events (user_id)
  values (new.user_id);

  delete from public.feedback_rate_limit_events e
  where e.user_id = new.user_id
    and e.created_at < now() - interval '24 hours';

  return new;
end;
$$;

revoke all on function public.enforce_feedback_insert_rules() from public, anon, authenticated;

drop trigger if exists trg_enforce_feedback_insert_rules on public.feedback;
create trigger trg_enforce_feedback_insert_rules
  before insert on public.feedback
  for each row
  execute function public.enforce_feedback_insert_rules();

revoke all on table public.feedback from public, anon, authenticated;
grant usage on schema public to authenticated;

grant select (id, user_id, sender_display_name, rating, message, created_at)
  on table public.feedback to authenticated;
grant insert (user_id, sender_display_name, rating, message)
  on table public.feedback to authenticated;

alter table public.feedback enable row level security;

drop policy if exists "Only admins can read feedback" on public.feedback;
create policy "Only admins can read feedback"
  on public.feedback
  for select
  to authenticated
  using (public.is_admin());

drop policy if exists "Authenticated users can submit their own feedback" on public.feedback;
create policy "Authenticated users can submit their own feedback"
  on public.feedback
  for insert
  to authenticated
  with check (user_id = auth.uid());

-- ============================================================================
-- 2. Notification preference columns on public.profiles
-- ============================================================================

alter table public.profiles
  add column if not exists notify_new_posts boolean not null default true,
  add column if not exists notify_comments boolean not null default true,
  add column if not exists notify_reports boolean not null default true;

grant select (notify_new_posts, notify_comments, notify_reports)
  on table public.profiles to authenticated;
grant insert (notify_new_posts, notify_comments, notify_reports)
  on table public.profiles to authenticated;
grant update (notify_new_posts, notify_comments, notify_reports)
  on table public.profiles to authenticated;

-- ============================================================================
-- 3. Notifications table (no client INSERT; zero anonymous actor leaks; 60-day TTL)
-- ============================================================================

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  type text not null check (
    type in (
      'new_post',
      'new_comment',
      'report_resolved',
      'report_dismissed',
      'content_removed',
      'course_removed'
    )
  ),
  course_id uuid,
  post_id uuid,
  comment_id uuid,
  is_anonymous_actor boolean not null default false,
  actor_display_name text,
  course_name text not null default '',
  post_title text not null default '',
  target_type text check (target_type is null or target_type in ('post', 'comment')),
  is_read boolean not null default false,
  created_at timestamptz not null default now(),
  constraint notifications_anonymous_no_name check (
    not is_anonymous_actor or actor_display_name is null
  )
);

create index if not exists idx_notifications_user_created
  on public.notifications (user_id, created_at desc);

create index if not exists idx_notifications_user_unread
  on public.notifications (user_id, is_read)
  where not is_read;

create index if not exists idx_notifications_created_at
  on public.notifications (created_at);

-- Browser CANNOT insert notifications — only database triggers can create them
revoke all on table public.notifications from public, anon, authenticated;
grant usage on schema public to authenticated;

grant select (
  id,
  user_id,
  type,
  course_id,
  post_id,
  comment_id,
  is_anonymous_actor,
  actor_display_name,
  course_name,
  post_title,
  target_type,
  is_read,
  created_at
) on table public.notifications to authenticated;

grant update (is_read) on table public.notifications to authenticated;
grant delete on table public.notifications to authenticated;

alter table public.notifications enable row level security;

drop policy if exists "Users can read their own notifications" on public.notifications;
create policy "Users can read their own notifications"
  on public.notifications
  for select
  to authenticated
  using (user_id = auth.uid());

drop policy if exists "Users can mark their own notifications read" on public.notifications;
create policy "Users can mark their own notifications read"
  on public.notifications
  for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "Users can delete their own notifications" on public.notifications;
create policy "Users can delete their own notifications"
  on public.notifications
  for delete
  to authenticated
  using (user_id = auth.uid());

-- Helper to prune notifications older than 60 days automatically
create or replace function public.prune_old_notifications()
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.notifications
  where created_at < now() - interval '60 days';
$$;

revoke all on function public.prune_old_notifications() from public, anon, authenticated;

-- (a) Trigger: notify course members on a new post (respects notify_new_posts, never notifies author)
create or replace function public.notify_on_new_post()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_course_name text;
  v_actor_name text;
begin
  perform public.prune_old_notifications();

  select c.name into v_course_name
  from public.courses c
  where c.id = new.course_id;

  if not new.is_anonymous then
    select nullif(trim(p.display_name), '')
    into v_actor_name
    from public.profiles p
    where p.id = new.author_id;
  else
    v_actor_name := null;
  end if;

  insert into public.notifications (
    user_id,
    type,
    course_id,
    post_id,
    is_anonymous_actor,
    actor_display_name,
    course_name,
    post_title,
    target_type
  )
  select
    m.user_id,
    'new_post',
    new.course_id,
    new.id,
    new.is_anonymous,
    v_actor_name,
    coalesce(v_course_name, ''),
    coalesce(new.title, ''),
    'post'
  from public.memberships m
  join public.profiles pr on pr.id = m.user_id
  where m.course_id = new.course_id
    and m.user_id <> new.author_id
    and pr.notify_new_posts = true;

  return new;
end;
$$;

revoke all on function public.notify_on_new_post() from public, anon, authenticated;

drop trigger if exists trg_notify_on_new_post on public.posts;
create trigger trg_notify_on_new_post
  after insert on public.posts
  for each row
  execute function public.notify_on_new_post();

-- (b) Trigger: notify post author & prior commenters on a new comment (respects notify_comments)
create or replace function public.notify_on_new_comment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_course_id uuid;
  v_post_author_id uuid;
  v_post_title text;
  v_course_name text;
  v_actor_name text;
begin
  perform public.prune_old_notifications();

  select p.course_id, p.author_id, p.title, c.name
  into v_course_id, v_post_author_id, v_post_title, v_course_name
  from public.posts p
  join public.courses c on c.id = p.course_id
  where p.id = new.post_id;

  if v_course_id is null then
    return new;
  end if;

  if not new.is_anonymous then
    select nullif(trim(pr.display_name), '')
    into v_actor_name
    from public.profiles pr
    where pr.id = new.author_id;
  else
    v_actor_name := null;
  end if;

  insert into public.notifications (
    user_id,
    type,
    course_id,
    post_id,
    comment_id,
    is_anonymous_actor,
    actor_display_name,
    course_name,
    post_title,
    target_type
  )
  select distinct
    recipients.uid,
    'new_comment',
    v_course_id,
    new.post_id,
    new.id,
    new.is_anonymous,
    v_actor_name,
    coalesce(v_course_name, ''),
    coalesce(v_post_title, ''),
    'comment'
  from (
    select v_post_author_id as uid
    union
    select c2.author_id as uid
    from public.comments c2
    where c2.post_id = new.post_id
  ) recipients
  join public.profiles pr on pr.id = recipients.uid
  where recipients.uid is not null
    and recipients.uid <> new.author_id
    and pr.notify_comments = true
    and (
      pr.role = 'admin'
      or exists (
        select 1
        from public.memberships m
        where m.course_id = v_course_id
          and m.user_id = recipients.uid
      )
    );

  return new;
end;
$$;

revoke all on function public.notify_on_new_comment() from public, anon, authenticated;

drop trigger if exists trg_notify_on_new_comment on public.comments;
create trigger trg_notify_on_new_comment
  after insert on public.comments
  for each row
  execute function public.notify_on_new_comment();

-- (c) Trigger: notify reporter when their report is resolved or dismissed (respects notify_reports)
create or replace function public.notify_on_report_status_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_notify boolean;
  v_course_id uuid;
  v_post_id uuid;
  v_course_name text;
  v_post_title text;
begin
  if old.status is not distinct from new.status then
    return new;
  end if;

  if new.status not in ('resolved', 'dismissed') then
    return new;
  end if;

  -- Never notify someone about their own action
  if auth.uid() is not null and new.reporter_id = auth.uid() then
    return new;
  end if;

  select pr.notify_reports
  into v_notify
  from public.profiles pr
  where pr.id = new.reporter_id;

  if coalesce(v_notify, false) = false then
    return new;
  end if;

  if new.target_type = 'post' then
    select p.course_id, p.id, c.name, p.title
    into v_course_id, v_post_id, v_course_name, v_post_title
    from public.posts p
    left join public.courses c on c.id = p.course_id
    where p.id = new.target_id;
  else
    select p.course_id, p.id, c.name, p.title
    into v_course_id, v_post_id, v_course_name, v_post_title
    from public.comments cm
    join public.posts p on p.id = cm.post_id
    left join public.courses c on c.id = p.course_id
    where cm.id = new.target_id;
  end if;

  insert into public.notifications (
    user_id,
    type,
    course_id,
    post_id,
    is_anonymous_actor,
    actor_display_name,
    course_name,
    post_title,
    target_type
  )
  values (
    new.reporter_id,
    case when new.status = 'resolved' then 'report_resolved' else 'report_dismissed' end,
    v_course_id,
    v_post_id,
    false,
    null,
    coalesce(v_course_name, ''),
    coalesce(v_post_title, ''),
    new.target_type
  );

  return new;
end;
$$;

revoke all on function public.notify_on_report_status_change() from public, anon, authenticated;

drop trigger if exists trg_notify_on_report_status_change on public.reports;
create trigger trg_notify_on_report_status_change
  after update of status on public.reports
  for each row
  execute function public.notify_on_report_status_change();

-- (d) Triggers: notify author when an admin deletes their post or comment (cannot be turned off)
create or replace function public.notify_on_admin_delete_post()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_course_name text;
begin
  -- Only fire when an admin deletes someone else's post
  if auth.uid() is null or auth.uid() = old.author_id or not public.is_admin() then
    return old;
  end if;

  select c.name into v_course_name
  from public.courses c
  where c.id = old.course_id;

  insert into public.notifications (
    user_id,
    type,
    course_id,
    post_id,
    is_anonymous_actor,
    actor_display_name,
    course_name,
    post_title,
    target_type
  )
  values (
    old.author_id,
    'content_removed',
    old.course_id,
    null,
    false,
    null,
    coalesce(v_course_name, ''),
    coalesce(old.title, ''),
    'post'
  );

  return old;
end;
$$;

create or replace function public.notify_on_admin_delete_comment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_course_id uuid;
  v_course_name text;
  v_post_title text;
begin
  -- Only fire when an admin deletes someone else's comment directly (not via parent post cascade)
  if auth.uid() is null or auth.uid() = old.author_id or not public.is_admin() then
    return old;
  end if;

  select p.course_id, c.name, p.title
  into v_course_id, v_course_name, v_post_title
  from public.posts p
  left join public.courses c on c.id = p.course_id
  where p.id = old.post_id;

  -- If parent post no longer exists, this delete is a cascade from deleting the post
  if v_course_id is null then
    return old;
  end if;

  insert into public.notifications (
    user_id,
    type,
    course_id,
    post_id,
    is_anonymous_actor,
    actor_display_name,
    course_name,
    post_title,
    target_type
  )
  values (
    old.author_id,
    'content_removed',
    v_course_id,
    old.post_id,
    false,
    null,
    coalesce(v_course_name, ''),
    coalesce(v_post_title, ''),
    'comment'
  );

  return old;
end;
$$;

revoke all on function public.notify_on_admin_delete_post() from public, anon, authenticated;
revoke all on function public.notify_on_admin_delete_comment() from public, anon, authenticated;

drop trigger if exists trg_notify_on_admin_delete_post on public.posts;
create trigger trg_notify_on_admin_delete_post
  before delete on public.posts
  for each row
  execute function public.notify_on_admin_delete_post();

drop trigger if exists trg_notify_on_admin_delete_comment on public.comments;
create trigger trg_notify_on_admin_delete_comment
  before delete on public.comments
  for each row
  execute function public.notify_on_admin_delete_comment();

-- (e) Trigger: notify member when removed from a course by an admin (cannot be turned off)
create or replace function public.notify_on_admin_remove_member()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_course_name text;
begin
  -- Only fire when an admin removes another user (not when a member leaves voluntarily)
  if auth.uid() is null or auth.uid() = old.user_id or not public.is_admin() then
    return old;
  end if;

  select c.name into v_course_name
  from public.courses c
  where c.id = old.course_id;

  insert into public.notifications (
    user_id,
    type,
    course_id,
    is_anonymous_actor,
    actor_display_name,
    course_name
  )
  values (
    old.user_id,
    'course_removed',
    old.course_id,
    false,
    null,
    coalesce(v_course_name, '')
  );

  return old;
end;
$$;

revoke all on function public.notify_on_admin_remove_member() from public, anon, authenticated;

drop trigger if exists trg_notify_on_admin_remove_member on public.memberships;
create trigger trg_notify_on_admin_remove_member
  after delete on public.memberships
  for each row
  execute function public.notify_on_admin_remove_member();

-- ============================================================================
-- 4. Notifications read RPC (prunes >60 days, checks live target existence)
-- ============================================================================

create or replace function public.get_my_notifications(limit_in integer default 50)
returns table (
  id uuid,
  type text,
  course_id uuid,
  post_id uuid,
  comment_id uuid,
  is_anonymous_actor boolean,
  actor_display_name text,
  course_name text,
  post_title text,
  target_type text,
  is_read boolean,
  created_at timestamptz,
  target_exists boolean
)
language plpgsql
security definer
set search_path = public
as $$
declare
  caller_id uuid := auth.uid();
  caller_is_admin boolean;
  safe_limit integer;
begin
  if caller_id is null then
    return;
  end if;

  -- Automatically delete notifications older than 60 days for this user
  delete from public.notifications n
  where n.user_id = caller_id
    and n.created_at < now() - interval '60 days';

  caller_is_admin := public.is_admin();
  safe_limit := least(greatest(coalesce(limit_in, 50), 1), 100);

  return query
  select
    n.id,
    n.type,
    n.course_id,
    n.post_id,
    n.comment_id,
    n.is_anonymous_actor,
    case when n.is_anonymous_actor then null else n.actor_display_name end as actor_display_name,
    n.course_name,
    n.post_title,
    n.target_type,
    n.is_read,
    n.created_at,
    case
      when n.type = 'course_removed' then false
      when n.post_id is not null and n.course_id is not null then (
        exists (
          select 1 from public.posts p
          where p.id = n.post_id and p.course_id = n.course_id
        )
        and (
          caller_is_admin
          or exists (
            select 1 from public.memberships m
            where m.course_id = n.course_id and m.user_id = caller_id
          )
        )
      )
      when n.course_id is not null and n.type <> 'content_removed' then (
        exists (select 1 from public.courses c where c.id = n.course_id)
        and (
          caller_is_admin
          or exists (
            select 1 from public.memberships m
            where m.course_id = n.course_id and m.user_id = caller_id
          )
        )
      )
      else false
    end as target_exists
  from public.notifications n
  where n.user_id = caller_id
    and n.created_at >= now() - interval '60 days'
  order by n.created_at desc
  limit safe_limit;
end;
$$;

revoke all on function public.get_my_notifications(integer) from public, anon;
grant execute on function public.get_my_notifications(integer) to authenticated;

-- ============================================================================
-- 5. Your Activity RPCs (strictly private to auth.uid(); anonymity preserved)
-- ============================================================================

create or replace function public.get_my_activity_posts()
returns table (
  id uuid,
  course_id uuid,
  course_name text,
  title text,
  category text,
  week smallint,
  is_anonymous boolean,
  net_score integer,
  created_at timestamptz,
  can_open boolean
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  caller_id uuid := auth.uid();
  caller_is_admin boolean;
begin
  if caller_id is null then
    return;
  end if;

  caller_is_admin := public.is_admin();

  return query
  select
    p.id,
    p.course_id,
    coalesce(c.name, '') as course_name,
    p.title,
    p.category,
    p.week,
    p.is_anonymous,
    coalesce(vs.net_score, 0)::integer as net_score,
    p.created_at,
    (
      caller_is_admin
      or exists (
        select 1 from public.memberships m
        where m.course_id = p.course_id and m.user_id = caller_id
      )
    ) as can_open
  from public.posts p
  join public.courses c on c.id = p.course_id
  left join (
    select v.target_id, sum(v.value)::integer as net_score
    from public.votes v
    where v.target_type = 'post'
    group by v.target_id
  ) vs on vs.target_id = p.id
  where p.author_id = caller_id
  order by p.created_at desc;
end;
$$;

create or replace function public.get_my_activity_comments()
returns table (
  id uuid,
  post_id uuid,
  post_title text,
  course_id uuid,
  course_name text,
  body text,
  is_anonymous boolean,
  net_score integer,
  created_at timestamptz,
  can_open boolean
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  caller_id uuid := auth.uid();
  caller_is_admin boolean;
begin
  if caller_id is null then
    return;
  end if;

  caller_is_admin := public.is_admin();

  return query
  select
    cm.id,
    cm.post_id,
    coalesce(p.title, '') as post_title,
    p.course_id,
    coalesce(c.name, '') as course_name,
    cm.body,
    cm.is_anonymous,
    coalesce(vs.net_score, 0)::integer as net_score,
    cm.created_at,
    (
      caller_is_admin
      or exists (
        select 1 from public.memberships m
        where m.course_id = p.course_id and m.user_id = caller_id
      )
    ) as can_open
  from public.comments cm
  join public.posts p on p.id = cm.post_id
  join public.courses c on c.id = p.course_id
  left join (
    select v.target_id, sum(v.value)::integer as net_score
    from public.votes v
    where v.target_type = 'comment'
    group by v.target_id
  ) vs on vs.target_id = cm.id
  where cm.author_id = caller_id
  order by cm.created_at desc;
end;
$$;

create or replace function public.get_my_activity_votes()
returns table (
  id uuid,
  target_type text,
  target_id uuid,
  vote_value smallint,
  course_id uuid,
  course_name text,
  post_id uuid,
  post_title text,
  preview_text text,
  voted_at timestamptz,
  can_open boolean
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  caller_id uuid := auth.uid();
  caller_is_admin boolean;
begin
  if caller_id is null then
    return;
  end if;

  caller_is_admin := public.is_admin();

  return query
  select
    v.id,
    v.target_type,
    v.target_id,
    v.value as vote_value,
    coalesce(p.course_id, cp.course_id) as course_id,
    coalesce(co.name, '') as course_name,
    coalesce(p.id, cm.post_id) as post_id,
    coalesce(p.title, cp.title, '') as post_title,
    coalesce(
      case when v.target_type = 'post' then p.body else cm.body end,
      ''
    ) as preview_text,
    v.updated_at as voted_at,
    (
      coalesce(p.id, cm.post_id) is not null
      and (
        caller_is_admin
        or exists (
          select 1 from public.memberships m
          where m.course_id = coalesce(p.course_id, cp.course_id)
            and m.user_id = caller_id
        )
      )
    ) as can_open
  from public.votes v
  left join public.posts p
    on v.target_type = 'post' and p.id = v.target_id
  left join public.comments cm
    on v.target_type = 'comment' and cm.id = v.target_id
  left join public.posts cp
    on cp.id = cm.post_id
  left join public.courses co
    on co.id = coalesce(p.course_id, cp.course_id)
  where v.user_id = caller_id
    and coalesce(p.id, cm.id) is not null
  order by v.updated_at desc;
end;
$$;

create or replace function public.get_my_activity_bookmarks()
returns table (
  post_id uuid,
  course_id uuid,
  course_name text,
  title text,
  body text,
  category text,
  week smallint,
  is_anonymous boolean,
  is_own boolean,
  author_display_name text,
  net_score integer,
  post_created_at timestamptz,
  bookmarked_at timestamptz,
  can_open boolean
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  caller_id uuid := auth.uid();
  caller_is_admin boolean;
begin
  if caller_id is null then
    return;
  end if;

  caller_is_admin := public.is_admin();

  return query
  select
    p.id as post_id,
    p.course_id,
    coalesce(c.name, '') as course_name,
    p.title,
    p.body,
    p.category,
    p.week,
    p.is_anonymous,
    (p.author_id = caller_id) as is_own,
    case
      when not p.is_anonymous or caller_is_admin
        then coalesce(nullif(trim(pr.display_name), ''), '')
      else null
    end as author_display_name,
    coalesce(vs.net_score, 0)::integer as net_score,
    p.created_at as post_created_at,
    b.created_at as bookmarked_at,
    (
      caller_is_admin
      or exists (
        select 1 from public.memberships m
        where m.course_id = p.course_id and m.user_id = caller_id
      )
    ) as can_open
  from public.bookmarks b
  join public.posts p on p.id = b.post_id
  join public.courses c on c.id = p.course_id
  left join public.profiles pr on pr.id = p.author_id
  left join (
    select v.target_id, sum(v.value)::integer as net_score
    from public.votes v
    where v.target_type = 'post'
    group by v.target_id
  ) vs on vs.target_id = p.id
  where b.user_id = caller_id
  order by b.created_at desc;
end;
$$;

revoke all on function public.get_my_activity_posts() from public, anon;
grant execute on function public.get_my_activity_posts() to authenticated;

revoke all on function public.get_my_activity_comments() from public, anon;
grant execute on function public.get_my_activity_comments() to authenticated;

revoke all on function public.get_my_activity_votes() from public, anon;
grant execute on function public.get_my_activity_votes() to authenticated;

revoke all on function public.get_my_activity_bookmarks() from public, anon;
grant execute on function public.get_my_activity_bookmarks() to authenticated;
