'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import {
  setLanguageAction,
  updateProfileAction,
} from '@/app/actions/preferences';
import { useFont } from '@/components/FontProvider';
import { useTheme } from '@/components/ThemeProvider';
import type { Locale } from '@/i18n/config';
import { FONT_STACKS } from '@/lib/fonts';
import {
  FONT_OPTIONS,
  STUDY_YEAR_OPTIONS,
  type FontPreference,
  type ThemePreference,
  type UserRole,
} from '@/lib/types';

type ProfileSection = 'profile' | 'preferences';

export function ProfileView({
  email,
  role,
  initialDisplayName,
  initialDepartment,
  initialStudyYear,
}: {
  email: string;
  role: UserRole;
  initialDisplayName: string;
  initialDepartment: string;
  initialStudyYear: string;
}) {
  const tProfile = useTranslations('profile');
  const tDetails = useTranslations('profile.details');
  const tPrefs = useTranslations('profile.preferences');
  const tCommon = useTranslations('common');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const { theme, setTheme } = useTheme();
  const { font, setFont } = useFont();

  const [activeSection, setActiveSection] = useState<ProfileSection>('profile');

  const [displayName, setDisplayName] = useState(initialDisplayName);
  const [department, setDepartment] = useState(initialDepartment);
  const [studyYear, setStudyYear] = useState(initialStudyYear);
  const [savedValues, setSavedValues] = useState({
    displayName: initialDisplayName,
    department: initialDepartment,
    studyYear: initialStudyYear,
  });

  const [profileStatus, setProfileStatus] = useState<'idle' | 'saved' | 'error'>(
    'idle'
  );
  const [profileDebugError, setProfileDebugError] = useState<string | null>(null);
  const [prefError, setPrefError] = useState<string | null>(null);

  const [isSavingProfile, startProfileTransition] = useTransition();
  const [isChangingLang, startLangTransition] = useTransition();

  const hasProfileChanges =
    displayName.trim() !== savedValues.displayName ||
    department.trim() !== savedValues.department ||
    studyYear !== savedValues.studyYear;

  function handleSaveProfile(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setProfileStatus('idle');
    setProfileDebugError(null);

    startProfileTransition(async () => {
      const result = await updateProfileAction({
        displayName,
        department,
        studyYear,
      });

      if (!result.ok) {
        setProfileStatus('error');
        setProfileDebugError(result.debugMessage ?? null);
        return;
      }

      setSavedValues({
        displayName: result.displayName ?? displayName.trim(),
        department: result.department ?? department.trim(),
        studyYear: result.studyYear ?? studyYear,
      });
      setDisplayName(result.displayName ?? displayName.trim());
      setDepartment(result.department ?? department.trim());
      setStudyYear(result.studyYear ?? studyYear);
      setProfileStatus('saved');
      router.refresh();
    });
  }

  function handleLanguageChange(nextLocale: Locale) {
    if (nextLocale === locale) return;
    setPrefError(null);
    startLangTransition(async () => {
      const result = await setLanguageAction(nextLocale);
      if (!result.ok) {
        setPrefError(result.debugMessage ?? tPrefs('saveError'));
      }
      router.refresh();
    });
  }

  async function handleThemeChange(nextTheme: ThemePreference) {
    setPrefError(null);
    const result = await setTheme(nextTheme);
    if (!result.ok) {
      setPrefError(result.debugMessage ?? tPrefs('saveError'));
    }
  }

  async function handleFontChange(nextFont: FontPreference) {
    setPrefError(null);
    const result = await setFont(nextFont);
    if (!result.ok) {
      setPrefError(result.debugMessage ?? tPrefs('saveError'));
    }
  }

  const sections: { id: ProfileSection; label: string }[] = [
    { id: 'profile', label: tProfile('tabs.profile') },
    { id: 'preferences', label: tProfile('tabs.preferences') },
  ];

  const themeChoices: { value: ThemePreference; label: string }[] = [
    { value: 'system', label: tPrefs('themes.system') },
    { value: 'light', label: tPrefs('themes.light') },
    { value: 'dark', label: tPrefs('themes.dark') },
  ];

  const languageChoices: { value: Locale; label: string }[] = [
    { value: 'tr', label: tPrefs('languages.tr') },
    { value: 'en', label: tPrefs('languages.en') },
  ];

  return (
    <div className="w-full">
      <div className="mb-8 flex flex-col gap-2 border-b border-border pb-6 sm:flex-row sm:items-end sm:justify-between">
        <h1 className="text-3xl font-normal tracking-tight text-text">
          {tProfile('pageTitle')}
        </h1>
        <Link
          href="/"
          className="text-sm text-muted underline-offset-4 transition-colors hover:text-accent hover:underline"
        >
          {tProfile('backToRooms')}
        </Link>
      </div>

      {/* Mobile horizontal tabs */}
      <nav
        aria-label={tProfile('navAria')}
        className="mb-8 flex gap-6 border-b border-border md:hidden"
      >
        {sections.map((section) => {
          const active = activeSection === section.id;
          return (
            <button
              key={section.id}
              type="button"
              onClick={() => setActiveSection(section.id)}
              aria-current={active ? 'page' : undefined}
              className={`-mb-px min-h-11 border-b-2 pb-2 text-sm transition-colors ${
                active
                  ? 'border-accent font-semibold text-accent'
                  : 'border-transparent text-muted hover:text-text'
              }`}
            >
              {section.label}
            </button>
          );
        })}
      </nav>

      <div className="grid gap-10 md:grid-cols-[190px_1fr] md:gap-12">
        {/* Desktop side menu */}
        <aside className="hidden md:block">
          <nav aria-label={tProfile('navAria')} className="space-y-1">
            {sections.map((section) => {
              const active = activeSection === section.id;
              return (
                <button
                  key={section.id}
                  type="button"
                  onClick={() => setActiveSection(section.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`flex min-h-10 w-full items-center rounded-md px-3 py-2 text-left text-sm transition-colors ${
                    active
                      ? 'bg-soft-accent font-semibold text-accent'
                      : 'text-muted hover:bg-card hover:text-text'
                  }`}
                >
                  {section.label}
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Main section content */}
        <div className="min-w-0 max-w-xl md:border-l md:border-border md:pl-12">
          {activeSection === 'profile' ? (
            <section className="space-y-8">
              <div>
                <h2 className="text-xl font-semibold text-text">
                  {tDetails('heading')}
                </h2>
                <p className="mt-1 text-sm text-muted">
                  {tDetails('description')}
                </p>
              </div>

              <dl className="grid gap-4 border-y border-border py-5 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs text-muted">
                    {tDetails('emailLabel')}
                  </dt>
                  <dd className="mt-1 break-all font-medium text-text">
                    {email}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">
                    {tDetails('roleLabel')}
                  </dt>
                  <dd className="mt-1 font-medium text-text">
                    {tDetails(`roles.${role}`)}
                  </dd>
                </div>
              </dl>

              <form onSubmit={handleSaveProfile} className="space-y-6">
                <div className="space-y-2">
                  <label
                    htmlFor="profile-display-name"
                    className="block text-sm font-medium text-text"
                  >
                    {tDetails('displayNameLabel')}
                  </label>
                  <input
                    id="profile-display-name"
                    type="text"
                    maxLength={80}
                    value={displayName}
                    onChange={(e) => {
                      setDisplayName(e.target.value);
                      if (profileStatus !== 'idle') setProfileStatus('idle');
                    }}
                    placeholder={tDetails('displayNamePlaceholder')}
                    className="block min-h-11 w-full rounded-md border border-border bg-card px-3.5 py-2.5 text-base text-text placeholder:text-muted/70 focus:border-accent focus:outline-none sm:text-sm"
                  />
                </div>

                <div className="space-y-2">
                  <label
                    htmlFor="profile-department"
                    className="block text-sm font-medium text-text"
                  >
                    {tDetails('departmentLabel')}
                  </label>
                  <input
                    id="profile-department"
                    type="text"
                    maxLength={100}
                    value={department}
                    onChange={(e) => {
                      setDepartment(e.target.value);
                      if (profileStatus !== 'idle') setProfileStatus('idle');
                    }}
                    placeholder={tDetails('departmentPlaceholder')}
                    className="block min-h-11 w-full rounded-md border border-border bg-card px-3.5 py-2.5 text-base text-text placeholder:text-muted/70 focus:border-accent focus:outline-none sm:text-sm"
                  />
                </div>

                <div className="space-y-2">
                  <label
                    htmlFor="profile-year"
                    className="block text-sm font-medium text-text"
                  >
                    {tDetails('yearLabel')}
                  </label>
                  <select
                    id="profile-year"
                    value={studyYear}
                    onChange={(e) => {
                      setStudyYear(e.target.value);
                      if (profileStatus !== 'idle') setProfileStatus('idle');
                    }}
                    className="block min-h-11 w-full rounded-md border border-border bg-card px-3.5 py-2.5 text-base text-text focus:border-accent focus:outline-none sm:text-sm"
                  >
                    {STUDY_YEAR_OPTIONS.map((option) => (
                      <option key={option || 'none'} value={option}>
                        {tDetails(`years.${option === '' ? 'none' : option}`)}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-col items-start gap-3 pt-2 sm:flex-row sm:items-center">
                  <button
                    type="submit"
                    disabled={isSavingProfile || !hasProfileChanges}
                    className="min-h-11 rounded-md bg-accent px-5 py-2.5 text-sm font-semibold text-on-accent transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {isSavingProfile ? tCommon('saving') : tCommon('save')}
                  </button>

                  {profileStatus === 'saved' && (
                    <p role="status" className="text-sm text-accent">
                      {tDetails('savedMessage')}
                    </p>
                  )}

                  {profileStatus === 'error' && (
                    <div role="alert" className="space-y-1 text-sm text-error">
                      <p>{tDetails('errorMessage')}</p>
                      {profileDebugError && (
                        <p className="font-mono text-xs opacity-80">
                          {profileDebugError}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              </form>
            </section>
          ) : (
            <section className="space-y-8">
              <div>
                <h2 className="text-xl font-semibold text-text">
                  {tPrefs('heading')}
                </h2>
                <p className="mt-1 text-sm text-muted">
                  {tPrefs('description')}
                </p>
              </div>

              {prefError && (
                <div
                  role="alert"
                  className="border-l-2 border-error bg-error-soft px-4 py-3 text-sm text-error"
                >
                  {prefError}
                </div>
              )}

              {/* Language */}
              <div className="border-t border-border pt-6">
                <h3 className="text-sm font-semibold text-text">
                  {tPrefs('languageLabel')}
                </h3>
                <p className="mt-1 text-xs text-muted">
                  {tPrefs('languageDescription')}
                </p>
                <div
                  role="group"
                  aria-label={tPrefs('languageLabel')}
                  className="mt-4 flex flex-wrap gap-2.5"
                >
                  {languageChoices.map((choice) => {
                    const active = locale === choice.value;
                    return (
                      <button
                        key={choice.value}
                        type="button"
                        disabled={isChangingLang}
                        onClick={() => handleLanguageChange(choice.value)}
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
              <div className="border-t border-border pt-6">
                <h3 className="text-sm font-semibold text-text">
                  {tPrefs('themeLabel')}
                </h3>
                <p className="mt-1 text-xs text-muted">
                  {tPrefs('themeDescription')}
                </p>
                <div
                  role="group"
                  aria-label={tPrefs('themeLabel')}
                  className="mt-4 flex flex-wrap gap-2.5"
                >
                  {themeChoices.map((choice) => {
                    const active = theme === choice.value;
                    return (
                      <button
                        key={choice.value}
                        type="button"
                        onClick={() => void handleThemeChange(choice.value)}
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
              <div className="border-t border-border pt-6">
                <h3 className="text-sm font-semibold text-text">
                  {tPrefs('fontLabel')}
                </h3>
                <p className="mt-1 text-xs text-muted">
                  {tPrefs('fontDescription')}
                </p>
                <div
                  role="group"
                  aria-label={tPrefs('fontLabel')}
                  className="mt-4 divide-y divide-border overflow-hidden rounded-lg border border-border bg-card"
                >
                  {FONT_OPTIONS.map((option) => {
                    const active = font === option;
                    return (
                      <button
                        key={option}
                        type="button"
                        onClick={() => void handleFontChange(option)}
                        aria-pressed={active}
                        style={{ fontFamily: FONT_STACKS[option] }}
                        className={`flex w-full items-center justify-between gap-4 px-4 py-3.5 text-left transition-colors ${
                          active
                            ? 'bg-soft-accent text-text'
                            : 'bg-card text-text hover:bg-bg/60'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span
                              className={`text-sm ${
                                active ? 'font-semibold text-accent' : 'font-medium text-text'
                              }`}
                            >
                              {tPrefs(`fonts.${option}`)}
                            </span>
                            {option === 'georgia' && (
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
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
