import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { createClient } from '@/lib/supabase/server';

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

  const t = await getTranslations('rooms');

  return (
    <section className="mx-auto w-full max-w-2xl">
      <div className="border-b border-border pb-6">
        <h1 className="text-3xl font-normal tracking-tight text-text sm:text-4xl">
          {t('title')}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-muted sm:text-base">
          {t('subtitle')}
        </p>
      </div>

      <div className="mt-10 rounded-lg border border-border bg-card px-6 py-10 sm:px-10 sm:py-12">
        <h2 className="text-lg font-semibold text-text">
          {t('emptyTitle')}
        </h2>
        <p className="mt-2 max-w-md text-sm leading-relaxed text-muted">
          {t('emptyDescription')}
        </p>

        <div className="mt-6 flex flex-col items-start gap-2.5 sm:flex-row sm:items-center sm:gap-4">
          <button
            type="button"
            disabled
            aria-disabled="true"
            className="min-h-11 cursor-not-allowed rounded-md border border-border bg-soft-accent px-5 py-2.5 text-sm font-semibold text-muted opacity-75"
          >
            {t('joinWithCode')}
          </button>
          <span className="text-xs text-muted">
            {t('joinComingSoon')}
          </span>
        </div>
      </div>
    </section>
  );
}
