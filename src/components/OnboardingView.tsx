'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import {
  completeOnboardingAction,
  setLanguageAction,
} from '@/app/actions/preferences';
import { useFont } from '@/components/FontProvider';
import { useTheme } from '@/components/ThemeProvider';
import type { Locale } from '@/i18n/config';
import { FONT_STACKS } from '@/lib/fonts';
import {
  FONT_OPTIONS,
  type FontPreference,
  type ThemePreference,
} from '@/lib/types';

export function OnboardingView() {
  const t = useTranslations('onboarding');
  const tPrefs = useTranslations('profile.preferences');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const { theme, setTheme } = useTheme();
  const { font, setFont } = useFont();

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isChangingLang, startLangTransition] = useTransition();
  const [isSubmitting, startSubmitTransition] = useTransition();

  const languageChoices: { value: Locale; label: string }[] = [
    { value: 'en', label: tPrefs('languages.en') },
    { value: 'tr', label: tPrefs('languages.tr') },
  ];

  const themeChoices: { value: ThemePreference; label: string }[] = [
    { value: 'system', label: tPrefs('themes.system') },
    { value: 'light', label: tPrefs('themes.light') },
    { value: 'dark', label: tPrefs('themes.dark') },
  ];

  function handleLanguagePick(nextLocale: Locale) {
    if (nextLocale === locale) return;
    setErrorMessage(null);
    startLangTransition(async () => {
      await setLanguageAction(nextLocale);
      router.refresh();
    });
  }

  function handleThemePick(nextTheme: ThemePreference) {
    setErrorMessage(null);
    void setTheme(nextTheme);
  }

  function handleFontPick(nextFont: FontPreference) {
    setErrorMessage(null);
    void setFont(nextFont);
  }

  function handleContinue() {
    setErrorMessage(null);
    startSubmitTransition(async () => {
      const result = await completeOnboardingAction({
        language: locale,
        theme,
        font,
      });

      if (!result.ok) {
        setErrorMessage(t('saveError'));
        return;
      }

      router.push('/how-to-use');
      router.refresh();
    });
  }

  return (
    <div className="mx-auto w-full max-w-3xl space-y-8">
      <div className="space-y-2 border-b border-border pb-6">
        <h1 className="text-3xl font-normal tracking-tight text-text">
          {t('title')}
        </h1>
        <p className="text-sm leading-relaxed text-muted">{t('subtitle')}</p>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="border-l-2 border-error bg-error-soft px-4 py-3 text-sm text-error"
        >
          {errorMessage}
        </div>
      )}

      <div className="grid gap-10 lg:grid-cols-[1.1fr_0.9fr] lg:items-start">
        {/* Controls */}
        <div className="space-y-7">
          {/* Language */}
          <div className="space-y-3">
            <div>
              <h2 className="text-sm font-semibold text-text">
                {tPrefs('languageLabel')}
              </h2>
              <p className="mt-0.5 text-xs text-muted">
                {tPrefs('languageDescription')}
              </p>
            </div>
            <div
              role="group"
              aria-label={tPrefs('languageLabel')}
              className="flex flex-wrap gap-2.5"
            >
              {languageChoices.map((choice) => {
                const active = locale === choice.value;
                return (
                  <button
                    key={choice.value}
                    type="button"
                    disabled={isChangingLang || isSubmitting}
                    onClick={() => handleLanguagePick(choice.value)}
                    aria-pressed={active}
                    className={`min-h-10 rounded-md border px-4 py-2 text-sm transition-colors ${
                      active
                        ? 'border-accent bg-soft-accent font-semibold text-accent'
                        : 'border-border bg-card text-text hover:border-accent/60'
                    }`}
                  >
                    {choice.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Theme */}
          <div className="space-y-3 border-t border-border pt-6">
            <div>
              <h2 className="text-sm font-semibold text-text">
                {tPrefs('themeLabel')}
              </h2>
              <p className="mt-0.5 text-xs text-muted">
                {tPrefs('themeDescription')}
              </p>
            </div>
            <div
              role="group"
              aria-label={tPrefs('themeLabel')}
              className="flex flex-wrap gap-2.5"
            >
              {themeChoices.map((choice) => {
                const active = theme === choice.value;
                return (
                  <button
                    key={choice.value}
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => handleThemePick(choice.value)}
                    aria-pressed={active}
                    className={`min-h-10 rounded-md border px-4 py-2 text-sm transition-colors ${
                      active
                        ? 'border-accent bg-soft-accent font-semibold text-accent'
                        : 'border-border bg-card text-text hover:border-accent/60'
                    }`}
                  >
                    {choice.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Font */}
          <div className="space-y-3 border-t border-border pt-6">
            <div>
              <h2 className="text-sm font-semibold text-text">
                {tPrefs('fontLabel')}
              </h2>
              <p className="mt-0.5 text-xs text-muted">
                {tPrefs('fontDescription')}
              </p>
            </div>
            <div
              role="group"
              aria-label={tPrefs('fontLabel')}
              className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card"
            >
              {FONT_OPTIONS.map((option) => {
                const active = font === option;
                return (
                  <button
                    key={option}
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => handleFontPick(option)}
                    aria-pressed={active}
                    style={{ fontFamily: FONT_STACKS[option] }}
                    className={`flex w-full items-center justify-between gap-4 px-4 py-3 text-left transition-colors ${
                      active
                        ? 'bg-soft-accent text-text'
                        : 'bg-card text-text hover:bg-bg/60'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className={`text-sm ${
                            active
                              ? 'font-semibold text-accent'
                              : 'font-medium text-text'
                          }`}
                        >
                          {tPrefs(`fonts.${option}`)}
                        </span>
                        {option === 'inter' && (
                          <span className="text-xs text-muted">
                            ({tPrefs('defaultBadge')})
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 truncate text-xs text-muted">
                        {tPrefs('fontSample')}
                      </p>
                    </div>
                    <span
                      aria-hidden="true"
                      className={`h-3.5 w-3.5 shrink-0 rounded-full border ${
                        active
                          ? 'border-accent bg-accent'
                          : 'border-border bg-transparent'
                      }`}
                    />
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Live preview */}
        <aside className="space-y-4 lg:sticky lg:top-24">
          <div className="text-xs font-medium uppercase tracking-wider text-muted">
            {t('previewLabel')}
          </div>

          <div
            style={{ fontFamily: FONT_STACKS[font] }}
            className="space-y-4 rounded-lg border border-border bg-card p-5"
          >
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
              <span className="rounded-sm bg-soft-accent px-2 py-0.5 font-medium text-accent">
                {t('previewCategory')}
              </span>
              <span>{t('previewWeek')}</span>
              <span aria-hidden="true">·</span>
              <span>{t('previewAuthor')}</span>
            </div>

            <div className="space-y-2">
              <h3 className="text-lg font-semibold leading-snug text-text">
                {t('previewTitle')}
              </h3>
              <p className="text-sm leading-relaxed text-text">
                {t('previewBody')}
              </p>
            </div>

            <div className="border-t border-border pt-3 text-xs text-muted">
              <span className="font-medium text-text">
                {t('previewCommentAuthor')}:
              </span>{' '}
              {t('previewCommentBody')}
            </div>
          </div>

          <p className="text-xs leading-relaxed text-muted">{t('hint')}</p>

          <button
            type="button"
            disabled={isSubmitting || isChangingLang}
            onClick={handleContinue}
            className="flex min-h-11 w-full items-center justify-center rounded-md bg-accent px-5 py-2.5 text-sm font-semibold text-on-accent transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSubmitting ? t('continuing') : t('continue')}
          </button>
        </aside>
      </div>
    </div>
  );
}
