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

export const POST_CATEGORIES = [
  'lecture_notes',
  'quiz',
  'midterm',
  'final',
  'homework',
  'lab',
  'question',
  'review',
  'other',
] as const;

export type PostCategory = (typeof POST_CATEGORIES)[number];
export const DEFAULT_POST_CATEGORY: PostCategory = 'lecture_notes';

export const WEEK_ELIGIBLE_CATEGORIES: readonly PostCategory[] = [
  'lecture_notes',
  'homework',
  'lab',
];

export const COURSE_FILES_BUCKET = 'course-files';

export const ALLOWED_UPLOAD_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
] as const;

export type AllowedUploadMimeType = (typeof ALLOWED_UPLOAD_MIME_TYPES)[number];

export const ALLOWED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_FILES_PER_POST = 5;
export const MAX_IMAGE_DIMENSION_PX = 1600;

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

export interface PostFile {
  id: string;
  post_id: string;
  storage_path: string;
  file_type: AllowedUploadMimeType;
  size: number;
  created_at: string;
}

export interface PostComment {
  id: string;
  post_id: string;
  author_id: string;
  author_display_name: string;
  body: string;
  created_at: string;
  updated_at: string;
}

export interface RoomPost {
  id: string;
  course_id: string;
  author_id: string;
  author_display_name: string;
  title: string;
  body: string;
  week: number | null;
  category: PostCategory;
  created_at: string;
  updated_at: string;
  files: PostFile[];
  comments: PostComment[];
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

export function isValidPostCategory(
  value: string | undefined | null
): value is PostCategory {
  return (
    value !== undefined &&
    value !== null &&
    (POST_CATEGORIES as readonly string[]).includes(value)
  );
}

export function categorySupportsWeek(category: PostCategory): boolean {
  return WEEK_ELIGIBLE_CATEGORIES.includes(category);
}

export function isAllowedUploadMimeType(
  value: string
): value is AllowedUploadMimeType {
  return (ALLOWED_UPLOAD_MIME_TYPES as readonly string[]).includes(value);
}

export function isImageMimeType(value: string): boolean {
  return (ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(value);
}
