'use client';

import { useState, useTransition } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { CheckCircle2, LogOut, Shield, User } from 'lucide-react';
import { updateDisplayNameAction } from '@/app/actions/preferences';
import { logOutAction } from '@/app/actions/auth';
import { useTheme } from '@/components/ThemeProvider';
import type { Locale } from '@/i18n/config';
import type { UserRole } from '@/lib/types';

export function HomeProfileCard({
  email,
  initialDisplayName,
  role,
}: {
  email: string;
  initialDisplayName: string;
  role: UserRole;
}) {
  const tHome = useTranslations('home');
  const tCommon = useTranslations('common');
  const locale = useLocale() as Locale;
  const { theme } = useTheme();

  const [displayName, setDisplayName] = useState(initialDisplayName);
  const [savedName, setSavedName] = useState(initialDisplayName);
  const [status, setStatus] = useState<'idle' | 'saved' | 'error'>('idle');
  const [isSaving, startSaveTransition] = useTransition();
  const [isLoggingOut, startLogoutTransition] = useTransition();

  const welcomeName = savedName.trim() || email.split('@')[0] || email;

  function handleSaveDisplayName(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus('idle');

    startSaveTransition(async () => {
      const result = await updateDisplayNameAction(displayName);
      if (result.ok) {
        setSavedName(result.displayName ?? displayName.trim());
        setStatus('saved');
      } else {
        setStatus('error');
      }
    });
  }

  function handleLogOut() {
    startLogoutTransition(async () => {
      await logOutAction();
    });
  }

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50 sm:text-3xl">
              {tHome('welcome', { name: welcomeName })}
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {tHome('subtitle')}
            </p>
          </div>
          <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700 dark:border-indigo-900/70 dark:bg-indigo-950/60 dark:text-indigo-300">
            <Shield className="h-3.5 w-3.5" aria-hidden="true" />
            {tHome(`roles.${role}`)}
          </span>
        </div>
      </section>

      <div className="grid gap-6 md:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex items-center gap-2">
            <User
              className="h-4 w-4 text-indigo-600 dark:text-indigo-400"
              aria-hidden="true"
            />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {tHome('accountCardTitle')}
            </h2>
          </div>

          <dl className="space-y-3 text-sm">
            <div className="flex flex-col gap-0.5 border-b border-slate-100 pb-3 dark:border-slate-800">
              <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {tHome('emailLabel')}
              </dt>
              <dd className="break-all font-medium text-slate-900 dark:text-slate-100">
                {email}
              </dd>
            </div>
            <div className="flex flex-col gap-0.5 border-b border-slate-100 pb-3 dark:border-slate-800">
              <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {tHome('roleLabel')}
              </dt>
              <dd className="font-medium text-slate-900 dark:text-slate-100">
                {tHome(`roles.${role}`)}
              </dd>
            </div>
          </dl>

          <form onSubmit={handleSaveDisplayName} className="mt-4 space-y-2.5">
            <label
              htmlFor="home-display-name"
              className="block text-xs font-medium text-slate-500 dark:text-slate-400"
            >
              {tHome('displayNameLabel')}
            </label>
            <div className="flex gap-2">
              <input
                id="home-display-name"
                type="text"
                maxLength={80}
                value={displayName}
                onChange={(e) => {
                  setDisplayName(e.target.value);
                  if (status !== 'idle') setStatus('idle');
                }}
                placeholder={tHome('displayNamePlaceholder')}
                className="block min-h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
              />
              <button
                type="submit"
                disabled={isSaving || displayName.trim() === savedName}
                className="min-h-10 shrink-0 rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-indigo-500 dark:hover:bg-indigo-400"
              >
                {isSaving ? tCommon('saving') : tCommon('save')}
              </button>
            </div>
            {status === 'saved' && (
              <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                {tHome('displayNameSaved')}
              </p>
            )}
            {status === 'error' && (
              <p className="text-xs font-medium text-red-600 dark:text-red-400">
                {tHome('displayNameError')}
              </p>
            )}
          </form>
        </section>

        <section className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div>
            <h2 className="mb-4 text-base font-semibold text-slate-900 dark:text-slate-100">
              {tHome('preferencesCardTitle')}
            </h2>

            <dl className="space-y-3 text-sm">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
                <dt className="text-slate-500 dark:text-slate-400">
                  {tHome('languagePrefLabel')}
                </dt>
                <dd className="font-medium text-slate-900 dark:text-slate-100">
                  {tHome(`languageNames.${locale}`)}
                </dd>
              </div>
              <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
                <dt className="text-slate-500 dark:text-slate-400">
                  {tHome('themePrefLabel')}
                </dt>
                <dd className="font-medium text-slate-900 dark:text-slate-100">
                  {tHome(`themeNames.${theme}`)}
                </dd>
              </div>
            </dl>

            <p className="mt-4 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              {tHome('preferencesHint')}
            </p>
          </div>

          <button
            type="button"
            onClick={handleLogOut}
            disabled={isLoggingOut}
            className="mt-6 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            {isLoggingOut ? tCommon('loggingOut') : tCommon('logOut')}
          </button>
        </section>
      </div>

      <div className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200">
        <CheckCircle2
          className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
          aria-hidden="true"
        />
        <span>{tHome('stepStatus')}</span>
      </div>
    </div>
  );
}
