import { notFound, redirect } from 'next/navigation';
import { AdminCoursesView } from '@/components/AdminCoursesView';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { createClient } from '@/lib/supabase/server';
import type { AdminCourse, CourseMember, UserRole } from '@/lib/types';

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

  // Server-side admin check: non-admins get 404 Not Found.
  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .maybeSingle();

  if (profileError || profile?.role !== 'admin') {
    notFound();
  }

  const [{ data: coursesData }, { data: membersData }, { count: openReportCount }] =
    await Promise.all([
      supabase
        .from('courses')
        .select('id, name, code, created_at')
        .order('created_at', { ascending: false }),
      supabase.rpc('admin_list_course_members'),
      supabase
        .from('reports')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'open'),
    ]);

  const membersByCourse = new Map<string, CourseMember[]>();
  if (Array.isArray(membersData)) {
    for (const raw of membersData) {
      const member: CourseMember = {
        course_id: raw.course_id,
        user_id: raw.user_id,
        display_name: raw.display_name ?? '',
        email: raw.email ?? '',
        department: raw.department ?? '',
        study_year: raw.study_year ?? '',
        role: raw.role === 'admin' ? ('admin' as UserRole) : ('member' as UserRole),
        joined_at: raw.joined_at,
      };
      const existing = membersByCourse.get(member.course_id) ?? [];
      existing.push(member);
      membersByCourse.set(member.course_id, existing);
    }
  }

  const initialCourses: AdminCourse[] = (coursesData ?? []).map((course) => ({
    id: course.id,
    name: course.name,
    code: course.code,
    created_at: course.created_at,
    members: membersByCourse.get(course.id) ?? [],
  }));

  return (
    <AdminCoursesView
      initialCourses={initialCourses}
      openReportCount={openReportCount ?? 0}
    />
  );
}
