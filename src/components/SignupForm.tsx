'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { Eye, EyeOff } from 'lucide-react';
import { signUpAction, type AuthErrorKey } from '@/app/actions/auth';
import { BackButton } from '@/components/BackButton';
import { isValidEmailFormat, MIN_PASSWORD_LENGTH } from '@/lib/validation';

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
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [errorKey, setErrorKey] = useState<AuthErrorKey | null>(null);
  const [debugMessage, setDebugMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorKey(null);
    setDebugMessage(null);

    if (!isValidEmailFormat(email)) {
      setErrorKey('invalidEmail');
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

    if (!acceptedTerms) {
      setErrorKey('termsRequired');
      return;
    }

    startTransition(async () => {
      const result = await signUpAction({
        email,
        password,
        confirmPassword,
        displayName,
        acceptedTerms,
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
    <div className="mx-auto my-auto w-full max-w-md py-4">
      <div className="mb-6">
        <BackButton fallbackHref="/login" />
      </div>

      <div className="mb-8 space-y-2">
        <h1 className="text-3xl font-normal tracking-tight text-text">
          {tSignup('title')}
        </h1>
        <p className="text-sm leading-relaxed text-muted">
          {tSignup('subtitle')}
        </p>
      </div>

      {errorKey && (
        <div
          role="alert"
          className="mb-6 space-y-1 border-l-2 border-error bg-error-soft px-4 py-3 text-sm text-error"
        >
          <p>{tErrors(errorKey)}</p>
          {debugMessage && (
            <p className="font-mono text-xs opacity-80">{debugMessage}</p>
          )}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-5" noValidate>
        <div className="space-y-1.5">
          <label
            htmlFor="signup-display-name"
            className="block text-sm font-medium text-text"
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
            className="block min-h-11 w-full rounded-md border border-border bg-card px-3.5 py-2.5 text-base text-text placeholder:text-muted/70 focus:border-accent focus:outline-none sm:text-sm"
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="signup-email"
            className="block text-sm font-medium text-text"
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
            className="block min-h-11 w-full rounded-md border border-border bg-card px-3.5 py-2.5 text-base text-text placeholder:text-muted/70 focus:border-accent focus:outline-none sm:text-sm"
          />
          <p className="text-xs text-muted">{tAuth('emailHint')}</p>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="signup-password"
            className="block text-sm font-medium text-text"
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
              className="block min-h-11 w-full rounded-md border border-border bg-card py-2.5 pl-3.5 pr-11 text-base text-text placeholder:text-muted/70 focus:border-accent focus:outline-none sm:text-sm"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={
                showPassword
                  ? tCommon('hidePassword')
                  : tCommon('showPassword')
              }
              className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-muted transition-colors hover:text-text"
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
            className="block text-sm font-medium text-text"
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
            className="block min-h-11 w-full rounded-md border border-border bg-card px-3.5 py-2.5 text-base text-text placeholder:text-muted/70 focus:border-accent focus:outline-none sm:text-sm"
          />
        </div>

        <label
          htmlFor="signup-accept-terms"
          className="flex cursor-pointer items-start gap-3 pt-1 text-sm leading-relaxed text-text"
        >
          <input
            id="signup-accept-terms"
            name="acceptedTerms"
            type="checkbox"
            required
            checked={acceptedTerms}
            onChange={(e) => {
              setAcceptedTerms(e.target.checked);
              if (errorKey === 'termsRequired' && e.target.checked) {
                setErrorKey(null);
              }
            }}
            className="mt-1 h-4 w-4 shrink-0 rounded-xs border-border accent-accent"
          />
          <span>
            {tSignup.rich('termsAgree', {
              privacy: (chunks) => (
                <Link
                  href="/privacy"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-accent underline underline-offset-4 hover:opacity-80"
                >
                  {chunks}
                </Link>
              ),
              terms: (chunks) => (
                <Link
                  href="/terms"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-accent underline underline-offset-4 hover:opacity-80"
                >
                  {chunks}
                </Link>
              ),
            })}
          </span>
        </label>

        <button
          type="submit"
          disabled={isPending}
          className="mt-2 flex min-h-11 w-full items-center justify-center rounded-md bg-accent px-4 py-2.5 text-sm font-semibold text-on-accent transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isPending ? tSignup('submitting') : tSignup('submit')}
        </button>
      </form>

      <p className="mt-8 border-t border-border pt-6 text-sm text-muted">
        {tSignup('hasAccount')}{' '}
        <Link
          href="/login"
          className="font-semibold text-accent underline-offset-4 hover:underline"
        >
          {tSignup('logIn')}
        </Link>
      </p>
    </div>
  );
}
