'use server';

import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { isValidLocale, LOCALE_COOKIE_NAME, type Locale } from '@/i18n/config';
import {
  FONT_COOKIE_NAME,
  isValidFont,
  isValidStudyYear,
  isValidTheme,
  THEME_COOKIE_NAME,
  type FontPreference,
  type ThemePreference,
} from '@/lib/types';

const COOKIE_MAX_AGE = 60 * 60 * 24 * 365;
const IS_DEV = process.env.NODE_ENV === 'development';
const COOKIE_SECURE = process.env.NODE_ENV === 'production';

function formatDbError(error: {
  code?: string;
  message?: string;
  hint?: string | null;
}): string | undefined {
  if (!IS_DEV) return undefined;
  return [error.code ? `[${error.code}]` : null, error.message ?? null]
    .filter(Boolean)
    .join(' ');
}

export async function setLanguageAction(locale: Locale) {
  if (!isValidLocale(locale)) {
    return { ok: false };
  }

  const cookieStore = await cookies();
  cookieStore.set(LOCALE_COOKIE_NAME, locale, {
    path: '/',
    maxAge: COOKIE_MAX_AGE,
    sameSite: 'lax',
    secure: COOKIE_SECURE,
  });

  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user) {
      const { error } = await supabase
        .from('profiles')
        .update({ preferred_language: locale })
        .eq('id', user.id);

      if (error) {
        console.error('[NoteRoom profile:setLanguage]', error);
        revalidatePath('/', 'layout');
        return { ok: false, debugMessage: formatDbError(error) };
      }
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
    secure: COOKIE_SECURE,
  });

  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user) {
      const { error } = await supabase
        .from('profiles')
        .update({ theme })
        .eq('id', user.id);

      if (error) {
        console.error('[NoteRoom profile:setTheme]', error);
        revalidatePath('/', 'layout');
        return { ok: false, debugMessage: formatDbError(error) };
      }
    }
  }

  revalidatePath('/', 'layout');
  return { ok: true };
}

export async function setFontAction(font: FontPreference) {
  if (!isValidFont(font)) {
    return { ok: false };
  }

  const cookieStore = await cookies();
  cookieStore.set(FONT_COOKIE_NAME, font, {
    path: '/',
    maxAge: COOKIE_MAX_AGE,
    sameSite: 'lax',
    secure: COOKIE_SECURE,
  });

  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user) {
      const { error } = await supabase
        .from('profiles')
        .update({ font })
        .eq('id', user.id);

      if (error) {
        console.error('[NoteRoom profile:setFont]', error);
        revalidatePath('/', 'layout');
        return { ok: false, debugMessage: formatDbError(error) };
      }
    }
  }

  revalidatePath('/', 'layout');
  return { ok: true };
}

export async function updateProfileAction(input: {
  displayName: string;
  department: string;
  studyYear: string;
}) {
  if (!isSupabaseConfigured()) {
    return { ok: false };
  }

  const displayName = input.displayName.trim().slice(0, 80);
  const department = input.department.trim().slice(0, 100);
  const studyYear = isValidStudyYear(input.studyYear) ? input.studyYear : '';

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false };
  }

  const { data: updatedRow, error: updateError } = await supabase
    .from('profiles')
    .update({
      display_name: displayName,
      department,
      study_year: studyYear,
    })
    .eq('id', user.id)
    .select('id')
    .maybeSingle();

  if (updateError) {
    console.error('[NoteRoom profile:update]', updateError);
    return { ok: false, debugMessage: formatDbError(updateError) };
  }

  // Self-heal if an existing user somehow had no profile row yet
  if (!updatedRow) {
    const { error: insertError } = await supabase.from('profiles').insert({
      id: user.id,
      display_name: displayName,
      department,
      study_year: studyYear,
      role: 'member',
    });

    if (insertError) {
      console.error('[NoteRoom profile:insertFallback]', insertError);
      return { ok: false, debugMessage: formatDbError(insertError) };
    }
  }

  revalidatePath('/', 'layout');
  revalidatePath('/profile');
  return { ok: true, displayName, department, studyYear };
}

export async function completeOnboardingAction(input: {
  language: Locale;
  theme: ThemePreference;
  font: FontPreference;
}) {
  if (
    !isValidLocale(input.language) ||
    !isValidTheme(input.theme) ||
    !isValidFont(input.font)
  ) {
    return { ok: false };
  }

  const cookieStore = await cookies();
  cookieStore.set(LOCALE_COOKIE_NAME, input.language, {
    path: '/',
    maxAge: COOKIE_MAX_AGE,
    sameSite: 'lax',
    secure: COOKIE_SECURE,
  });
  cookieStore.set(THEME_COOKIE_NAME, input.theme, {
    path: '/',
    maxAge: COOKIE_MAX_AGE,
    sameSite: 'lax',
    secure: COOKIE_SECURE,
  });
  cookieStore.set(FONT_COOKIE_NAME, input.font, {
    path: '/',
    maxAge: COOKIE_MAX_AGE,
    sameSite: 'lax',
    secure: COOKIE_SECURE,
  });

  if (!isSupabaseConfigured()) {
    return { ok: false };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false };
  }

  const { error } = await supabase
    .from('profiles')
    .update({
      preferred_language: input.language,
      theme: input.theme,
      font: input.font,
      onboarding_done: true,
    })
    .eq('id', user.id);

  if (error) {
    console.error('[NoteRoom profile:completeOnboarding]', error);
    return { ok: false, debugMessage: formatDbError(error) };
  }

  revalidatePath('/', 'layout');
  revalidatePath('/onboarding');
  return { ok: true };
}

export async function completeWalkthroughAction() {
  if (!isSupabaseConfigured()) {
    return { ok: false };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false };
  }

  const { error } = await supabase
    .from('profiles')
    .update({ walkthrough_done: true })
    .eq('id', user.id);

  if (error) {
    console.error('[NoteRoom profile:completeWalkthrough]', error);
    return { ok: false, debugMessage: formatDbError(error) };
  }

  revalidatePath('/', 'layout');
  revalidatePath('/how-to-use');
  return { ok: true };
}
