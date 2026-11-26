import { notFound, redirect } from 'next/navigation';
import { AdminReportsView } from '@/components/AdminReportsView';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { createClient } from '@/lib/supabase/server';
import {
  isValidReportReason,
  isValidReportStatus,
  isValidReportTargetType,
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

  // Server-side admin check: non-admins always receive 404 Not Found.
  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .maybeSingle();

  if (profileError || profile?.role !== 'admin') {
    notFound();
  }

  const params = await searchParams;
  const activeStatus: ReportStatus = isValidReportStatus(params.status)
    ? params.status
    : 'open';

  const [
    { data: reportsData },
    { count: openCount },
    { count: resolvedCount },
    { count: dismissedCount },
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
  ]);

  const reports: AdminReportItem[] = Array.isArray(reportsData)
    ? reportsData.map((row) => ({
        id: row.id,
        target_type: isValidReportTargetType(row.target_type)
          ? row.target_type
          : 'post',
        target_id: row.target_id,
        reason: isValidReportReason(row.reason) ? row.reason : 'other',
        note: row.note ?? '',
        status: isValidReportStatus(row.status) ? row.status : 'open',
        created_at: row.created_at,
        resolved_at: row.resolved_at ?? null,
        target_exists: Boolean(row.target_exists),
        target_is_anonymous: Boolean(row.target_is_anonymous),
        target_title: row.target_title ?? '',
        target_body: row.target_body ?? '',
        target_post_id: row.target_post_id ?? null,
        course_id: row.course_id ?? null,
        course_name: row.course_name ?? '',
        author_id: row.author_id ?? null,
        author_display_name: row.author_display_name ?? '',
        author_email: row.author_email ?? '',
        author_is_member: Boolean(row.author_is_member),
        reporter_display_name: row.reporter_display_name ?? '',
        distinct_reporter_count: Number(row.distinct_reporter_count ?? 1),
      }))
    : [];

  return (
    <AdminReportsView
      activeStatus={activeStatus}
      reports={reports}
      counts={{
        open: openCount ?? 0,
        resolved: resolvedCount ?? 0,
        dismissed: dismissedCount ?? 0,
      }}
    />
  );
}
