'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import {
  resendCodeAction,
  verifyCodeAction,
  type AuthErrorKey,
} from '@/app/actions/auth';
import { isValidEmailFormat, isValidOtpCode } from '@/lib/validation';
import { BackButton } from '@/components/BackButton';
import { useFont } from '@/components/FontProvider';
import { useTheme } from '@/components/ThemeProvider';

export function VerifyCodeForm({ initialEmail }: { initialEmail: string }) {
  const tAuth = useTranslations('auth');
  const tVerify = useTranslations('auth.verify');
  const tErrors = useTranslations('auth.errors');
  const router = useRouter();
  const { setTheme } = useTheme();
  const { setFont } = useFont();

  const [email, setEmail] = useState(initialEmail);
  const [code, setCode] = useState('');
  const [errorKey, setErrorKey] = useState<AuthErrorKey | null>(null);
  const [debugMessage, setDebugMessage] = useState<string | null>(null);
  const [resendSuccess, setResendSuccess] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [isVerifying, startVerifyTransition] = useTransition();
  const [isResending, startResendTransition] = useTransition();

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  function handleCodeChange(value: string) {
    const digitsOnly = value.replace(/\D/g, '').slice(0, 6);
    setCode(digitsOnly);
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorKey(null);
    setDebugMessage(null);
    setResendSuccess(false);

    if (!isValidEmailFormat(email)) {
      setErrorKey('invalidEmail');
      return;
    }

    if (!isValidOtpCode(code)) {
      setErrorKey('otpMustBeSixDigits');
      return;
    }

    startVerifyTransition(async () => {
      const result = await verifyCodeAction({ email, code });

      if (!result.ok) {
        setErrorKey(result.errorKey ?? 'generic');
        setDebugMessage(result.debugMessage ?? null);
        return;
      }

      if (result.theme) {
        void setTheme(result.theme);
      }
      if (result.font) {
        void setFont(result.font);
      }

      router.push(result.onboardingDone === false ? '/onboarding' : '/');
      router.refresh();
    });
  }

  function handleResend() {
    setErrorKey(null);
    setDebugMessage(null);
    setResendSuccess(false);

    if (!isValidEmailFormat(email)) {
      setErrorKey('invalidEmail');
      return;
    }

    startResendTransition(async () => {
      const result = await resendCodeAction(email);
      if (!result.ok) {
        setErrorKey(result.errorKey ?? 'generic');
        setDebugMessage(result.debugMessage ?? null);
        return;
      }
      setResendSuccess(true);
      setCooldown(60);
    });
  }

  const hasInitialEmail = initialEmail.trim().length > 0;

  return (
    <div className="mx-auto my-auto w-full max-w-md py-4">
      <div className="mb-6">
        <BackButton fallbackHref="/signup" />
      </div>

      <div className="mb-8 space-y-2">
        <h1 className="text-3xl font-normal tracking-tight text-text">
          {tVerify('title')}
        </h1>
        <p className="text-sm leading-relaxed text-muted">
          {hasInitialEmail
            ? tVerify('subtitleWithEmail', { email: initialEmail })
            : tVerify('subtitleNoEmail')}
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

      {resendSuccess && (
        <div
          role="status"
          className="mb-6 border-l-2 border-accent bg-soft-accent px-4 py-3 text-sm text-text"
        >
          {tVerify('resendSuccess')}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-5" noValidate>
        {!hasInitialEmail && (
          <div className="space-y-1.5">
            <label
              htmlFor="verify-email"
              className="block text-sm font-medium text-text"
            >
              {tAuth('emailLabel')}
            </label>
            <input
              id="verify-email"
              name="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={tAuth('emailPlaceholder')}
              className="block min-h-11 w-full rounded-md border border-border bg-card px-3.5 py-2.5 text-base text-text placeholder:text-muted/70 focus:border-accent focus:outline-none sm:text-sm"
            />
          </div>
        )}

        <div className="space-y-1.5">
          <label
            htmlFor="verify-code"
            className="block text-sm font-medium text-text"
          >
            {tVerify('codeLabel')}
          </label>
          <input
            id="verify-code"
            name="code"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6}"
            maxLength={6}
            required
            autoFocus
            value={code}
            onChange={(e) => handleCodeChange(e.target.value)}
            placeholder={tVerify('codePlaceholder')}
            className="block min-h-12 w-full rounded-md border border-border bg-card px-4 py-3 text-center font-mono text-2xl font-semibold tracking-[0.45em] text-text placeholder:tracking-[0.45em] placeholder:text-muted/40 focus:border-accent focus:outline-none"
          />
        </div>

        <button
          type="submit"
          disabled={isVerifying || code.length !== 6}
          className="mt-2 flex min-h-11 w-full items-center justify-center rounded-md bg-accent px-4 py-2.5 text-sm font-semibold text-on-accent transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isVerifying ? tVerify('verifying') : tVerify('submit')}
        </button>
      </form>

      <div className="mt-8 space-y-4 border-t border-border pt-6">
        <p className="text-xs leading-relaxed text-muted">
          {tVerify('didNotReceive')}
        </p>

        <button
          type="button"
          onClick={handleResend}
          disabled={isResending || cooldown > 0}
          className="inline-flex min-h-10 items-center justify-center rounded-md border border-border bg-card px-4 text-sm font-medium text-text transition-colors hover:border-accent/60 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isResending
            ? tVerify('resending')
            : cooldown > 0
              ? tVerify('resendCountdown', { seconds: cooldown })
              : tVerify('resend')}
        </button>

        <div className="flex items-center gap-4 pt-1 text-xs">
          <Link
            href="/signup"
            className="font-medium text-accent underline-offset-4 hover:underline"
          >
            {tVerify('backToSignup')}
          </Link>
          <span className="text-border" aria-hidden="true">
            |
          </span>
          <Link
            href="/login"
            className="font-medium text-muted underline-offset-4 hover:text-text hover:underline"
          >
            {tVerify('backToLogin')}
          </Link>
        </div>
      </div>
    </div>
  );
}
