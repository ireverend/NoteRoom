import { notFound, redirect } from 'next/navigation';
import { AdminReportsView } from '@/components/AdminReportsView';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { createClient } from '@/lib/supabase/server';
import {
  isOwnerRole,
  isStaffRole,
  isValidReportReason,
  isValidReportStatus,
  isValidReportTargetType,
  isValidUserRole,
  type AdminReportItem,
  type ReportStatus,
} from '@/lib/types';

export default async function AdminReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  if (!isSupabaseConfigured()) {
    redirect('/login');
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  // Server-side staff check: regular members always receive 404 Not Found.
  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .maybeSingle();

  if (
    profileError ||
    !isValidUserRole(profile?.role) ||
    !isStaffRole(profile.role)
  ) {
    notFound();
  }

  const isOwner = isOwnerRole(profile.role);

  const params = await searchParams;
  const activeStatus: ReportStatus = isValidReportStatus(params.status)
    ? params.status
    : 'open';

  let reportsData: unknown[] | null = null;
  let openCount = 0;
  let resolvedCount = 0;
  let dismissedCount = 0;
  let pendingRequestCount = 0;

  if (isOwner) {
    const [
      { data: list },
      { count: open },
      { count: resolved },
      { count: dismissed },
      { count: pendingReqs },
    ] = await Promise.all([
      supabase.rpc('admin_list_reports', { filter_status: activeStatus }),
      supabase
        .from('reports')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'open'),
      supabase
        .from('reports')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'resolved'),
      supabase
        .from('reports')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'dismissed'),
      supabase
        .from('change_requests')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'pending'),
    ]);

    reportsData = Array.isArray(list) ? list : [];
    openCount = open ?? 0;
    resolvedCount = resolved ?? 0;
    dismissedCount = dismissed ?? 0;
    pendingRequestCount = pendingReqs ?? 0;
  } else {
    // For admins, count strictly via room-scoped RPC so counts match visible rooms exactly
    const [{ data: openList }, { data: resolvedList }, { data: dismissedList }] =
      await Promise.all([
        supabase.rpc('admin_list_reports', { filter_status: 'open' }),
        supabase.rpc('admin_list_reports', { filter_status: 'resolved' }),
        supabase.rpc('admin_list_reports', { filter_status: 'dismissed' }),
      ]);

    const openArr = Array.isArray(openList) ? openList : [];
    const resolvedArr = Array.isArray(resolvedList) ? resolvedList : [];
    const dismissedArr = Array.isArray(dismissedList) ? dismissedList : [];

    openCount = openArr.length;
    resolvedCount = resolvedArr.length;
    dismissedCount = dismissedArr.length;
    reportsData =
      activeStatus === 'open'
        ? openArr
        : activeStatus === 'resolved'
          ? resolvedArr
          : dismissedArr;
  }

  const reports: AdminReportItem[] = (reportsData ?? []).map((raw) => {
    const row = raw as Record<string, unknown>;
    return {
      id: String(row.id),
      target_type: isValidReportTargetType(String(row.target_type ?? ''))
        ? (row.target_type as 'post' | 'comment')
        : 'post',
      target_id: String(row.target_id),
      reason: isValidReportReason(String(row.reason ?? ''))
        ? (row.reason as AdminReportItem['reason'])
        : 'other',
      note: String(row.note ?? ''),
      status: isValidReportStatus(String(row.status ?? ''))
        ? (row.status as ReportStatus)
        : 'open',
      created_at: String(row.created_at),
      resolved_at: row.resolved_at ? String(row.resolved_at) : null,
      target_exists: Boolean(row.target_exists),
      target_is_anonymous: Boolean(row.target_is_anonymous),
      target_title: String(row.target_title ?? ''),
      target_body: String(row.target_body ?? ''),
      target_post_id: row.target_post_id ? String(row.target_post_id) : null,
      course_id: row.course_id ? String(row.course_id) : null,
      course_name: String(row.course_name ?? ''),
      author_id: row.author_id ? String(row.author_id) : null,
      author_display_name: String(row.author_display_name ?? ''),
      author_email: isOwner ? String(row.author_email ?? '') : '',
      author_is_member: isOwner && Boolean(row.author_is_member),
      reporter_display_name: String(row.reporter_display_name ?? ''),
      distinct_reporter_count: Number(row.distinct_reporter_count ?? 1),
    };
  });

  return (
    <AdminReportsView
      isOwner={isOwner}
      activeStatus={activeStatus}
      reports={reports}
      counts={{
        open: openCount,
        resolved: resolvedCount,
        dismissed: dismissedCount,
      }}
      pendingRequestCount={pendingRequestCount}
    />
  );
}
