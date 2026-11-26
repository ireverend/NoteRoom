// DRAFT TO BE REVIEWED — Replace [YOUR FULL NAME] and [CONTACT EMAIL] in messages/en.json and messages/tr.json before public launch.
import type { Metadata } from 'next';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { createClient } from '@/lib/supabase/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('legal.terms');
  return {
    title: `${t('title')} · NoteRoom`,
  };
}

export default async function TermsPage() {
  const t = await getTranslations('legal.terms');
  const tLegal = await getTranslations('legal');

  let isAuthenticated = false;
  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    isAuthenticated = Boolean(user);
  }

  return (
    <article className="mx-auto w-full max-w-2xl space-y-8">
      <div className="space-y-3 border-b border-border pb-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link
            href={isAuthenticated ? '/' : '/login'}
            className="text-sm text-muted underline-offset-4 transition-colors hover:text-accent hover:underline"
          >
            {isAuthenticated ? tLegal('backToRooms') : tLegal('backToLogin')}
          </Link>
          <span className="rounded-sm border border-border bg-card px-2 py-0.5 text-xs text-muted">
            {tLegal('draftBadge')}
          </span>
        </div>

        <h1 className="text-3xl font-normal tracking-tight text-text">
          {t('title')}
        </h1>
        <p className="text-sm leading-relaxed text-muted">{t('intro')}</p>
      </div>

      {/* DRAFT TO BE REVIEWED */}
      <div className="space-y-8 text-sm leading-relaxed text-text">
        <section className="space-y-2">
          <h2 className="text-lg font-semibold text-text">
            {t('sections.eligibility.heading')}
          </h2>
          <p>{t('sections.eligibility.body')}</p>
        </section>

        <section className="space-y-2 border-t border-border pt-6">
          <h2 className="text-lg font-semibold text-text">
            {t('sections.copyright.heading')}
          </h2>
          <p>{t('sections.copyright.body')}</p>
        </section>

        <section className="space-y-2 border-t border-border pt-6">
          <h2 className="text-lg font-semibold text-text">
            {t('sections.conduct.heading')}
          </h2>
          <p>{t('sections.conduct.body')}</p>
        </section>

        <section className="space-y-2 border-t border-border pt-6">
          <h2 className="text-lg font-semibold text-text">
            {t('sections.moderation.heading')}
          </h2>
          <p>{t('sections.moderation.body')}</p>
        </section>

        <section className="space-y-2 border-t border-border pt-6">
          <h2 className="text-lg font-semibold text-text">
            {t('sections.disclaimer.heading')}
          </h2>
          <p>{t('sections.disclaimer.body')}</p>
        </section>

        <section className="space-y-2 border-t border-border pt-6">
          <h2 className="text-lg font-semibold text-text">
            {t('sections.contact.heading')}
          </h2>
          <p>{t('sections.contact.body')}</p>
        </section>
      </div>

      <div className="border-t border-border pt-6 text-sm text-muted">
        {tLegal('alsoRead')}{' '}
        <Link
          href="/privacy"
          className="font-semibold text-accent underline-offset-4 hover:underline"
        >
          {tLegal('privacyLink')}
        </Link>
      </div>
    </article>
  );
}
