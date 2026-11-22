'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { BookOpen, LogOut, Monitor, Moon, Sun } from 'lucide-react';
import { setLanguageAction } from '@/app/actions/preferences';
import { logOutAction } from '@/app/actions/auth';
import { useTheme } from '@/components/ThemeProvider';
import type { Locale } from '@/i18n/config';
import type { ThemePreference } from '@/lib/types';

export function Header({ isAuthenticated }: { isAuthenticated: boolean }) {
  const tCommon = useTranslations('common');
  const tHeader = useTranslations('header');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const { theme, setTheme } = useTheme();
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

  const themeOptions: {
    value: ThemePreference;
    label: string;
    icon: typeof Monitor;
  }[] = [
    { value: 'system', label: tHeader('themeSystem'), icon: Monitor },
    { value: 'light', label: tHeader('themeLight'), icon: Sun },
    { value: 'dark', label: tHeader('themeDark'), icon: Moon },
  ];

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur dark:border-slate-800/80 dark:bg-slate-950/90">
      <div className="mx-auto flex h-14 max-w-3xl items-center justify-between gap-2 px-4 sm:h-16 sm:px-6">
        <Link
          href="/"
          aria-label={tHeader('homeAria')}
          className="flex min-w-0 items-center gap-2 rounded-lg py-1 font-semibold tracking-tight text-slate-900 transition hover:opacity-85 dark:text-slate-100"
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-white shadow-sm dark:bg-indigo-500">
            <BookOpen className="h-4 w-4" aria-hidden="true" />
          </span>
          <span className="truncate text-base sm:text-lg">
            {tCommon('appName')}
          </span>
        </Link>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
          {/* Language Switch */}
          <div
            role="group"
            aria-label={tHeader('languageLabel')}
            className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-800 dark:bg-slate-900"
          >
            <button
              type="button"
              disabled={isChangingLang}
              onClick={() => handleLanguageSwitch('tr')}
              aria-label={tHeader('switchToTurkish')}
              aria-pressed={locale === 'tr'}
              className={`min-h-8 min-w-8 rounded-md px-2 text-xs font-semibold transition ${
                locale === 'tr'
                  ? 'bg-white text-indigo-600 shadow-xs dark:bg-slate-800 dark:text-indigo-400'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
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
              className={`min-h-8 min-w-8 rounded-md px-2 text-xs font-semibold transition ${
                locale === 'en'
                  ? 'bg-white text-indigo-600 shadow-xs dark:bg-slate-800 dark:text-indigo-400'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              {tHeader('languageShortEn')}
            </button>
          </div>

          {/* Theme Toggle (Device / Light / Dark) */}
          <div
            role="group"
            aria-label={tHeader('themeLabel')}
            className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-800 dark:bg-slate-900"
          >
            {themeOptions.map(({ value, label, icon: Icon }) => {
              const active = theme === value;
              return (
                <button
                  key={value}
                  type="button"
                  onClick={() => setTheme(value)}
                  title={label}
                  aria-label={label}
                  aria-pressed={active}
                  className={`flex min-h-8 min-w-8 items-center justify-center gap-1 rounded-md px-2 text-xs font-medium transition ${
                    active
                      ? 'bg-white text-indigo-600 shadow-xs dark:bg-slate-800 dark:text-indigo-400'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden md:inline">{label}</span>
                </button>
              );
            })}
          </div>

          {/* Log out (only when signed in) */}
          {isAuthenticated && (
            <button
              type="button"
              onClick={handleLogOut}
              disabled={isLoggingOut}
              aria-label={tCommon('logOut')}
              title={tCommon('logOut')}
              className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-60 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 sm:px-3"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">
                {isLoggingOut ? tCommon('loggingOut') : tCommon('logOut')}
              </span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
