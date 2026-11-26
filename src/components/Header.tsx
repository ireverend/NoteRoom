'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { setLanguageAction } from '@/app/actions/preferences';
import { logOutAction } from '@/app/actions/auth';
import type { Locale } from '@/i18n/config';

export function Header({
  isAuthenticated,
  isAdmin,
  openReportCount,
  userDisplayName,
}: {
  isAuthenticated: boolean;
  isAdmin: boolean;
  openReportCount: number;
  userDisplayName: string | null;
}) {
  const tCommon = useTranslations('common');
  const tHeader = useTranslations('header');
  const locale = useLocale() as Locale;
  const pathname = usePathname();
  const router = useRouter();
  const [isChangingLang, startLangTransition] = useTransition();
  const [isLoggingOut, startLogoutTransition] = useTransition();

  function handleLanguageSwitch(nextLocale: Locale) {
    if (nextLocale === locale) return;
    startLangTransition(async () => {
      await setLanguageAction(nextLocale);
      router.refresh();
    });
  }

  function handleLogOut() {
    startLogoutTransition(async () => {
      await logOutAction();
    });
  }

  const isOnProfile =
    pathname === '/profile' || pathname.startsWith('/profile/');
  const isOnAdmin = pathname === '/admin' || pathname.startsWith('/admin/');

  const languageSwitch = (
    <div
      role="group"
      aria-label={tHeader('languageLabel')}
      className="inline-flex shrink-0 items-center gap-0.5 rounded-md border border-border bg-card p-0.5"
    >
      <button
        type="button"
        disabled={isChangingLang}
        onClick={() => handleLanguageSwitch('tr')}
        aria-label={tHeader('switchToTurkish')}
        aria-pressed={locale === 'tr'}
        className={`min-h-8 min-w-8 rounded-sm px-2 text-xs font-semibold transition-colors ${
          locale === 'tr'
            ? 'bg-soft-accent text-accent'
            : 'text-muted hover:text-text'
        }`}
      >
        {tHeader('languageShortTr')}
      </button>
      <button
        type="button"
        disabled={isChangingLang}
        onClick={() => handleLanguageSwitch('en')}
        aria-label={tHeader('switchToEnglish')}
        aria-pressed={locale === 'en'}
        className={`min-h-8 min-w-8 rounded-sm px-2 text-xs font-semibold transition-colors ${
          locale === 'en'
            ? 'bg-soft-accent text-accent'
            : 'text-muted hover:text-text'
        }`}
      >
        {tHeader('languageShortEn')}
      </button>
    </div>
  );

  return (
    <header className="sticky top-0 z-30 border-b border-border bg-bg/95 backdrop-blur-xs">
      <div className="mx-auto flex min-h-16 max-w-4xl flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-2 sm:flex-nowrap sm:gap-4 sm:px-8 sm:py-0">
        <Link
          href="/"
          aria-label={tHeader('homeAria')}
          className="shrink-0 text-xl font-bold tracking-tight text-text transition-opacity hover:opacity-80"
        >
          {tCommon('appName')}
        </Link>

        {isAuthenticated ? (
          <nav className="flex min-w-0 items-center gap-2.5 sm:gap-4">
            {isAdmin && (
              <>
                <Link
                  href="/admin"
                  aria-label={tHeader('adminAria')}
                  aria-current={isOnAdmin ? 'page' : undefined}
                  className={`inline-flex shrink-0 items-center gap-1.5 py-1 text-sm transition-colors ${
                    isOnAdmin
                      ? 'border-b-2 border-accent font-semibold text-accent'
                      : 'text-muted hover:text-accent'
                  }`}
                >
                  <span>{tHeader('adminLink')}</span>
                  {openReportCount > 0 && (
                    <span
                      aria-label={tHeader('openReportsAria', {
                        count: openReportCount,
                      })}
                      className="rounded-sm bg-error-soft px-1.5 py-0.5 text-xs font-semibold leading-none text-error"
                    >
                      {openReportCount}
                    </span>
                  )}
                </Link>
                <span
                  className="h-4 w-px shrink-0 bg-border"
                  aria-hidden="true"
                />
              </>
            )}

            {languageSwitch}

            <span
              className="h-4 w-px shrink-0 bg-border"
              aria-hidden="true"
            />

            <Link
              href="/profile"
              aria-label={tHeader('profileAria')}
              aria-current={isOnProfile ? 'page' : undefined}
              className={`max-w-[96px] truncate py-1 text-sm transition-colors sm:max-w-[180px] ${
                isOnProfile
                  ? 'border-b-2 border-accent font-semibold text-accent'
                  : 'text-text hover:text-accent'
              }`}
            >
              {userDisplayName}
            </Link>

            <span
              className="h-4 w-px shrink-0 bg-border"
              aria-hidden="true"
            />

            <button
              type="button"
              onClick={handleLogOut}
              disabled={isLoggingOut}
              className="shrink-0 py-1 text-sm text-muted transition-colors hover:text-text disabled:opacity-50"
            >
              {isLoggingOut ? tCommon('loggingOut') : tCommon('logOut')}
            </button>
          </nav>
        ) : (
          languageSwitch
        )}
      </div>
    </header>
  );
}
