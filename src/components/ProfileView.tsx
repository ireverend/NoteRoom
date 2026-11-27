'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Eye, EyeOff } from 'lucide-react';
import {
  changePasswordAction,
  deleteAccountAction,
  type ChangePasswordErrorKey,
  type DeleteAccountErrorKey,
} from '@/app/actions/account';
import { updateNotificationPreferencesAction } from '@/app/actions/notifications';
import {
  setLanguageAction,
  updateProfileAction,
} from '@/app/actions/preferences';
import { BackButton } from '@/components/BackButton';
import { useFont } from '@/components/FontProvider';
import { useTheme } from '@/components/ThemeProvider';
import type { Locale } from '@/i18n/config';
import { FONT_STACKS } from '@/lib/fonts';
import { MIN_PASSWORD_LENGTH } from '@/lib/validation';
import {
  FONT_OPTIONS,
  STUDY_YEAR_OPTIONS,
  type FontPreference,
  type NotificationPreferences,
  type ThemePreference,
  type UserRole,
} from '@/lib/types';

export type ProfileSection = 'profile' | 'preferences' | 'password' | 'privacy';

export function ProfileView({
  email,
  role,
  initialDisplayName,
  initialDepartment,
  initialStudyYear,
  initialSection = 'profile',
  initialNotificationPrefs = {
    notify_new_posts: true,
    notify_comments: true,
    notify_reports: true,
  },
}: {
  email: string;
  role: UserRole;
  initialDisplayName: string;
  initialDepartment: string;
  initialStudyYear: string;
  initialSection?: ProfileSection;
  initialNotificationPrefs?: NotificationPreferences;
}) {
  const tProfile = useTranslations('profile');
  const tDetails = useTranslations('profile.details');
  const tPrefs = useTranslations('profile.preferences');
  const tPassword = useTranslations('profile.password');
  const tPrivacy = useTranslations('profile.privacy');
  const tCommon = useTranslations('common');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const { theme, setTheme } = useTheme();
  const { font, setFont } = useFont();

  const [activeSection, setActiveSection] =
    useState<ProfileSection>(initialSection);

  useEffect(() => {
    setActiveSection(initialSection);
  }, [initialSection]);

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
  const [notifPrefs, setNotifPrefs] = useState<NotificationPreferences>(
    initialNotificationPrefs
  );
  const [isSavingNotifPrefs, setIsSavingNotifPrefs] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showChangePasswords, setShowChangePasswords] = useState(false);
  const [passwordStatus, setPasswordStatus] = useState<'idle' | 'saved'>('idle');
  const [passwordErrorKey, setPasswordErrorKey] =
    useState<ChangePasswordErrorKey | null>(null);
  const [passwordDebugError, setPasswordDebugError] = useState<string | null>(
    null
  );

  const [showDeleteForm, setShowDeleteForm] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [showDeletePassword, setShowDeletePassword] = useState(false);
  const [adminAcknowledged, setAdminAcknowledged] = useState(false);
  const [deleteErrorKey, setDeleteErrorKey] =
    useState<DeleteAccountErrorKey | null>(null);
  const [deleteDebugError, setDeleteDebugError] = useState<string | null>(null);

  const [isSavingProfile, startProfileTransition] = useTransition();
  const [isChangingLang, startLangTransition] = useTransition();
  const [isChangingPassword, startPasswordTransition] = useTransition();
  const [isDeletingAccount, startDeleteTransition] = useTransition();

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

  async function handleNotificationPrefToggle(
    key: keyof NotificationPreferences
  ) {
    if (isSavingNotifPrefs) return;
    setPrefError(null);
    const prev = notifPrefs;
    const next: NotificationPreferences = {
      ...prev,
      [key]: !prev[key],
    };
    setNotifPrefs(next);
    setIsSavingNotifPrefs(true);
    const result = await updateNotificationPreferencesAction(next);
    setIsSavingNotifPrefs(false);
    if (!result.ok) {
      setNotifPrefs(prev);
      setPrefError(tPrefs('saveError'));
    }
  }

  function handleChangePassword(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPasswordStatus('idle');
    setPasswordErrorKey(null);
    setPasswordDebugError(null);

    if (!currentPassword) {
      setPasswordErrorKey('currentPasswordRequired');
      return;
    }

    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      setPasswordErrorKey('passwordTooShort');
      return;
    }

    if (newPassword !== confirmNewPassword) {
      setPasswordErrorKey('passwordsDoNotMatch');
      return;
    }

    if (newPassword === currentPassword) {
      setPasswordErrorKey('samePassword');
      return;
    }

    startPasswordTransition(async () => {
      const result = await changePasswordAction({
        currentPassword,
        newPassword,
        confirmPassword: confirmNewPassword,
      });

      if (!result.ok) {
        setPasswordErrorKey(result.errorKey ?? 'updateFailed');
        setPasswordDebugError(result.debugMessage ?? null);
        return;
      }

      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setPasswordStatus('saved');
    });
  }

  function handleDeleteAccount(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setDeleteErrorKey(null);
    setDeleteDebugError(null);

    if ((role === 'owner' || role === 'admin') && !adminAcknowledged) {
      setDeleteErrorKey('adminAckRequired');
      return;
    }

    if (deleteConfirmText.trim() !== 'DELETE') {
      setDeleteErrorKey('confirmRequired');
      return;
    }

    if (!deletePassword) {
      setDeleteErrorKey('passwordRequired');
      return;
    }

    startDeleteTransition(async () => {
      const result = await deleteAccountAction({
        confirmText: deleteConfirmText,
        password: deletePassword,
        adminAcknowledged,
      });

      if (result && !result.ok) {
        setDeleteErrorKey(result.errorKey ?? 'deleteFailed');
        setDeleteDebugError(result.debugMessage ?? null);
      }
    });
  }

  const sections: { id: ProfileSection; label: string }[] = [
    { id: 'profile', label: tProfile('tabs.profile') },
    { id: 'preferences', label: tProfile('tabs.preferences') },
    { id: 'password', label: tProfile('tabs.password') },
    { id: 'privacy', label: tProfile('tabs.privacy') },
  ];

  const deleteItems = [
    tPrivacy('deleteItems.account'),
    tPrivacy('deleteItems.profile'),
    tPrivacy('deleteItems.memberships'),
    tPrivacy('deleteItems.postsAndComments'),
    tPrivacy('deleteItems.files'),
    tPrivacy('deleteItems.reports'),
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
      <div className="mb-5">
        <BackButton fallbackHref="/" />
      </div>

      <div className="mb-8 border-b border-border pb-6">
        <h1 className="text-3xl font-normal tracking-tight text-text">
          {tProfile('pageTitle')}
        </h1>
      </div>

      {/* Mobile horizontal tabs */}
      <nav
        aria-label={tProfile('navAria')}
        className="mb-8 flex gap-5 overflow-x-auto border-b border-border md:hidden"
      >
        {sections.map((section) => {
          const active = activeSection === section.id;
          return (
            <button
              key={section.id}
              type="button"
              onClick={() => setActiveSection(section.id)}
              aria-current={active ? 'page' : undefined}
              className={`-mb-px min-h-11 shrink-0 whitespace-nowrap border-b-2 pb-2 text-sm transition-colors ${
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
          ) : activeSection === 'preferences' ? (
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

              {/* Notifications */}
              <div className="border-t border-border pt-6">
                <h3 className="text-sm font-semibold text-text">
                  {tPrefs('notifications.heading')}
                </h3>
                <p className="mt-1 text-xs text-muted">
                  {tPrefs('notifications.description')}
                </p>

                <div className="mt-4 divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
                  {(
                    [
                      {
                        key: 'notify_new_posts',
                        label: tPrefs('notifications.newPostsLabel'),
                        hint: tPrefs('notifications.newPostsHint'),
                      },
                      {
                        key: 'notify_comments',
                        label: tPrefs('notifications.commentsLabel'),
                        hint: tPrefs('notifications.commentsHint'),
                      },
                      {
                        key: 'notify_reports',
                        label: tPrefs('notifications.reportsLabel'),
                        hint: tPrefs('notifications.reportsHint'),
                      },
                    ] as const
                  ).map((item) => {
                    const checked = notifPrefs[item.key];
                    return (
                      <div
                        key={item.key}
                        className="flex items-center justify-between gap-4 px-4 py-3.5"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-text">
                            {item.label}
                          </p>
                          <p className="mt-0.5 text-xs text-muted">
                            {item.hint}
                          </p>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={checked}
                          aria-label={item.label}
                          disabled={isSavingNotifPrefs}
                          onClick={() =>
                            void handleNotificationPrefToggle(item.key)
                          }
                          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors ${
                            checked
                              ? 'border-accent bg-accent'
                              : 'border-border bg-bg'
                          } disabled:opacity-60`}
                        >
                          <span
                            aria-hidden="true"
                            className={`inline-block h-4 w-4 rounded-full transition-transform ${
                              checked
                                ? 'translate-x-5 bg-on-accent'
                                : 'translate-x-1 bg-muted'
                            }`}
                          />
                        </button>
                      </div>
                    );
                  })}
                </div>

                <p className="mt-2.5 text-xs text-muted">
                  {tPrefs('notifications.alwaysOnNote')}
                </p>
              </div>
            </section>
          ) : activeSection === 'password' ? (
            <section className="space-y-8">
              <div>
                <h2 className="text-xl font-semibold text-text">
                  {tPassword('heading')}
                </h2>
                <p className="mt-1 text-sm text-muted">
                  {tPassword('description')}
                </p>
              </div>

              {passwordErrorKey && (
                <div
                  role="alert"
                  className="space-y-1 border-l-2 border-error bg-error-soft px-4 py-3 text-sm text-error"
                >
                  <p>{tPassword(`errors.${passwordErrorKey}`)}</p>
                  {passwordDebugError && (
                    <p className="font-mono text-xs opacity-80">
                      {passwordDebugError}
                    </p>
                  )}
                </div>
              )}

              {passwordStatus === 'saved' && (
                <div
                  role="status"
                  className="border-l-2 border-accent bg-soft-accent px-4 py-3 text-sm text-text"
                >
                  {tPassword('savedMessage')}
                </div>
              )}

              <form
                onSubmit={handleChangePassword}
                className="space-y-5 border-t border-border pt-6"
                noValidate
              >
                <div className="space-y-1.5">
                  <label
                    htmlFor="profile-current-password"
                    className="block text-sm font-medium text-text"
                  >
                    {tPassword('currentLabel')}
                  </label>
                  <div className="relative">
                    <input
                      id="profile-current-password"
                      type={showChangePasswords ? 'text' : 'password'}
                      autoComplete="current-password"
                      required
                      value={currentPassword}
                      onChange={(e) => {
                        setCurrentPassword(e.target.value);
                        if (passwordStatus !== 'idle') setPasswordStatus('idle');
                      }}
                      placeholder={tPassword('currentPlaceholder')}
                      className="block min-h-11 w-full rounded-md border border-border bg-card py-2.5 pl-3.5 pr-11 text-base text-text placeholder:text-muted/70 focus:border-accent focus:outline-none sm:text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setShowChangePasswords((prev) => !prev)}
                      aria-label={
                        showChangePasswords
                          ? tCommon('hidePassword')
                          : tCommon('showPassword')
                      }
                      className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-muted transition-colors hover:text-text"
                    >
                      {showChangePasswords ? (
                        <EyeOff className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Eye className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="profile-new-password"
                    className="block text-sm font-medium text-text"
                  >
                    {tPassword('newLabel')}
                  </label>
                  <input
                    id="profile-new-password"
                    type={showChangePasswords ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    minLength={MIN_PASSWORD_LENGTH}
                    value={newPassword}
                    onChange={(e) => {
                      setNewPassword(e.target.value);
                      if (passwordStatus !== 'idle') setPasswordStatus('idle');
                    }}
                    placeholder={tPassword('newPlaceholder')}
                    className="block min-h-11 w-full rounded-md border border-border bg-card px-3.5 py-2.5 text-base text-text placeholder:text-muted/70 focus:border-accent focus:outline-none sm:text-sm"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="profile-confirm-new-password"
                    className="block text-sm font-medium text-text"
                  >
                    {tPassword('confirmLabel')}
                  </label>
                  <input
                    id="profile-confirm-new-password"
                    type={showChangePasswords ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    minLength={MIN_PASSWORD_LENGTH}
                    value={confirmNewPassword}
                    onChange={(e) => {
                      setConfirmNewPassword(e.target.value);
                      if (passwordStatus !== 'idle') setPasswordStatus('idle');
                    }}
                    placeholder={tPassword('confirmPlaceholder')}
                    className="block min-h-11 w-full rounded-md border border-border bg-card px-3.5 py-2.5 text-base text-text placeholder:text-muted/70 focus:border-accent focus:outline-none sm:text-sm"
                  />
                </div>

                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={
                      isChangingPassword ||
                      !currentPassword ||
                      !newPassword ||
                      !confirmNewPassword
                    }
                    className="min-h-11 rounded-md bg-accent px-5 py-2.5 text-sm font-semibold text-on-accent transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {isChangingPassword
                      ? tPassword('submitting')
                      : tPassword('submit')}
                  </button>
                </div>
              </form>
            </section>
          ) : (
            <section className="space-y-8">
              <div>
                <h2 className="text-xl font-semibold text-text">
                  {tPrivacy('heading')}
                </h2>
                <p className="mt-1 text-sm text-muted">
                  {tPrivacy('description')}
                </p>
              </div>

              <div className="border-t border-border pt-6 text-sm text-muted">
                <p>{tPrivacy('legalLinksIntro')}</p>
                <div className="mt-3 flex flex-wrap gap-5">
                  <Link
                    href="/privacy"
                    className="font-semibold text-accent underline-offset-4 hover:underline"
                  >
                    {tPrivacy('privacyPolicy')}
                  </Link>
                  <Link
                    href="/terms"
                    className="font-semibold text-accent underline-offset-4 hover:underline"
                  >
                    {tPrivacy('termsOfUse')}
                  </Link>
                </div>
              </div>

              <div className="space-y-5 border-t border-border pt-6">
                <div>
                  <h3 className="text-base font-semibold text-error">
                    {tPrivacy('deleteHeading')}
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted">
                    {tPrivacy('deleteIntro')}
                  </p>
                </div>

                <div className="rounded-lg border border-border bg-card p-4 text-sm">
                  <p className="font-medium text-text">
                    {tPrivacy('deleteListHeading')}
                  </p>
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-muted">
                    {deleteItems.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>

                {(role === 'owner' || role === 'admin') && (
                  <div
                    role="alert"
                    className="space-y-1.5 border-l-2 border-error bg-error-soft px-4 py-3 text-sm text-error"
                  >
                    <p className="font-semibold">
                      {role === 'owner'
                        ? tPrivacy('ownerWarningTitle')
                        : tPrivacy('adminWarningTitle')}
                    </p>
                    <p className="leading-relaxed">
                      {role === 'owner'
                        ? tPrivacy('ownerWarningBody')
                        : tPrivacy('adminWarningBody')}
                    </p>
                  </div>
                )}

                {!showDeleteForm ? (
                  <div>
                    <button
                      type="button"
                      onClick={() => {
                        setShowDeleteForm(true);
                        setDeleteErrorKey(null);
                        setDeleteDebugError(null);
                      }}
                      className="min-h-11 rounded-md border border-error bg-card px-4 py-2.5 text-sm font-semibold text-error transition-colors hover:bg-error-soft"
                    >
                      {tPrivacy('deleteButton')}
                    </button>
                  </div>
                ) : (
                  <form
                    onSubmit={handleDeleteAccount}
                    className="space-y-5 rounded-lg border border-error/40 bg-card p-5"
                    noValidate
                  >
                    {deleteErrorKey && (
                      <div
                        role="alert"
                        className="space-y-1 border-l-2 border-error bg-error-soft px-4 py-3 text-sm text-error"
                      >
                        <p>{tPrivacy(`errors.${deleteErrorKey}`)}</p>
                        {deleteDebugError && (
                          <p className="font-mono text-xs opacity-80">
                            {deleteDebugError}
                          </p>
                        )}
                      </div>
                    )}

                    {(role === 'owner' || role === 'admin') && (
                      <label
                        htmlFor="delete-admin-ack"
                        className="flex cursor-pointer items-start gap-3 text-sm leading-relaxed text-error"
                      >
                        <input
                          id="delete-admin-ack"
                          type="checkbox"
                          checked={adminAcknowledged}
                          onChange={(e) => {
                            setAdminAcknowledged(e.target.checked);
                            if (deleteErrorKey === 'adminAckRequired' && e.target.checked) {
                              setDeleteErrorKey(null);
                            }
                          }}
                          className="mt-1 h-4 w-4 shrink-0 rounded-xs border-error accent-error"
                        />
                        <span>
                          {role === 'owner'
                            ? tPrivacy('ownerAcknowledgeLabel')
                            : tPrivacy('adminAcknowledgeLabel')}
                        </span>
                      </label>
                    )}

                    <div className="space-y-1.5">
                      <label
                        htmlFor="delete-confirm-text"
                        className="block text-sm font-medium text-text"
                      >
                        {tPrivacy('confirmLabel')}
                      </label>
                      <input
                        id="delete-confirm-text"
                        type="text"
                        autoComplete="off"
                        spellCheck={false}
                        value={deleteConfirmText}
                        onChange={(e) => setDeleteConfirmText(e.target.value)}
                        placeholder={tPrivacy('confirmPlaceholder')}
                        className="block min-h-11 w-full rounded-md border border-border bg-bg px-3.5 py-2.5 text-base text-text placeholder:text-muted/70 focus:border-error focus:outline-none sm:text-sm"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="delete-password"
                        className="block text-sm font-medium text-text"
                      >
                        {tPrivacy('passwordLabel')}
                      </label>
                      <div className="relative">
                        <input
                          id="delete-password"
                          type={showDeletePassword ? 'text' : 'password'}
                          autoComplete="current-password"
                          value={deletePassword}
                          onChange={(e) => setDeletePassword(e.target.value)}
                          placeholder={tPrivacy('passwordPlaceholder')}
                          className="block min-h-11 w-full rounded-md border border-border bg-bg py-2.5 pl-3.5 pr-11 text-base text-text placeholder:text-muted/70 focus:border-error focus:outline-none sm:text-sm"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setShowDeletePassword((prev) => !prev)
                          }
                          aria-label={
                            showDeletePassword
                              ? tCommon('hidePassword')
                              : tCommon('showPassword')
                          }
                          className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-muted transition-colors hover:text-text"
                        >
                          {showDeletePassword ? (
                            <EyeOff className="h-4 w-4" aria-hidden="true" />
                          ) : (
                            <Eye className="h-4 w-4" aria-hidden="true" />
                          )}
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      <button
                        type="submit"
                        disabled={
                          isDeletingAccount ||
                          deleteConfirmText.trim() !== 'DELETE' ||
                          !deletePassword ||
                          ((role === 'owner' || role === 'admin') &&
                            !adminAcknowledged)
                        }
                        className="min-h-11 rounded-md bg-error px-5 py-2.5 text-sm font-semibold text-on-accent transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {isDeletingAccount
                          ? tPrivacy('deleting')
                          : tPrivacy('confirmSubmit')}
                      </button>

                      <button
                        type="button"
                        disabled={isDeletingAccount}
                        onClick={() => {
                          setShowDeleteForm(false);
                          setDeleteConfirmText('');
                          setDeletePassword('');
                          setAdminAcknowledged(false);
                          setDeleteErrorKey(null);
                          setDeleteDebugError(null);
                        }}
                        className="min-h-11 rounded-md border border-border bg-bg px-4 py-2.5 text-sm font-medium text-muted transition-colors hover:text-text disabled:opacity-50"
                      >
                        {tPrivacy('cancelDelete')}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
