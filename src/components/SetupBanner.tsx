import { useTranslations } from 'next-intl';
import { AlertTriangle } from 'lucide-react';

export function SetupBanner() {
  const t = useTranslations('setupBanner');

  return (
    <div
      role="alert"
      className="mb-6 flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-700/70 dark:bg-amber-950/40 dark:text-amber-100"
    >
      <AlertTriangle
        className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400"
        aria-hidden="true"
      />
      <div className="space-y-1">
        <p className="font-semibold">{t('title')}</p>
        <p className="text-amber-900/90 dark:text-amber-200/90">
          {t('description')}
        </p>
      </div>
    </div>
  );
}
