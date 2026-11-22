'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import {
  isEmailAllowedForDomains,
  isValidEmailFormat,
  isValidOtpCode,
  MIN_PASSWORD_LENGTH,
  normalizeEmail,
} from '@/lib/validation';
import {
  DEFAULT_LOCALE,
  isValidLocale,
  LOCALE_COOKIE_NAME,
  type Locale,
} from '@/i18n/config';
import {
  DEFAULT_FONT,
  FONT_COOKIE_NAME,
  isValidFont,
  isValidTheme,
  THEME_COOKIE_NAME,
  type FontPreference,
  type ThemePreference,
} from '@/lib/types';

export type AuthErrorKey =
  | 'supabaseNotConfigured'
  | 'invalidEmail'
  | 'domainNotAllowed'
  | 'passwordTooShort'
  | 'passwordsDoNotMatch'
  | 'invalidCredentials'
  | 'emailNotConfirmed'
  | 'invalidOtp'
  | 'otpMustBeSixDigits'
  | 'userAlreadyExists'
  | 'rateLimited'
  | 'emailSendFailed'
  | 'databaseRejected'
  | 'generic';

export interface SignUpResult {
  ok: boolean;
  email?: string;
  errorKey?: AuthErrorKey;
  allowedDomains?: string[];
  debugMessage?: string;
}

export interface VerifyResult {
  ok: boolean;
  theme?: ThemePreference;
  font?: FontPreference;
  errorKey?: AuthErrorKey;
  allowedDomains?: string[];
  debugMessage?: string;
}

export interface ResendResult {
  ok: boolean;
  errorKey?: AuthErrorKey;
  allowedDomains?: string[];
  debugMessage?: string;
}

export interface LogInResult {
  ok: boolean;
  theme?: ThemePreference;
  font?: FontPreference;
  unconfirmedEmail?: string;
  errorKey?: AuthErrorKey;
  allowedDomains?: string[];
  debugMessage?: string;
}

const COOKIE_MAX_AGE = 60 * 60 * 24 * 365;
const IS_DEV = process.env.NODE_ENV === 'development';

function formatDebugError(error: {
  message?: string;
  code?: string;
  status?: number;
}): string | undefined {
  if (!IS_DEV) return undefined;
  const parts = [
    error.status ? `HTTP ${error.status}` : null,
    error.code ? `[${error.code}]` : null,
    error.message ?? null,
  ].filter(Boolean);
  return parts.join(' ');
}

function mapSupabaseAuthError(message: string, code?: string): AuthErrorKey {
  const lower = message.toLowerCase();
  const lowerCode = (code ?? '').toLowerCase();

  if (
    lower.includes('allowed domains') ||
    lower.includes('stu.aydin.edu.tr') ||
    lower.includes('check_violation')
  ) {
    return 'domainNotAllowed';
  }
  if (lower.includes('database error saving new user')) {
    return 'databaseRejected';
  }
  if (
    lower.includes('error sending confirmation') ||
    lower.includes('error sending email') ||
    lower.includes('error sending magic link')
  ) {
    return 'emailSendFailed';
  }
  if (
    lower.includes('email not confirmed') ||
    lowerCode === 'email_not_confirmed'
  ) {
    return 'emailNotConfirmed';
  }
  if (
    lower.includes('invalid login credentials') ||
    lower.includes('invalid credentials') ||
    lowerCode === 'invalid_credentials'
  ) {
    return 'invalidCredentials';
  }
  if (
    lower.includes('already registered') ||
    lower.includes('already exists') ||
    lower.includes('user already') ||
    lowerCode === 'user_already_exists'
  ) {
    return 'userAlreadyExists';
  }
  if (
    lower.includes('token') ||
    lower.includes('otp') ||
    lower.includes('expired') ||
    lowerCode === 'otp_expired'
  ) {
    return 'invalidOtp';
  }
  if (
    lower.includes('rate limit') ||
    lower.includes('too many') ||
    lower.includes('security purposes') ||
    lowerCode.includes('rate_limit')
  ) {
    return 'rateLimited';
  }
  if (lower.includes('valid email') || lower.includes('invalid email')) {
    return 'invalidEmail';
  }

  return 'generic';
}

async function fetchAllowedEmailDomains(): Promise<string[]> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc('get_allowed_email_domains');
    if (error || !Array.isArray(data)) {
      return [];
    }
    return data.filter((item): item is string => typeof item === 'string');
  } catch {
    return [];
  }
}

async function syncCookiesFromProfile(): Promise<{
  theme?: ThemePreference;
  font?: FontPreference;
}> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return {};

  const { data: profile } = await supabase
    .from('profiles')
    .select('preferred_language, theme, font')
    .eq('id', user.id)
    .maybeSingle();

  if (!profile) return {};

  const cookieStore = await cookies();
  let theme: ThemePreference | undefined;
  let font: FontPreference | undefined;

  if (isValidLocale(profile.preferred_language)) {
    cookieStore.set(LOCALE_COOKIE_NAME, profile.preferred_language, {
      path: '/',
      maxAge: COOKIE_MAX_AGE,
      sameSite: 'lax',
    });
  }

  if (isValidTheme(profile.theme)) {
    cookieStore.set(THEME_COOKIE_NAME, profile.theme, {
      path: '/',
      maxAge: COOKIE_MAX_AGE,
      sameSite: 'lax',
    });
    theme = profile.theme;
  }

  if (isValidFont(profile.font)) {
    cookieStore.set(FONT_COOKIE_NAME, profile.font, {
      path: '/',
      maxAge: COOKIE_MAX_AGE,
      sameSite: 'lax',
    });
    font = profile.font;
  }

  return { theme, font };
}

export async function signUpAction(input: {
  email: string;
  password: string;
  confirmPassword: string;
  displayName: string;
}): Promise<SignUpResult> {
  if (!isSupabaseConfigured()) {
    return { ok: false, errorKey: 'supabaseNotConfigured' };
  }

  const email = normalizeEmail(input.email);
  const displayName = input.displayName.trim();

  if (!isValidEmailFormat(email)) {
    return { ok: false, errorKey: 'invalidEmail' };
  }

  const allowedDomains = await fetchAllowedEmailDomains();
  if (!isEmailAllowedForDomains(email, allowedDomains)) {
    return { ok: false, errorKey: 'domainNotAllowed', allowedDomains };
  }

  if (input.password.length < MIN_PASSWORD_LENGTH) {
    return { ok: false, errorKey: 'passwordTooShort' };
  }

  if (input.password !== input.confirmPassword) {
    return { ok: false, errorKey: 'passwordsDoNotMatch' };
  }

  const cookieStore = await cookies();
  const localeCookie = cookieStore.get(LOCALE_COOKIE_NAME)?.value;
  const preferredLanguage: Locale = isValidLocale(localeCookie)
    ? localeCookie
    : DEFAULT_LOCALE;

  const themeCookie = cookieStore.get(THEME_COOKIE_NAME)?.value;
  const preferredTheme: ThemePreference = isValidTheme(themeCookie)
    ? themeCookie
    : 'system';

  const fontCookie = cookieStore.get(FONT_COOKIE_NAME)?.value;
  const preferredFont: FontPreference = isValidFont(fontCookie)
    ? fontCookie
    : DEFAULT_FONT;

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password: input.password,
    options: {
      data: {
        display_name: displayName,
        preferred_language: preferredLanguage,
        theme: preferredTheme,
        font: preferredFont,
      },
    },
  });

  if (error) {
    console.error('[NoteRoom auth:signUp]', {
      status: error.status,
      code: error.code,
      message: error.message,
    });
    return {
      ok: false,
      errorKey: mapSupabaseAuthError(error.message, error.code),
      allowedDomains: allowedDomains.length > 0 ? allowedDomains : undefined,
      debugMessage: formatDebugError(error),
    };
  }

  if (
    data.user &&
    Array.isArray(data.user.identities) &&
    data.user.identities.length === 0
  ) {
    return { ok: false, errorKey: 'userAlreadyExists' };
  }

  return { ok: true, email };
}

export async function verifyCodeAction(input: {
  email: string;
  code: string;
}): Promise<VerifyResult> {
  if (!isSupabaseConfigured()) {
    return { ok: false, errorKey: 'supabaseNotConfigured' };
  }

  const email = normalizeEmail(input.email);
  const code = input.code.trim();

  if (!isValidEmailFormat(email)) {
    return { ok: false, errorKey: 'invalidEmail' };
  }

  if (!isValidOtpCode(code)) {
    return { ok: false, errorKey: 'otpMustBeSixDigits' };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({
    email,
    token: code,
    type: 'signup',
  });

  if (error) {
    console.error('[NoteRoom auth:verifyOtp]', {
      status: error.status,
      code: error.code,
      message: error.message,
    });
    return {
      ok: false,
      errorKey: mapSupabaseAuthError(error.message, error.code),
      debugMessage: formatDebugError(error),
    };
  }

  const { theme, font } = await syncCookiesFromProfile();
  return { ok: true, theme, font };
}

export async function resendCodeAction(emailInput: string): Promise<ResendResult> {
  if (!isSupabaseConfigured()) {
    return { ok: false, errorKey: 'supabaseNotConfigured' };
  }

  const email = normalizeEmail(emailInput);

  if (!isValidEmailFormat(email)) {
    return { ok: false, errorKey: 'invalidEmail' };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.resend({
    type: 'signup',
    email,
  });

  if (error) {
    console.error('[NoteRoom auth:resend]', {
      status: error.status,
      code: error.code,
      message: error.message,
    });
    return {
      ok: false,
      errorKey: mapSupabaseAuthError(error.message, error.code),
      debugMessage: formatDebugError(error),
    };
  }

  return { ok: true };
}

export async function logInAction(input: {
  email: string;
  password: string;
}): Promise<LogInResult> {
  if (!isSupabaseConfigured()) {
    return { ok: false, errorKey: 'supabaseNotConfigured' };
  }

  const email = normalizeEmail(input.email);

  if (!isValidEmailFormat(email)) {
    return { ok: false, errorKey: 'invalidEmail' };
  }

  if (!input.password) {
    return { ok: false, errorKey: 'invalidCredentials' };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email,
    password: input.password,
  });

  if (error) {
    console.error('[NoteRoom auth:logIn]', {
      status: error.status,
      code: error.code,
      message: error.message,
    });
    const errorKey = mapSupabaseAuthError(error.message, error.code);
    if (errorKey === 'emailNotConfirmed') {
      return {
        ok: false,
        errorKey,
        unconfirmedEmail: email,
        debugMessage: formatDebugError(error),
      };
    }
    return {
      ok: false,
      errorKey,
      debugMessage: formatDebugError(error),
    };
  }

  const { theme, font } = await syncCookiesFromProfile();
  return { ok: true, theme, font };
}

export async function logOutAction() {
  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    await supabase.auth.signOut();
  }
  redirect('/login');
}
