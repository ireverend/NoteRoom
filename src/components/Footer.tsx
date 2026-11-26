import Link from 'next/link';
import { getTranslations } from 'next-intl/server';

export async function Footer() {
  const t = await getTranslations('footer');
  const tCommon = await getTranslations('common');

  return (
    <footer className="border-t border-border bg-bg">
      <div className="mx-auto flex max-w-4xl flex-col items-start justify-between gap-3 px-5 py-6 text-xs text-muted sm:flex-row sm:items-center sm:px-8">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span>{tCommon('appName')}</span>
          <span aria-hidden="true">·</span>
          <span>{t('credit')}</span>
        </div>
        <nav aria-label={t('navAria')} className="flex flex-wrap items-center gap-5">
          <Link
            href="/privacy"
            className="py-1 underline-offset-4 transition-colors hover:text-accent hover:underline"
          >
            {t('privacy')}
          </Link>
          <Link
            href="/terms"
            className="py-1 underline-offset-4 transition-colors hover:text-accent hover:underline"
          >
            {t('terms')}
          </Link>
        </nav>
      </div>
    </footer>
  );
}
