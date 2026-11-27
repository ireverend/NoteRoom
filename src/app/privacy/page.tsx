import type { Metadata } from 'next';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { BackButton } from '@/components/BackButton';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { createClient } from '@/lib/supabase/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('legal.privacy');
  return {
    title: `${t('title')} · NoteRoom`,
  };
}

export default async function PrivacyPage() {
  const t = await getTranslations('legal.privacy');
  const tLegal = await getTranslations('legal');

  let isAuthenticated = false;
  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    isAuthenticated = Boolean(user);
  }

  const storedDataItems = [
    t('sections.data.items.email'),
    t('sections.data.items.profile'),
    t('sections.data.items.content'),
  ];

  return (
    <article className="mx-auto w-full max-w-2xl space-y-8">
      <div className="space-y-4 border-b border-border pb-6">
        <div>
          <BackButton fallbackHref={isAuthenticated ? '/' : '/login'} />
        </div>

        <h1 className="text-3xl font-normal tracking-tight text-text">
          {t('title')}
        </h1>
        <p className="text-sm leading-relaxed text-muted">{t('intro')}</p>
      </div>

      <div className="space-y-8 text-sm leading-relaxed text-text">
        <section className="space-y-2">
          <h2 className="text-lg font-semibold text-text">
            {t('sections.data.heading')}
          </h2>
          <p>{t('sections.data.intro')}</p>
          <ul className="list-disc space-y-1.5 pl-5 text-text">
            {storedDataItems.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </section>

        <section className="space-y-2 border-t border-border pt-6">
          <h2 className="text-lg font-semibold text-text">
            {t('sections.why.heading')}
          </h2>
          <p>{t('sections.why.body')}</p>
        </section>

        <section className="space-y-2 border-t border-border pt-6">
          <h2 className="text-lg font-semibold text-text">
            {t('sections.visibility.heading')}
          </h2>
          <p>{t('sections.visibility.emailPrivacy')}</p>
          <p>{t('sections.visibility.anonymousNote')}</p>
        </section>

        <section className="space-y-2 border-t border-border pt-6">
          <h2 className="text-lg font-semibold text-text">
            {t('sections.retention.heading')}
          </h2>
          <p>{t('sections.retention.body')}</p>
        </section>

        <section className="space-y-2 border-t border-border pt-6">
          <h2 className="text-lg font-semibold text-text">
            {t('sections.deletion.heading')}
          </h2>
          <p>{t('sections.deletion.body')}</p>
        </section>
      </div>

      <div className="border-t border-border pt-6 text-sm text-muted">
        {tLegal('alsoRead')}{' '}
        <Link
          href="/terms"
          className="font-semibold text-accent underline-offset-4 hover:underline"
        >
          {tLegal('termsLink')}
        </Link>
      </div>
    </article>
  );
}
