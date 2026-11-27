'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import {
  isValidEmailFormat,
  isValidOtpCode,
  MIN_PASSWORD_LENGTH,
  normalizeEmail,
} from '@/lib/validation';
import {
  isValidLocale,
  LOCALE_COOKIE_NAME,
} from '@/i18n/config';
import {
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
  | 'emailNotAllowed'
  | 'passwordTooShort'
  | 'passwordsDoNotMatch'
  | 'samePassword'
  | 'termsRequired'
  | 'invalidCredentials'
  | 'emailNotConfirmed'
  | 'invalidOtp'
  | 'otpMustBeSixDigits'
  | 'userAlreadyExists'
  | 'rateLimited'
  | 'emailSendFailed'
  | 'generic';

export interface SignUpResult {
  ok: boolean;
  email?: string;
  errorKey?: AuthErrorKey;
  debugMessage?: string;
}

export interface VerifyResult {
  ok: boolean;
  theme?: ThemePreference;
  font?: FontPreference;
  onboardingDone?: boolean;
  errorKey?: AuthErrorKey;
  debugMessage?: string;
}

export interface ResendResult {
  ok: boolean;
  errorKey?: AuthErrorKey;
  debugMessage?: string;
}

export interface LogInResult {
  ok: boolean;
  theme?: ThemePreference;
  font?: FontPreference;
  onboardingDone?: boolean;
  unconfirmedEmail?: string;
  errorKey?: AuthErrorKey;
  debugMessage?: string;
}

export interface PasswordResetRequestResult {
  ok: boolean;
  email?: string;
  errorKey?: AuthErrorKey;
}

export interface PasswordResetCompleteResult {
  ok: boolean;
  errorKey?: AuthErrorKey;
  debugMessage?: string;
}

const COOKIE_MAX_AGE = 60 * 60 * 24 * 365;
const IS_DEV = process.env.NODE_ENV === 'development';
const COOKIE_SECURE = process.env.NODE_ENV === 'production';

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
    lower.includes('database error saving new user') ||
    lower.includes('stu.aydin.edu.tr') ||
    lower.includes('allowed signup emails') ||
    lower.includes('check_violation')
  ) {
    return 'emailNotAllowed';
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

async function syncCookiesFromProfile(): Promise<{
  theme?: ThemePreference;
  font?: FontPreference;
  onboardingDone?: boolean;
}> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return {};

  const { data: profile } = await supabase
    .from('profiles')
    .select('preferred_language, theme, font, onboarding_done')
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
      secure: COOKIE_SECURE,
    });
  }

  if (isValidTheme(profile.theme)) {
    cookieStore.set(THEME_COOKIE_NAME, profile.theme, {
      path: '/',
      maxAge: COOKIE_MAX_AGE,
      sameSite: 'lax',
      secure: COOKIE_SECURE,
    });
    theme = profile.theme;
  }

  if (isValidFont(profile.font)) {
    cookieStore.set(FONT_COOKIE_NAME, profile.font, {
      path: '/',
      maxAge: COOKIE_MAX_AGE,
      sameSite: 'lax',
      secure: COOKIE_SECURE,
    });
    font = profile.font;
  }

  const onboardingDone =
    typeof profile.onboarding_done === 'boolean'
      ? profile.onboarding_done
      : true;

  return { theme, font, onboardingDone };
}

export async function signUpAction(input: {
  email: string;
  password: string;
  confirmPassword: string;
  displayName: string;
  acceptedTerms: boolean;
}): Promise<SignUpResult> {
  if (!isSupabaseConfigured()) {
    return { ok: false, errorKey: 'supabaseNotConfigured' };
  }

  const email = normalizeEmail(input.email);
  const displayName = input.displayName.trim();

  if (!isValidEmailFormat(email)) {
    return { ok: false, errorKey: 'invalidEmail' };
  }

  if (input.password.length < MIN_PASSWORD_LENGTH) {
    return { ok: false, errorKey: 'passwordTooShort' };
  }

  if (input.password !== input.confirmPassword) {
    return { ok: false, errorKey: 'passwordsDoNotMatch' };
  }

  if (!input.acceptedTerms) {
    return { ok: false, errorKey: 'termsRequired' };
  }

  const acceptedTermsAt = new Date().toISOString();

  // The database trigger on auth.users enforces @stu.aydin.edu.tr OR public.allowed_signup_emails
  // and applies the DB defaults for new profiles ('en', 'inter', 'system', onboarding_done = false).
  // The app never reads allowed_signup_emails directly.
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password: input.password,
    options: {
      data: {
        display_name: displayName,
        accepted_terms_at: acceptedTermsAt,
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

  const { theme, font, onboardingDone } = await syncCookiesFromProfile();
  return { ok: true, theme, font, onboardingDone };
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

  const { theme, font, onboardingDone } = await syncCookiesFromProfile();
  return { ok: true, theme, font, onboardingDone };
}

export async function requestPasswordResetAction(
  emailInput: string
): Promise<PasswordResetRequestResult> {
  if (!isSupabaseConfigured()) {
    return { ok: false, errorKey: 'supabaseNotConfigured' };
  }

  const email = normalizeEmail(emailInput);
  if (!isValidEmailFormat(email)) {
    return { ok: false, errorKey: 'invalidEmail' };
  }

  const supabase = await createClient();

  // Rate-limit reset requests per email regardless of whether an account exists
  const { data: allowed, error: rateError } = await supabase.rpc(
    'check_password_reset_rate_limit',
    {
      target_email: email,
      target_event_type: 'request',
    }
  );

  if (rateError) {
    console.error('[NoteRoom auth:resetRateLimit]', rateError);
  } else if (allowed === false) {
    return { ok: false, errorKey: 'rateLimited' };
  }

  // Send 6-digit recovery OTP (no redirectTo / no reset link).
  // Never reveal whether an email has an account — always return the same neutral success
  // after our email-agnostic DB rate limit passes.
  const { error } = await supabase.auth.resetPasswordForEmail(email);
  if (error) {
    console.error('[NoteRoom auth:resetRequest]', {
      status: error.status,
      code: error.code,
      message: error.message,
    });
  }

  return { ok: true, email };
}

export async function completePasswordResetAction(input: {
  email: string;
  code: string;
  newPassword: string;
  confirmPassword: string;
}): Promise<PasswordResetCompleteResult> {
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

  if (input.newPassword.length < MIN_PASSWORD_LENGTH) {
    return { ok: false, errorKey: 'passwordTooShort' };
  }

  if (input.newPassword !== input.confirmPassword) {
    return { ok: false, errorKey: 'passwordsDoNotMatch' };
  }

  const supabase = await createClient();

  // Rate-limit OTP verification attempts per email regardless of account existence
  const { data: allowed, error: rateError } = await supabase.rpc(
    'check_password_reset_rate_limit',
    {
      target_email: email,
      target_event_type: 'verify',
    }
  );

  if (rateError) {
    console.error('[NoteRoom auth:resetVerifyRateLimit]', rateError);
  } else if (allowed === false) {
    return { ok: false, errorKey: 'rateLimited' };
  }

  const { error: verifyError } = await supabase.auth.verifyOtp({
    email,
    token: code,
    type: 'recovery',
  });

  if (verifyError) {
    console.error('[NoteRoom auth:resetVerifyOtp]', {
      status: verifyError.status,
      code: verifyError.code,
      message: verifyError.message,
    });
    const mapped = mapSupabaseAuthError(verifyError.message, verifyError.code);
    return {
      ok: false,
      errorKey: mapped === 'rateLimited' ? 'rateLimited' : 'invalidOtp',
      debugMessage: formatDebugError(verifyError),
    };
  }

  const { error: updateError } = await supabase.auth.updateUser({
    password: input.newPassword,
  });

  if (updateError) {
    console.error('[NoteRoom auth:resetUpdatePassword]', {
      status: updateError.status,
      code: updateError.code,
      message: updateError.message,
    });
    await supabase.auth.signOut();
    const lower = (updateError.message ?? '').toLowerCase();
    const isSamePassword =
      lower.includes('different from the old password') ||
      lower.includes('same password');
    return {
      ok: false,
      errorKey: isSamePassword ? 'samePassword' : 'generic',
      debugMessage: formatDebugError(updateError),
    };
  }

  // Clear the temporary recovery session so the user logs in cleanly with their new password
  await supabase.auth.signOut();
  return { ok: true };
}

export async function logOutAction() {
  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    await supabase.auth.signOut();
  }
  redirect('/login');
}
