import { redirect } from 'next/navigation';
import { HomeProfileCard } from '@/components/HomeProfileCard';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { createClient } from '@/lib/supabase/server';
import type { UserRole } from '@/lib/types';

export default async function HomePage() {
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
    .select('display_name, role')
    .eq('id', user.id)
    .maybeSingle();

  const email = user.email ?? '';
  const displayName =
    profile?.display_name ?? email.split('@')[0] ?? '';
  const role: UserRole = profile?.role === 'admin' ? 'admin' : 'member';

  return (
    <HomeProfileCard
      email={email}
      initialDisplayName={displayName}
      role={role}
    />
  );
}
