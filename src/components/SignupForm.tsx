'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { Eye, EyeOff } from 'lucide-react';
import { signUpAction, type AuthErrorKey } from '@/app/actions/auth';
import { isAllowedStudentEmail, MIN_PASSWORD_LENGTH } from '@/lib/validation';

export function SignupForm() {
  const tAuth = useTranslations('auth');
  const tSignup = useTranslations('auth.signup');
  const tErrors = useTranslations('auth.errors');
  const tCommon = useTranslations('common');
  const router = useRouter();

  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorKey, setErrorKey] = useState<AuthErrorKey | null>(null);
  const [debugMessage, setDebugMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorKey(null);
    setDebugMessage(null);

    if (!isAllowedStudentEmail(email)) {
      setErrorKey('invalidEmailDomain');
      return;
    }

    if (password.length < MIN_PASSWORD_LENGTH) {
      setErrorKey('passwordTooShort');
      return;
    }

    if (password !== confirmPassword) {
      setErrorKey('passwordsDoNotMatch');
      return;
    }

    startTransition(async () => {
      const result = await signUpAction({
        email,
        password,
        confirmPassword,
        displayName,
      });

      if (!result.ok || !result.email) {
        setErrorKey(result.errorKey ?? 'generic');
        setDebugMessage(result.debugMessage ?? null);
        return;
      }

      router.push(`/verify?email=${encodeURIComponent(result.email)}`);
    });
  }

  return (
    <div className="mx-auto w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-8">
      <div className="mb-6 space-y-1.5">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
          {tSignup('title')}
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          {tSignup('subtitle')}
        </p>
      </div>

      {errorKey && (
        <div
          role="alert"
          className="mb-5 space-y-1 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/70 dark:bg-red-950/50 dark:text-red-200"
        >
          <p>{tErrors(errorKey)}</p>
          {debugMessage && (
            <p className="font-mono text-xs opacity-80">{debugMessage}</p>
          )}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div className="space-y-1.5">
          <label
            htmlFor="signup-display-name"
            className="block text-sm font-medium text-slate-800 dark:text-slate-200"
          >
            {tAuth('displayNameLabel')}
          </label>
          <input
            id="signup-display-name"
            name="displayName"
            type="text"
            autoComplete="name"
            maxLength={80}
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder={tAuth('displayNamePlaceholder')}
            className="block w-full min-h-11 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 sm:text-sm"
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="signup-email"
            className="block text-sm font-medium text-slate-800 dark:text-slate-200"
          >
            {tAuth('emailLabel')}
          </label>
          <input
            id="signup-email"
            name="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={tAuth('emailPlaceholder')}
            className="block w-full min-h-11 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 sm:text-sm"
          />
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {tAuth('emailHint')}
          </p>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="signup-password"
            className="block text-sm font-medium text-slate-800 dark:text-slate-200"
          >
            {tAuth('passwordLabel')}
          </label>
          <div className="relative">
            <input
              id="signup-password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              required
              minLength={MIN_PASSWORD_LENGTH}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={tAuth('passwordPlaceholder')}
              className="block w-full min-h-11 rounded-xl border border-slate-300 bg-white py-2.5 pl-3.5 pr-11 text-base text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 sm:text-sm"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={
                showPassword
                  ? tCommon('hidePassword')
                  : tCommon('showPassword')
              }
              className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
            >
              {showPassword ? (
                <EyeOff className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Eye className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="signup-confirm-password"
            className="block text-sm font-medium text-slate-800 dark:text-slate-200"
          >
            {tAuth('confirmPasswordLabel')}
          </label>
          <input
            id="signup-confirm-password"
            name="confirmPassword"
            type={showPassword ? 'text' : 'password'}
            autoComplete="new-password"
            required
            minLength={MIN_PASSWORD_LENGTH}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder={tAuth('confirmPasswordPlaceholder')}
            className="block w-full min-h-11 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 sm:text-sm"
          />
        </div>

        <button
          type="submit"
          disabled={isPending}
          className="mt-2 flex w-full min-h-11 items-center justify-center rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-indigo-500 dark:hover:bg-indigo-400"
        >
          {isPending ? tSignup('submitting') : tSignup('submit')}
        </button>
      </form>

      <p className="mt-6 text-center text-sm text-slate-600 dark:text-slate-400">
        {tSignup('hasAccount')}{' '}
        <Link
          href="/login"
          className="font-semibold text-indigo-600 hover:text-indigo-500 dark:text-indigo-400 dark:hover:text-indigo-300"
        >
          {tSignup('logIn')}
        </Link>
      </p>
    </div>
  );
}
