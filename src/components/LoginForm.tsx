'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { Eye, EyeOff } from 'lucide-react';
import { logInAction, type AuthErrorKey } from '@/app/actions/auth';
import { formatAllowedDomains, isValidEmailFormat } from '@/lib/validation';
import { useFont } from '@/components/FontProvider';
import { useTheme } from '@/components/ThemeProvider';

export function LoginForm() {
  const tAuth = useTranslations('auth');
  const tLogin = useTranslations('auth.login');
  const tErrors = useTranslations('auth.errors');
  const tCommon = useTranslations('common');
  const router = useRouter();
  const { setTheme } = useTheme();
  const { setFont } = useFont();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorKey, setErrorKey] = useState<AuthErrorKey | null>(null);
  const [allowedDomains, setAllowedDomains] = useState<string[]>([]);
  const [debugMessage, setDebugMessage] = useState<string | null>(null);
  const [unconfirmedEmail, setUnconfirmedEmail] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorKey(null);
    setAllowedDomains([]);
    setDebugMessage(null);
    setUnconfirmedEmail(null);

    if (!isValidEmailFormat(email)) {
      setErrorKey('invalidEmail');
      return;
    }

    startTransition(async () => {
      const result = await logInAction({ email, password });

      if (!result.ok) {
        setErrorKey(result.errorKey ?? 'generic');
        setAllowedDomains(result.allowedDomains ?? []);
        setDebugMessage(result.debugMessage ?? null);
        if (result.unconfirmedEmail) {
          setUnconfirmedEmail(result.unconfirmedEmail);
        }
        return;
      }

      if (result.theme) {
        void setTheme(result.theme);
      }
      if (result.font) {
        void setFont(result.font);
      }

      router.push('/');
      router.refresh();
    });
  }

  const formattedDomains = formatAllowedDomains(allowedDomains);
  const errorText = errorKey
    ? errorKey === 'domainNotAllowed' && formattedDomains
      ? tErrors('domainNotAllowedWithList', { domains: formattedDomains })
      : tErrors(errorKey)
    : null;

  return (
    <div className="mx-auto my-auto w-full max-w-md py-4">
      <div className="mb-8 space-y-2">
        <h1 className="text-3xl font-normal tracking-tight text-text">
          {tLogin('title')}
        </h1>
        <p className="text-sm leading-relaxed text-muted">
          {tLogin('subtitle')}
        </p>
      </div>

      {errorText && (
        <div
          role="alert"
          className="mb-6 space-y-1 border-l-2 border-error bg-error-soft px-4 py-3 text-sm text-error"
        >
          <p>{errorText}</p>
          {debugMessage && (
            <p className="font-mono text-xs opacity-80">{debugMessage}</p>
          )}
          {unconfirmedEmail && (
            <div className="pt-1.5">
              <Link
                href={`/verify?email=${encodeURIComponent(unconfirmedEmail)}`}
                className="font-semibold underline underline-offset-4 hover:opacity-80"
              >
                {tLogin('goToVerify')}
              </Link>
            </div>
          )}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-5" noValidate>
        <div className="space-y-1.5">
          <label
            htmlFor="login-email"
            className="block text-sm font-medium text-text"
          >
            {tAuth('emailLabel')}
          </label>
          <input
            id="login-email"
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
            htmlFor="login-password"
            className="block text-sm font-medium text-text"
          >
            {tAuth('passwordLabel')}
          </label>
          <div className="relative">
            <input
              id="login-password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              required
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

        <button
          type="submit"
          disabled={isPending}
          className="mt-2 flex min-h-11 w-full items-center justify-center rounded-md bg-accent px-4 py-2.5 text-sm font-semibold text-on-accent transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isPending ? tLogin('submitting') : tLogin('submit')}
        </button>
      </form>

      <p className="mt-8 border-t border-border pt-6 text-sm text-muted">
        {tLogin('noAccount')}{' '}
        <Link
          href="/signup"
          className="font-semibold text-accent underline-offset-4 hover:underline"
        >
          {tLogin('createAccount')}
        </Link>
      </p>
    </div>
  );
}
