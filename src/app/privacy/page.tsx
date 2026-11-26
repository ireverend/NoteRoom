// DRAFT TO BE REVIEWED — Replace [YOUR FULL NAME] and [CONTACT EMAIL] in messages/en.json and messages/tr.json before public launch.
import type { Metadata } from 'next';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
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
    t('sections.data.items.preferences'),
    t('sections.data.items.content'),
    t('sections.data.items.reports'),
  ];

  const kvkkRights = [
    t('sections.kvkk.rights.learn'),
    t('sections.kvkk.rights.info'),
    t('sections.kvkk.rights.purpose'),
    t('sections.kvkk.rights.thirdParties'),
    t('sections.kvkk.rights.correct'),
    t('sections.kvkk.rights.delete'),
    t('sections.kvkk.rights.object'),
  ];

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
            {t('sections.operator.heading')}
          </h2>
          <p>{t('sections.operator.body')}</p>
        </section>

        <section className="space-y-2 border-t border-border pt-6">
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
            {t('sections.services.heading')}
          </h2>
          <p>{t('sections.services.body')}</p>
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

        <section className="space-y-2 border-t border-border pt-6">
          <h2 className="text-lg font-semibold text-text">
            {t('sections.kvkk.heading')}
          </h2>
          <p>{t('sections.kvkk.intro')}</p>
          <ul className="list-disc space-y-1.5 pl-5 text-text">
            {kvkkRights.map((right) => (
              <li key={right}>{right}</li>
            ))}
          </ul>
          <p className="pt-1">{t('sections.kvkk.howToUse')}</p>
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
