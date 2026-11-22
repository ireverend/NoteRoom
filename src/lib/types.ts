import type { Locale } from '@/i18n/config';

export type ThemePreference = 'system' | 'light' | 'dark';
export type UserRole = 'member' | 'admin';

export const FONT_OPTIONS = [
  'lora',
  'georgia',
  'inter',
  'open_sans',
  'arial',
] as const;

export type FontPreference = (typeof FONT_OPTIONS)[number];
export const DEFAULT_FONT: FontPreference = 'lora';

export const STUDY_YEAR_OPTIONS = [
  '',
  'prep',
  '1',
  '2',
  '3',
  '4',
  '5+',
  'graduate',
] as const;

export type StudyYearOption = (typeof STUDY_YEAR_OPTIONS)[number];

export interface Profile {
  id: string;
  display_name: string;
  department: string;
  study_year: string;
  preferred_language: Locale;
  theme: ThemePreference;
  font: FontPreference;
  role: UserRole;
  created_at: string;
  updated_at: string;
}

export interface JoinedRoom {
  id: string;
  name: string;
  joined_at: string;
}

export interface CourseMember {
  course_id: string;
  user_id: string;
  display_name: string;
  email: string;
  department: string;
  study_year: string;
  role: UserRole;
  joined_at: string;
}

export interface AdminCourse {
  id: string;
  name: string;
  code: string;
  created_at: string;
  members: CourseMember[];
}

export const THEME_COOKIE_NAME = 'noteroom-theme';
export const FONT_COOKIE_NAME = 'noteroom-font';

export function isValidTheme(
  value: string | undefined | null
): value is ThemePreference {
  return value === 'system' || value === 'light' || value === 'dark';
}

export function isValidFont(
  value: string | undefined | null
): value is FontPreference {
  return (
    value === 'georgia' ||
    value === 'lora' ||
    value === 'inter' ||
    value === 'open_sans' ||
    value === 'arial'
  );
}

export function isValidStudyYear(
  value: string | undefined | null
): value is StudyYearOption {
  return (
    value !== undefined &&
    value !== null &&
    (STUDY_YEAR_OPTIONS as readonly string[]).includes(value)
  );
}
