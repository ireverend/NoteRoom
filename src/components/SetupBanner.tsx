import { useTranslations } from 'next-intl';

export function SetupBanner() {
  const t = useTranslations('setupBanner');

  return (
    <div
      role="alert"
      className="mb-8 border-l-2 border-error bg-error-soft px-4 py-3 text-sm text-text"
    >
      <p className="font-semibold text-error">{t('title')}</p>
      <p className="mt-1 text-muted">{t('description')}</p>
    </div>
  );
}
