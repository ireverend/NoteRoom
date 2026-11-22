import type { Locale } from '@/i18n/config';

export type ThemePreference = 'system' | 'light' | 'dark';
export type UserRole = 'member' | 'admin';

export interface Profile {
  id: string;
  display_name: string;
  preferred_language: Locale;
  theme: ThemePreference;
  role: UserRole;
  created_at: string;
  updated_at: string;
}

export const THEME_COOKIE_NAME = 'noteroom-theme';

export function isValidTheme(value: string | undefined | null): value is ThemePreference {
  return value === 'system' || value === 'light' || value === 'dark';
}
