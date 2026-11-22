'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { KeyRound } from 'lucide-react';
import {
  resendCodeAction,
  verifyCodeAction,
  type AuthErrorKey,
} from '@/app/actions/auth';
import { isAllowedStudentEmail, isValidOtpCode } from '@/lib/validation';
import { useTheme } from '@/components/ThemeProvider';

export function VerifyCodeForm({ initialEmail }: { initialEmail: string }) {
  const tAuth = useTranslations('auth');
  const tVerify = useTranslations('auth.verify');
  const tErrors = useTranslations('auth.errors');
  const router = useRouter();
  const { setTheme } = useTheme();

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

    if (!isAllowedStudentEmail(email)) {
      setErrorKey('invalidEmailDomain');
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
        setTheme(result.theme);
      }

      router.push('/');
      router.refresh();
    });
  }

  function handleResend() {
    setErrorKey(null);
    setDebugMessage(null);
    setResendSuccess(false);

    if (!isAllowedStudentEmail(email)) {
      setErrorKey('invalidEmailDomain');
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
    <div className="mx-auto w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-8">
      <div className="mb-6 space-y-2">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
          <KeyRound className="h-5 w-5" aria-hidden="true" />
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
          {tVerify('title')}
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          {hasInitialEmail
            ? tVerify('subtitleWithEmail', { email: initialEmail })
            : tVerify('subtitleNoEmail')}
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

      {resendSuccess && (
        <div
          role="status"
          className="mb-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-900/70 dark:bg-emerald-950/50 dark:text-emerald-200"
        >
          {tVerify('resendSuccess')}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {!hasInitialEmail && (
          <div className="space-y-1.5">
            <label
              htmlFor="verify-email"
              className="block text-sm font-medium text-slate-800 dark:text-slate-200"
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
              className="block w-full min-h-11 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 sm:text-sm"
            />
          </div>
        )}

        <div className="space-y-1.5">
          <label
            htmlFor="verify-code"
            className="block text-sm font-medium text-slate-800 dark:text-slate-200"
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
            className="block w-full min-h-12 rounded-xl border border-slate-300 bg-white px-4 py-3 text-center font-mono text-2xl font-semibold tracking-[0.45em] text-slate-900 placeholder:tracking-[0.45em] placeholder:text-slate-300 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-700"
          />
        </div>

        <button
          type="submit"
          disabled={isVerifying || code.length !== 6}
          className="mt-2 flex w-full min-h-11 items-center justify-center rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-indigo-500 dark:hover:bg-indigo-400"
        >
          {isVerifying ? tVerify('verifying') : tVerify('submit')}
        </button>
      </form>

      <div className="mt-6 space-y-3 border-t border-slate-200 pt-5 text-center dark:border-slate-800">
        <p className="text-xs text-slate-600 dark:text-slate-400">
          {tVerify('didNotReceive')}
        </p>

        <button
          type="button"
          onClick={handleResend}
          disabled={isResending || cooldown > 0}
          className="inline-flex min-h-10 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          {isResending
            ? tVerify('resending')
            : cooldown > 0
              ? tVerify('resendCountdown', { seconds: cooldown })
              : tVerify('resend')}
        </button>

        <div className="flex items-center justify-center gap-4 pt-1 text-xs">
          <Link
            href="/signup"
            className="font-medium text-indigo-600 hover:text-indigo-500 dark:text-indigo-400"
          >
            {tVerify('backToSignup')}
          </Link>
          <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
            •
          </span>
          <Link
            href="/login"
            className="font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
          >
            {tVerify('backToLogin')}
          </Link>
        </div>
      </div>
    </div>
  );
}
