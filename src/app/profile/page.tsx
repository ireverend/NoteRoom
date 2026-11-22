import { redirect } from 'next/navigation';
import { ProfileView } from '@/components/ProfileView';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { createClient } from '@/lib/supabase/server';
import type { UserRole } from '@/lib/types';

export default async function ProfilePage() {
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

  const { data: profile } = await supabase
    .from('profiles')
    .select('display_name, department, study_year, role')
    .eq('id', user.id)
    .maybeSingle();

  const email = user.email ?? '';
  const initialDisplayName =
    profile?.display_name ?? email.split('@')[0] ?? '';
  const initialDepartment = profile?.department ?? '';
  const initialStudyYear = profile?.study_year ?? '';
  const role: UserRole = profile?.role === 'admin' ? 'admin' : 'member';

  return (
    <ProfileView
      email={email}
      role={role}
      initialDisplayName={initialDisplayName}
      initialDepartment={initialDepartment}
      initialStudyYear={initialStudyYear}
    />
  );
}
