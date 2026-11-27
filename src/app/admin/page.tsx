import { notFound, redirect } from 'next/navigation';
import { AdminCoursesView } from '@/components/AdminCoursesView';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { createClient } from '@/lib/supabase/server';
import {
  isOwnerRole,
  isStaffRole,
  isValidUserRole,
  type AdminCourse,
  type CourseMember,
  type StaffMemberItem,
} from '@/lib/types';

export default async function AdminPage() {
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

  const { data: coursesData } = await supabase.rpc('staff_list_courses');

  let openReportCount = 0;
  let pendingRequestCount = 0;
  let staffList: StaffMemberItem[] = [];
  const membersByCourse = new Map<string, CourseMember[]>();

  if (isOwner) {
    const [
      { data: membersData },
      { data: staffData },
      { count: openReports },
      { count: pendingRequests },
    ] = await Promise.all([
      supabase.rpc('admin_list_course_members'),
      supabase.rpc('owner_list_staff'),
      supabase
        .from('reports')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'open'),
      supabase
        .from('change_requests')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'pending'),
    ]);

    openReportCount = openReports ?? 0;
    pendingRequestCount = pendingRequests ?? 0;

    if (Array.isArray(membersData)) {
      for (const raw of membersData) {
        const member: CourseMember = {
          course_id: String(raw.course_id),
          user_id: String(raw.user_id),
          display_name: String(raw.display_name ?? ''),
          email: String(raw.email ?? ''),
          department: String(raw.department ?? ''),
          study_year: String(raw.study_year ?? ''),
          role: isValidUserRole(raw.role) ? raw.role : 'member',
          joined_at: String(raw.joined_at),
        };
        const existing = membersByCourse.get(member.course_id) ?? [];
        existing.push(member);
        membersByCourse.set(member.course_id, existing);
      }
    }

    if (Array.isArray(staffData)) {
      staffList = staffData.map((raw) => ({
        user_id: String(raw.user_id),
        display_name: String(raw.display_name ?? ''),
        email: String(raw.email ?? ''),
        role: isValidUserRole(raw.role) ? raw.role : 'admin',
        created_at: String(raw.created_at),
      }));
    }
  } else {
    const { data: openReports } = await supabase.rpc('admin_list_reports', {
      filter_status: 'open',
    });
    openReportCount = Array.isArray(openReports) ? openReports.length : 0;
  }

  const initialCourses: AdminCourse[] = Array.isArray(coursesData)
    ? coursesData.map((course) => ({
        id: String(course.id),
        name: String(course.name ?? ''),
        professor_name: String(course.professor_name ?? ''),
        code: typeof course.code === 'string' ? course.code : null,
        is_creator: Boolean(course.is_creator),
        member_count: Number(course.member_count ?? 0),
        created_at: String(course.created_at),
        pending_delete_request: Boolean(course.pending_delete_request),
        pending_reset_request: Boolean(course.pending_reset_request),
        members: isOwner ? (membersByCourse.get(String(course.id)) ?? []) : [],
      }))
    : [];

  return (
    <AdminCoursesView
      isOwner={isOwner}
      initialCourses={initialCourses}
      initialStaff={staffList}
      openReportCount={openReportCount}
      pendingRequestCount={pendingRequestCount}
    />
  );
}
