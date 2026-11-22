import Link from 'next/link';
import { getTranslations } from 'next-intl/server';

export default async function NotFound() {
  const t = await getTranslations('notFound');

  return (
    <section className="mx-auto my-auto w-full max-w-md py-8">
      <h1 className="text-3xl font-normal tracking-tight text-text">
        {t('title')}
      </h1>
      <p className="mt-3 text-sm leading-relaxed text-muted">
        {t('description')}
      </p>
      <div className="mt-8 border-t border-border pt-6">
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
