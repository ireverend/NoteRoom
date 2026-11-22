'use server';

import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { isValidLocale, LOCALE_COOKIE_NAME, type Locale } from '@/i18n/config';
import {
  isValidTheme,
  THEME_COOKIE_NAME,
  type ThemePreference,
} from '@/lib/types';

const COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

export async function setLanguageAction(locale: Locale) {
  if (!isValidLocale(locale)) {
    return { ok: false };
  }

  const cookieStore = await cookies();
  cookieStore.set(LOCALE_COOKIE_NAME, locale, {
    path: '/',
    maxAge: COOKIE_MAX_AGE,
    sameSite: 'lax',
  });

  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user) {
      await supabase
        .from('profiles')
        .update({ preferred_language: locale })
        .eq('id', user.id);
    }
  }

  revalidatePath('/', 'layout');
  return { ok: true };
}

export async function setThemeAction(theme: ThemePreference) {
  if (!isValidTheme(theme)) {
    return { ok: false };
  }

  const cookieStore = await cookies();
  cookieStore.set(THEME_COOKIE_NAME, theme, {
    path: '/',
    maxAge: COOKIE_MAX_AGE,
    sameSite: 'lax',
  });

  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user) {
      await supabase
        .from('profiles')
        .update({ theme })
        .eq('id', user.id);
    }
  }

  revalidatePath('/', 'layout');
  return { ok: true };
}

export async function updateDisplayNameAction(displayNameInput: string) {
  if (!isSupabaseConfigured()) {
    return { ok: false };
  }

  const displayName = displayNameInput.trim().slice(0, 80);
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false };
  }

  const { error } = await supabase
    .from('profiles')
    .update({ display_name: displayName })
    .eq('id', user.id);

  if (error) {
    return { ok: false };
  }

  revalidatePath('/');
  return { ok: true, displayName };
}
