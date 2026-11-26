import { redirect } from 'next/navigation';
import { OnboardingView } from '@/components/OnboardingView';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { createClient } from '@/lib/supabase/server';

export default async function OnboardingPage() {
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
    .select('onboarding_done')
    .eq('id', user.id)
    .maybeSingle();

  if (profile?.onboarding_done === true) {
    redirect('/');
  }

  return <OnboardingView />;
}
