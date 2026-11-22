'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import {
  isAllowedStudentEmail,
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
  isValidTheme,
  THEME_COOKIE_NAME,
  type ThemePreference,
} from '@/lib/types';

export type AuthErrorKey =
  | 'supabaseNotConfigured'
  | 'invalidEmailDomain'
  | 'passwordTooShort'
  | 'passwordsDoNotMatch'
  | 'invalidCredentials'
  | 'emailNotConfirmed'
  | 'invalidOtp'
  | 'otpMustBeSixDigits'
  | 'userAlreadyExists'
  | 'rateLimited'
  | 'generic';

export interface SignUpResult {
  ok: boolean;
  email?: string;
  errorKey?: AuthErrorKey;
}

export interface VerifyResult {
  ok: boolean;
  theme?: ThemePreference;
  errorKey?: AuthErrorKey;
}

export interface ResendResult {
  ok: boolean;
  errorKey?: AuthErrorKey;
}

export interface LogInResult {
  ok: boolean;
  theme?: ThemePreference;
  unconfirmedEmail?: string;
  errorKey?: AuthErrorKey;
}

const COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

function mapSupabaseAuthError(message: string): AuthErrorKey {
  const lower = message.toLowerCase();

  if (lower.includes('stu.aydin.edu.tr') || lower.includes('check_violation')) {
    return 'invalidEmailDomain';
  }
  if (lower.includes('email not confirmed')) {
    return 'emailNotConfirmed';
  }
  if (
    lower.includes('invalid login credentials') ||
    lower.includes('invalid credentials')
  ) {
    return 'invalidCredentials';
  }
  if (
    lower.includes('already registered') ||
    lower.includes('already exists') ||
    lower.includes('user already')
  ) {
    return 'userAlreadyExists';
  }
  if (
    lower.includes('token') ||
    lower.includes('otp') ||
    lower.includes('expired')
  ) {
    return 'invalidOtp';
  }
  if (
    lower.includes('rate limit') ||
    lower.includes('too many') ||
    lower.includes('security purposes')
  ) {
    return 'rateLimited';
  }

  return 'generic';
}

async function syncCookiesFromProfile(): Promise<ThemePreference | undefined> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return undefined;

  const { data: profile } = await supabase
    .from('profiles')
    .select('preferred_language, theme')
    .eq('id', user.id)
    .maybeSingle();

  if (!profile) return undefined;

  const cookieStore = await cookies();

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
    return profile.theme;
  }

  return undefined;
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

  if (!isAllowedStudentEmail(email)) {
    return { ok: false, errorKey: 'invalidEmailDomain' };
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

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password: input.password,
    options: {
      data: {
        display_name: displayName,
        preferred_language: preferredLanguage,
        theme: preferredTheme,
      },
    },
  });

  if (error) {
    return { ok: false, errorKey: mapSupabaseAuthError(error.message) };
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

  if (!isAllowedStudentEmail(email)) {
    return { ok: false, errorKey: 'invalidEmailDomain' };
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
    return { ok: false, errorKey: mapSupabaseAuthError(error.message) };
  }

  const theme = await syncCookiesFromProfile();
  return { ok: true, theme };
}

export async function resendCodeAction(emailInput: string): Promise<ResendResult> {
  if (!isSupabaseConfigured()) {
    return { ok: false, errorKey: 'supabaseNotConfigured' };
  }

  const email = normalizeEmail(emailInput);

  if (!isAllowedStudentEmail(email)) {
    return { ok: false, errorKey: 'invalidEmailDomain' };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.resend({
    type: 'signup',
    email,
  });

  if (error) {
    return { ok: false, errorKey: mapSupabaseAuthError(error.message) };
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

  if (!isAllowedStudentEmail(email)) {
    return { ok: false, errorKey: 'invalidEmailDomain' };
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
    const errorKey = mapSupabaseAuthError(error.message);
    if (errorKey === 'emailNotConfirmed') {
      return { ok: false, errorKey, unconfirmedEmail: email };
    }
    return { ok: false, errorKey };
  }

  const theme = await syncCookiesFromProfile();
  return { ok: true, theme };
}

export async function logOutAction() {
  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    await supabase.auth.signOut();
  }
  redirect('/login');
}
