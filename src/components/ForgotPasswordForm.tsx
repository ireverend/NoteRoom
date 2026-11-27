'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { Eye, EyeOff } from 'lucide-react';
import {
  completePasswordResetAction,
  requestPasswordResetAction,
  type AuthErrorKey,
} from '@/app/actions/auth';
import { BackButton } from '@/components/BackButton';
import {
  isValidEmailFormat,
  isValidOtpCode,
  MIN_PASSWORD_LENGTH,
} from '@/lib/validation';

export function ForgotPasswordForm() {
  const tAuth = useTranslations('auth');
  const tForgot = useTranslations('auth.forgotPassword');
  const tErrors = useTranslations('auth.errors');
  const tCommon = useTranslations('common');
  const router = useRouter();

  const [step, setStep] = useState<'email' | 'verify'>('email');
  const [email, setEmail] = useState('');
  const [submittedEmail, setSubmittedEmail] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [errorKey, setErrorKey] = useState<AuthErrorKey | null>(null);
  const [debugMessage, setDebugMessage] = useState<string | null>(null);
  const [resendSuccess, setResendSuccess] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  const [isSending, startSendTransition] = useTransition();
  const [isResetting, startResetTransition] = useTransition();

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

  function handleRequestCode(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorKey(null);
    setDebugMessage(null);
    setResendSuccess(false);

    if (!isValidEmailFormat(email)) {
      setErrorKey('invalidEmail');
      return;
    }

    startSendTransition(async () => {
      const result = await requestPasswordResetAction(email);
      if (!result.ok || !result.email) {
        setErrorKey(result.errorKey ?? 'generic');
        return;
      }

      setSubmittedEmail(result.email);
      setStep('verify');
      setCooldown(60);
    });
  }

  function handleResend() {
    if (cooldown > 0) return;
    setErrorKey(null);
    setDebugMessage(null);
    setResendSuccess(false);

    startSendTransition(async () => {
      const result = await requestPasswordResetAction(submittedEmail || email);
      if (!result.ok) {
        setErrorKey(result.errorKey ?? 'generic');
        return;
      }
      setResendSuccess(true);
      setCooldown(60);
    });
  }

  function handleCompleteReset(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorKey(null);
    setDebugMessage(null);
    setResendSuccess(false);

    if (!isValidOtpCode(code)) {
      setErrorKey('otpMustBeSixDigits');
      return;
    }

    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      setErrorKey('passwordTooShort');
      return;
    }

    if (newPassword !== confirmPassword) {
      setErrorKey('passwordsDoNotMatch');
      return;
    }

    startResetTransition(async () => {
      const result = await completePasswordResetAction({
        email: submittedEmail || email,
        code,
        newPassword,
        confirmPassword,
      });

      if (!result.ok) {
        setErrorKey(result.errorKey ?? 'generic');
        setDebugMessage(result.debugMessage ?? null);
        return;
      }

      router.push('/login?reset=1');
      router.refresh();
    });
  }

  return (
    <div className="mx-auto my-auto w-full max-w-md py-4">
      <div className="mb-6">
        <BackButton
          fallbackHref="/login"
          onBack={
            step === 'verify'
              ? () => {
                  setStep('email');
                  setCode('');
                  setNewPassword('');
                  setConfirmPassword('');
                  setErrorKey(null);
                  setDebugMessage(null);
                  setResendSuccess(false);
                }
              : undefined
          }
        />
      </div>

      <div className="mb-8 space-y-2">
        <h1 className="text-3xl font-normal tracking-tight text-text">
          {step === 'email' ? tForgot('title') : tForgot('verifyTitle')}
        </h1>
        <p className="text-sm leading-relaxed text-muted">
          {step === 'email'
            ? tForgot('subtitle')
            : tForgot('verifySubtitle', { email: submittedEmail })}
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
          {tForgot('resendSuccess')}
        </div>
      )}

      {step === 'email' ? (
        <form onSubmit={handleRequestCode} className="space-y-5" noValidate>
          <div className="space-y-1.5">
            <label
              htmlFor="forgot-email"
              className="block text-sm font-medium text-text"
            >
              {tAuth('emailLabel')}
            </label>
            <input
              id="forgot-email"
              name="email"
              type="email"
              autoComplete="email"
              required
              autoFocus
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={tAuth('emailPlaceholder')}
              className="block min-h-11 w-full rounded-md border border-border bg-card px-3.5 py-2.5 text-base text-text placeholder:text-muted/70 focus:border-accent focus:outline-none sm:text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={isSending}
            className="mt-2 flex min-h-11 w-full items-center justify-center rounded-md bg-accent px-4 py-2.5 text-sm font-semibold text-on-accent transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSending ? tForgot('sendingCode') : tForgot('sendCode')}
          </button>
        </form>
      ) : (
        <form onSubmit={handleCompleteReset} className="space-y-5" noValidate>
          <div className="space-y-1.5">
            <label
              htmlFor="reset-code"
              className="block text-sm font-medium text-text"
            >
              {tForgot('codeLabel')}
            </label>
            <input
              id="reset-code"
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
              placeholder={tForgot('codePlaceholder')}
              className="block min-h-12 w-full rounded-md border border-border bg-card px-4 py-3 text-center font-mono text-2xl font-semibold tracking-[0.45em] text-text placeholder:tracking-[0.45em] placeholder:text-muted/40 focus:border-accent focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="reset-new-password"
              className="block text-sm font-medium text-text"
            >
              {tForgot('newPasswordLabel')}
            </label>
            <div className="relative">
              <input
                id="reset-new-password"
                name="newPassword"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                required
                minLength={MIN_PASSWORD_LENGTH}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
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
              htmlFor="reset-confirm-password"
              className="block text-sm font-medium text-text"
            >
              {tForgot('confirmPasswordLabel')}
            </label>
            <input
              id="reset-confirm-password"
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

          <button
            type="submit"
            disabled={isResetting || code.length !== 6}
            className="mt-2 flex min-h-11 w-full items-center justify-center rounded-md bg-accent px-4 py-2.5 text-sm font-semibold text-on-accent transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isResetting ? tForgot('resetting') : tForgot('submit')}
          </button>

          <div className="space-y-3 border-t border-border pt-6">
            <p className="text-xs leading-relaxed text-muted">
              {tForgot('didNotReceive')}
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleResend}
                disabled={isSending || cooldown > 0}
                className="inline-flex min-h-10 items-center justify-center rounded-md border border-border bg-card px-4 text-sm font-medium text-text transition-colors hover:border-accent/60 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isSending
                  ? tForgot('resending')
                  : cooldown > 0
                    ? tForgot('resendCountdown', { seconds: cooldown })
                    : tForgot('resend')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setStep('email');
                  setCode('');
                  setNewPassword('');
                  setConfirmPassword('');
                  setErrorKey(null);
                  setDebugMessage(null);
                  setResendSuccess(false);
                }}
                className="text-xs font-medium text-accent underline-offset-4 hover:underline"
              >
                {tForgot('changeEmail')}
              </button>
            </div>
          </div>
        </form>
      )}

      <p className="mt-8 border-t border-border pt-6 text-sm text-muted">
        <Link
          href="/login"
          className="font-semibold text-accent underline-offset-4 hover:underline"
        >
          {tForgot('backToLogin')}
        </Link>
      </p>
    </div>
  );
}
