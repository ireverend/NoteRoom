'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { useTranslations } from 'next-intl';

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = useTranslations('errorPage');

  useEffect(() => {
    console.error('[NoteRoom error boundary]', error);
  }, [error]);

  return (
    <section className="mx-auto my-auto w-full max-w-md py-8">
      <h1 className="text-3xl font-normal tracking-tight text-text">
        {t('title')}
      </h1>
      <p className="mt-3 text-sm leading-relaxed text-muted">
        {t('description')}
      </p>
      <div className="mt-8 flex flex-wrap items-center gap-4 border-t border-border pt-6">
        <button
          type="button"
          onClick={() => reset()}
          className="min-h-11 rounded-md bg-accent px-5 py-2.5 text-sm font-semibold text-on-accent transition-colors hover:bg-accent-hover"
        >
          {t('tryAgain')}
        </button>
        <Link
          href="/"
          className="text-sm font-semibold text-accent underline-offset-4 hover:underline"
        >
          {t('backHome')}
        </Link>
      </div>
    </section>
  );
}
