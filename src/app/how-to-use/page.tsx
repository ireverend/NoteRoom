import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { HowToUseView } from '@/components/HowToUseView';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { createClient } from '@/lib/supabase/server';
import { isStaffRole, isValidUserRole } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('howToUse');
  return {
    title: `${t('title')} · NoteRoom`,
  };
}

export default async function HowToUsePage() {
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

  const { data: profile, error } = await supabase
    .from('profiles')
    .select('role, walkthrough_done')
    .eq('id', user.id)
    .maybeSingle();

  let role = 'member';
  let walkthroughDone = true;

  if (!error && profile) {
    role = isValidUserRole(profile.role) ? profile.role : 'member';
    walkthroughDone = profile.walkthrough_done !== false;
  } else {
    // Safe fallback if walkthrough_done column has not been migrated yet
    const { data: fallbackProfile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .maybeSingle();
    role = isValidUserRole(fallbackProfile?.role)
      ? fallbackProfile.role
      : 'member';
  }

  const isStaff = isStaffRole(isValidUserRole(role) ? role : 'member');

  return (
    <HowToUseView isStaff={isStaff} isFirstTime={!walkthroughDone} />
  );
}
