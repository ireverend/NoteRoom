import { redirect } from 'next/navigation';
import { ProfileView, type ProfileSection } from '@/components/ProfileView';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { createClient } from '@/lib/supabase/server';
import {
  isValidUserRole,
  type NotificationPreferences,
  type UserRole,
} from '@/lib/types';

function parseSection(value: string | undefined): ProfileSection {
  if (
    value === 'profile' ||
    value === 'preferences' ||
    value === 'password' ||
    value === 'privacy'
  ) {
    return value;
  }
  return 'profile';
}

export default async function ProfilePage({
  searchParams,
}: {
  searchParams: Promise<{ section?: string }>;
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

  const params = await searchParams;
  const initialSection = parseSection(params.section);

  const { data: profile } = await supabase
    .from('profiles')
    .select(
      'display_name, department, study_year, role, notify_new_posts, notify_comments, notify_reports'
    )
    .eq('id', user.id)
    .maybeSingle();

  const email = user.email ?? '';
  const initialDisplayName =
    profile?.display_name ?? email.split('@')[0] ?? '';
  const initialDepartment = profile?.department ?? '';
  const initialStudyYear = profile?.study_year ?? '';
  const role: UserRole = isValidUserRole(profile?.role)
    ? profile.role
    : 'member';
  const initialNotificationPrefs: NotificationPreferences = {
    notify_new_posts: profile?.notify_new_posts ?? true,
    notify_comments: profile?.notify_comments ?? true,
    notify_reports: profile?.notify_reports ?? true,
  };

  return (
    <ProfileView
      email={email}
      role={role}
      initialDisplayName={initialDisplayName}
      initialDepartment={initialDepartment}
      initialStudyYear={initialStudyYear}
      initialSection={initialSection}
      initialNotificationPrefs={initialNotificationPrefs}
    />
  );
}
