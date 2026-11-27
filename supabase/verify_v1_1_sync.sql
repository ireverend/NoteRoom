-- NoteRoom v1.1 - Live Database Sync Verification Query (READ-ONLY)
-- Paste and run this single query in Supabase Dashboard -> SQL Editor.
-- Expected result when 100% in sync:
--   "in_sync": true, and every "missing_*" / "security_warnings" array is [].

with
expected_tables(table_name) as (
  values
    ('profiles'),
    ('allowed_signup_emails'),
    ('courses'),
    ('memberships'),
    ('join_code_attempts'),
    ('posts'),
    ('post_files'),
    ('post_rate_limit_events'),
    ('comments'),
    ('comment_rate_limit_events'),
    ('reports'),
    ('report_rate_limit_events'),
    ('votes'),
    ('vote_rate_limit_events'),
    ('bookmarks'),
    ('feedback'),
    ('feedback_rate_limit_events'),
    ('notifications'),
    ('password_reset_rate_limit_events'),
    ('change_requests')
),
expected_columns(table_name, column_name, expected_type) as (
  values
    ('profiles', 'role', 'text'),
    ('profiles', 'display_name', 'text'),
    ('profiles', 'department', 'text'),
    ('profiles', 'study_year', 'text'),
    ('profiles', 'preferred_language', 'text'),
    ('profiles', 'theme', 'text'),
    ('profiles', 'font', 'text'),
    ('profiles', 'accepted_terms_at', 'timestamp with time zone'),
    ('profiles', 'onboarding_done', 'boolean'),
    ('profiles', 'walkthrough_done', 'boolean'),
    ('profiles', 'notify_new_posts', 'boolean'),
    ('profiles', 'notify_comments', 'boolean'),
    ('profiles', 'notify_reports', 'boolean'),
    ('courses', 'name', 'text'),
    ('courses', 'professor_name', 'text'),
    ('courses', 'code', 'text'),
    ('courses', 'created_by', 'uuid'),
    ('memberships', 'sort_order', 'integer'),
    ('posts', 'category', 'text'),
    ('posts', 'week', 'smallint'),
    ('posts', 'is_anonymous', 'boolean'),
    ('comments', 'is_anonymous', 'boolean'),
    ('change_requests', 'course_id', 'uuid'),
    ('change_requests', 'course_name', 'text'),
    ('change_requests', 'request_type', 'text'),
    ('change_requests', 'requested_by', 'uuid'),
    ('change_requests', 'status', 'text'),
    ('change_requests', 'decided_by', 'uuid'),
    ('change_requests', 'decided_at', 'timestamp with time zone'),
    ('notifications', 'type', 'text'),
    ('notifications', 'target_type', 'text'),
    ('notifications', 'is_read', 'boolean')
),
expected_functions(fn_name) as (
  values
    ('is_owner'),
    ('is_staff'),
    ('is_admin'),
    ('is_course_member'),
    ('is_course_creator'),
    ('is_post_author'),
    ('is_comment_author'),
    ('is_post_in_member_course'),
    ('is_comment_in_member_course'),
    ('is_post_in_created_course'),
    ('is_comment_in_created_course'),
    ('is_report_in_created_course'),
    ('can_request_course_change'),
    ('join_course'),
    ('get_my_rooms'),
    ('reorder_my_rooms'),
    ('staff_create_course'),
    ('staff_list_courses'),
    ('admin_reset_course_code'),
    ('admin_list_course_members'),
    ('owner_get_course_storage_paths'),
    ('owner_delete_course'),
    ('owner_list_change_requests'),
    ('owner_approve_change_request'),
    ('owner_reject_change_request'),
    ('owner_set_user_role'),
    ('owner_list_staff'),
    ('admin_list_reports'),
    ('get_room_member_count'),
    ('get_course_posts'),
    ('get_course_comments'),
    ('get_post_comments'),
    ('cast_vote'),
    ('get_my_notifications'),
    ('get_my_activity_posts'),
    ('get_my_activity_comments'),
    ('get_my_activity_votes'),
    ('get_my_activity_bookmarks'),
    ('get_own_storage_paths'),
    ('delete_own_account'),
    ('check_password_reset_rate_limit')
),
expected_policies(table_name, policy_name) as (
  values
    ('profiles', 'Users can read their own profile'),
    ('profiles', 'Users can update their own profile'),
    ('profiles', 'Users can insert their own member profile'),
    ('courses', 'Members and admins can read allowed courses'),
    ('courses', 'Admins can create courses'),
    ('courses', 'Admins can update courses'),
    ('memberships', 'Users can read own memberships and admins can read all'),
    ('memberships', 'Users can reorder their own memberships'),
    ('memberships', 'Users can leave rooms and admins can remove members'),
    ('change_requests', 'Owner reads all requests and admins read their own'),
    ('change_requests', 'Admins can create change requests for their courses'),
    ('posts', 'Course members and admins can read posts'),
    ('posts', 'Course members can create their own posts'),
    ('posts', 'Authors can edit their own posts'),
    ('posts', 'Authors and admins can delete posts'),
    ('post_files', 'Course members and admins can read post files'),
    ('post_files', 'Post authors can attach files to their own posts'),
    ('post_files', 'Authors and admins can remove post files'),
    ('comments', 'Course members and admins can read comments'),
    ('comments', 'Course members can create their own comments'),
    ('comments', 'Authors can edit their own comments'),
    ('comments', 'Authors and admins can delete comments'),
    ('reports', 'Reporters can read own reports and admins can read all'),
    ('reports', 'Course members can report others'' content'),
    ('reports', 'Admins can update report status'),
    ('bookmarks', 'Users can read their own bookmarks'),
    ('bookmarks', 'Course members can bookmark posts in their courses'),
    ('bookmarks', 'Users can remove their own bookmarks'),
    ('feedback', 'Only admins can read feedback'),
    ('feedback', 'Authenticated users can submit their own feedback'),
    ('notifications', 'Users can read their own notifications'),
    ('notifications', 'Users can mark their own notifications read'),
    ('notifications', 'Users can delete their own notifications')
),
expected_storage_policies(policy_name) as (
  values
    ('Course members and admins can read course files'),
    ('Course members can upload to course folder'),
    ('Users can delete own uploads and admins can delete course files')
),
expected_auth_exec_functions(fn_name) as (
  values
    ('join_course'),
    ('get_my_rooms'),
    ('reorder_my_rooms'),
    ('staff_create_course'),
    ('staff_list_courses'),
    ('admin_reset_course_code'),
    ('admin_list_course_members'),
    ('owner_get_course_storage_paths'),
    ('owner_delete_course'),
    ('owner_list_change_requests'),
    ('owner_approve_change_request'),
    ('owner_reject_change_request'),
    ('owner_set_user_role'),
    ('owner_list_staff'),
    ('admin_list_reports'),
    ('get_room_member_count'),
    ('get_course_posts'),
    ('get_course_comments'),
    ('get_post_comments'),
    ('cast_vote'),
    ('get_my_notifications'),
    ('get_my_activity_posts'),
    ('get_my_activity_comments'),
    ('get_my_activity_votes'),
    ('get_my_activity_bookmarks'),
    ('get_own_storage_paths'),
    ('delete_own_account'),
    ('check_password_reset_rate_limit')
),
checks as (
  select
    coalesce((
      select jsonb_agg(e.table_name order by e.table_name)
      from expected_tables e
      where not exists (
        select 1 from pg_tables t
        where t.schemaname = 'public' and t.tablename = e.table_name
      )
    ), '[]'::jsonb) as missing_tables,

    coalesce((
      select jsonb_agg(e.table_name order by e.table_name)
      from expected_tables e
      join pg_tables t on t.schemaname = 'public' and t.tablename = e.table_name
      where not t.rowsecurity
    ), '[]'::jsonb) as tables_without_rls,

    coalesce((
      select jsonb_agg(e.table_name || '.' || e.column_name || ' (expected ' || e.expected_type || ')' order by e.table_name, e.column_name)
      from expected_columns e
      left join information_schema.columns c
        on c.table_schema = 'public'
       and c.table_name = e.table_name
       and c.column_name = e.column_name
      where c.column_name is null or c.data_type <> e.expected_type
    ), '[]'::jsonb) as missing_or_wrong_columns,

    coalesce((
      select jsonb_agg(e.fn_name order by e.fn_name)
      from expected_functions e
      where not exists (
        select 1
        from pg_proc p
        join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.proname = e.fn_name
      )
    ), '[]'::jsonb) as missing_functions,

    coalesce((
      select jsonb_agg(e.fn_name order by e.fn_name)
      from expected_auth_exec_functions e
      where not exists (
        select 1
        from pg_proc p
        join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public'
          and p.proname = e.fn_name
          and has_function_privilege('authenticated', p.oid, 'EXECUTE')
      )
    ), '[]'::jsonb) as missing_authenticated_exec_grants,

    coalesce((
      select jsonb_agg(e.table_name || ': ' || e.policy_name order by e.table_name, e.policy_name)
      from expected_policies e
      where not exists (
        select 1 from pg_policies p
        where p.schemaname = 'public'
          and p.tablename = e.table_name
          and p.policyname = e.policy_name
      )
    ), '[]'::jsonb) as missing_policies,

    coalesce((
      select jsonb_agg(e.policy_name order by e.policy_name)
      from expected_storage_policies e
      where not exists (
        select 1 from pg_policies p
        where p.schemaname = 'storage'
          and p.tablename = 'objects'
          and p.policyname = e.policy_name
      )
    ), '[]'::jsonb) as missing_storage_policies,

    (
      select array_remove(array[
        case when not exists (
          select 1 from storage.buckets where id = 'course-files' and public = false
        ) then 'storage bucket course-files missing or not private' end,

        case when exists (
          select 1 from information_schema.table_privileges
          where table_schema = 'public' and grantee = 'anon'
        ) then 'anon still has table privileges in public schema' end,

        case when has_column_privilege('authenticated', 'public.posts', 'author_id', 'SELECT')
          then 'authenticated can SELECT posts.author_id (breaks anonymity)' end,

        case when has_column_privilege('authenticated', 'public.comments', 'author_id', 'SELECT')
          then 'authenticated can SELECT comments.author_id (breaks anonymity)' end,

        case when has_column_privilege('authenticated', 'public.courses', 'code', 'SELECT')
          then 'authenticated can directly SELECT courses.code (leaks join codes)' end,

        case when has_table_privilege('authenticated', 'public.votes', 'SELECT')
          then 'authenticated can directly SELECT public.votes (breaks vote privacy)' end,

        case when has_table_privilege('authenticated', 'public.allowed_signup_emails', 'SELECT')
          then 'authenticated can SELECT allowed_signup_emails' end,

        case when not exists (
          select 1 from pg_proc p
          join pg_namespace n on n.oid = p.pronamespace
          where n.nspname = 'public'
            and p.proname = 'check_password_reset_rate_limit'
            and has_function_privilege('anon', p.oid, 'EXECUTE')
        ) then 'anon cannot EXECUTE check_password_reset_rate_limit' end,

        case when not exists (
          select 1 from public.profiles where role = 'owner'
        ) then 'no owner account exists in public.profiles' end
      ], null)
    ) as security_warnings_arr,

    (select count(*)::integer from public.profiles where role = 'owner') as owner_count,
    (select count(*)::integer from public.profiles where role = 'admin') as admin_count,
    (select count(*)::integer from public.profiles where role = 'member') as member_count
)
select jsonb_pretty(
  jsonb_build_object(
    'in_sync', (
      jsonb_array_length(missing_tables) = 0
      and jsonb_array_length(tables_without_rls) = 0
      and jsonb_array_length(missing_or_wrong_columns) = 0
      and jsonb_array_length(missing_functions) = 0
      and jsonb_array_length(missing_authenticated_exec_grants) = 0
      and jsonb_array_length(missing_policies) = 0
      and jsonb_array_length(missing_storage_policies) = 0
      and coalesce(array_length(security_warnings_arr, 1), 0) = 0
    ),
    'role_counts', jsonb_build_object(
      'owner', owner_count,
      'admin', admin_count,
      'member', member_count
    ),
    'missing_tables', missing_tables,
    'tables_without_rls', tables_without_rls,
    'missing_or_wrong_columns', missing_or_wrong_columns,
    'missing_functions', missing_functions,
    'missing_authenticated_exec_grants', missing_authenticated_exec_grants,
    'missing_policies', missing_policies,
    'missing_storage_policies', missing_storage_policies,
    'security_warnings', to_jsonb(coalesce(security_warnings_arr, '{}'::text[]))
  )
) as v1_1_sync_report
from checks;
