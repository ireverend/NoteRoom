import { notFound, redirect } from 'next/navigation';
import { AdminRequestsView } from '@/components/AdminRequestsView';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { createClient } from '@/lib/supabase/server';
import {
  isOwnerRole,
  isValidChangeRequestStatus,
  isValidChangeRequestType,
  isValidUserRole,
  type ChangeRequestItem,
  type ChangeRequestStatus,
} from '@/lib/types';

export default async function AdminRequestsPage({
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

  // Strictly OWNER ONLY: admins and members always receive 404 Not Found.
  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .maybeSingle();

  if (
    profileError ||
    !isValidUserRole(profile?.role) ||
    !isOwnerRole(profile.role)
  ) {
    notFound();
  }

  const params = await searchParams;
  const activeStatus: ChangeRequestStatus = isValidChangeRequestStatus(
    params.status
  )
    ? params.status
    : 'pending';

  const [
    { data: requestsData },
    { count: pendingCount },
    { count: approvedCount },
    { count: rejectedCount },
    { count: openReportCount },
  ] = await Promise.all([
    supabase.rpc('owner_list_change_requests', {
      filter_status: activeStatus,
    }),
    supabase
      .from('change_requests')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'pending'),
    supabase
      .from('change_requests')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'approved'),
    supabase
      .from('change_requests')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'rejected'),
    supabase
      .from('reports')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'open'),
  ]);

  const requests: ChangeRequestItem[] = Array.isArray(requestsData)
    ? requestsData.map((row) => ({
        id: String(row.id),
        course_id: row.course_id ? String(row.course_id) : null,
        course_name: String(row.course_name ?? ''),
        professor_name: String(row.professor_name ?? ''),
        course_exists: Boolean(row.course_exists),
        request_type: isValidChangeRequestType(String(row.request_type ?? ''))
          ? (row.request_type as ChangeRequestItem['request_type'])
          : 'reset_code',
        status: isValidChangeRequestStatus(String(row.status ?? ''))
          ? (row.status as ChangeRequestStatus)
          : 'pending',
        requested_by_name: String(row.requested_by_name ?? ''),
        decided_by_name: String(row.decided_by_name ?? ''),
        created_at: String(row.created_at),
        decided_at: row.decided_at ? String(row.decided_at) : null,
      }))
    : [];

  return (
    <AdminRequestsView
      activeStatus={activeStatus}
      requests={requests}
      counts={{
        pending: pendingCount ?? 0,
        approved: approvedCount ?? 0,
        rejected: rejectedCount ?? 0,
      }}
      openReportCount={openReportCount ?? 0}
    />
  );
}
