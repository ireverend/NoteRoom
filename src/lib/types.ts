import type { Locale } from '@/i18n/config';

export type ThemePreference = 'system' | 'light' | 'dark';
export type UserRole = 'owner' | 'admin' | 'member';

export function isValidUserRole(value: string | undefined | null): value is UserRole {
  return value === 'owner' || value === 'admin' || value === 'member';
}

export function isOwnerRole(role: UserRole): boolean {
  return role === 'owner';
}

export function isStaffRole(role: UserRole): boolean {
  return role === 'owner' || role === 'admin';
}

export const FONT_OPTIONS = [
  'inter',
  'lora',
  'georgia',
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

export const VOTE_TARGET_TYPES = ['post', 'comment'] as const;
export type VoteTargetType = (typeof VOTE_TARGET_TYPES)[number];
export type VoteValue = -1 | 0 | 1;

export const FEED_SORT_OPTIONS = ['newest', 'top', 'bookmarked'] as const;
export type FeedSortOption = (typeof FEED_SORT_OPTIONS)[number];

export const NOTIFICATION_TYPES = [
  'new_post',
  'new_comment',
  'report_resolved',
  'report_dismissed',
  'content_removed',
  'course_removed',
  'request_approved',
  'request_rejected',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export interface NotificationItem {
  id: string;
  type: NotificationType;
  course_id: string | null;
  post_id: string | null;
  comment_id: string | null;
  is_anonymous_actor: boolean;
  actor_display_name: string | null;
  course_name: string;
  post_title: string;
  target_type: 'post' | 'comment' | 'delete_course' | 'reset_code' | null;
  is_read: boolean;
  created_at: string;
  target_exists: boolean;
}

export interface NotificationPreferences {
  notify_new_posts: boolean;
  notify_comments: boolean;
  notify_reports: boolean;
}

export interface ActivityPostItem {
  id: string;
  course_id: string;
  course_name: string;
  title: string;
  category: PostCategory;
  week: number | null;
  is_anonymous: boolean;
  net_score: number;
  created_at: string;
  can_open: boolean;
}

export interface ActivityCommentItem {
  id: string;
  post_id: string;
  post_title: string;
  course_id: string;
  course_name: string;
  body: string;
  is_anonymous: boolean;
  net_score: number;
  created_at: string;
  can_open: boolean;
}

export interface ActivityVoteItem {
  id: string;
  target_type: VoteTargetType;
  target_id: string;
  vote_value: -1 | 1;
  course_id: string | null;
  course_name: string;
  post_id: string | null;
  post_title: string;
  preview_text: string;
  voted_at: string;
  can_open: boolean;
}

export interface ActivityBookmarkItem {
  post_id: string;
  course_id: string;
  course_name: string;
  title: string;
  body: string;
  category: PostCategory;
  week: number | null;
  is_anonymous: boolean;
  is_own: boolean;
  author_display_name: string | null;
  net_score: number;
  post_created_at: string;
  bookmarked_at: string;
  can_open: boolean;
}

export const REPORT_TARGET_TYPES = ['post', 'comment'] as const;
export type ReportTargetType = (typeof REPORT_TARGET_TYPES)[number];

export const REPORT_REASONS = [
  'spam',
  'inappropriate',
  'copyright',
  'wrong_info',
  'harassment',
  'other',
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export const REPORT_STATUSES = ['open', 'resolved', 'dismissed'] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

export interface AdminReportItem {
  id: string;
  target_type: ReportTargetType;
  target_id: string;
  reason: ReportReason;
  note: string;
  status: ReportStatus;
  created_at: string;
  resolved_at: string | null;
  target_exists: boolean;
  target_is_anonymous: boolean;
  target_title: string;
  target_body: string;
  target_post_id: string | null;
  course_id: string | null;
  course_name: string;
  author_id: string | null;
  author_display_name: string;
  author_email: string;
  author_is_member: boolean;
  reporter_display_name: string;
  distinct_reporter_count: number;
}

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
  professor_name: string;
  joined_at: string;
  sort_order: number;
  is_creator: boolean;
  code: string | null;
  pending_delete_request: boolean;
  pending_reset_request: boolean;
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
  professor_name: string;
  code: string | null;
  is_creator: boolean;
  member_count: number;
  created_at: string;
  pending_delete_request: boolean;
  pending_reset_request: boolean;
  members: CourseMember[];
}

export const CHANGE_REQUEST_TYPES = ['delete_course', 'reset_code'] as const;
export type ChangeRequestType = (typeof CHANGE_REQUEST_TYPES)[number];

export const CHANGE_REQUEST_STATUSES = [
  'pending',
  'approved',
  'rejected',
] as const;
export type ChangeRequestStatus = (typeof CHANGE_REQUEST_STATUSES)[number];

export interface ChangeRequestItem {
  id: string;
  course_id: string | null;
  course_name: string;
  professor_name: string;
  course_exists: boolean;
  request_type: ChangeRequestType;
  status: ChangeRequestStatus;
  requested_by_name: string;
  decided_by_name: string;
  created_at: string;
  decided_at: string | null;
}

export interface StaffMemberItem {
  user_id: string;
  display_name: string;
  email: string;
  role: UserRole;
  created_at: string;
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
  author_id: string | null;
  author_display_name: string | null;
  is_anonymous: boolean;
  is_own: boolean;
  body: string;
  created_at: string;
  updated_at: string;
  net_score: number;
  user_vote: VoteValue;
}

export interface RoomPost {
  id: string;
  course_id: string;
  author_id: string | null;
  author_display_name: string | null;
  is_anonymous: boolean;
  is_own: boolean;
  title: string;
  body: string;
  week: number | null;
  category: PostCategory;
  created_at: string;
  updated_at: string;
  net_score: number;
  user_vote: VoteValue;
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

export function isValidVoteTargetType(
  value: string | undefined | null
): value is VoteTargetType {
  return value === 'post' || value === 'comment';
}

export function normalizeVoteValue(value: unknown): VoteValue {
  const num = Number(value);
  if (num === 1) return 1;
  if (num === -1) return -1;
  return 0;
}

export function isValidReportTargetType(
  value: string | undefined | null
): value is ReportTargetType {
  return value === 'post' || value === 'comment';
}

export function isValidReportReason(
  value: string | undefined | null
): value is ReportReason {
  return (
    value !== undefined &&
    value !== null &&
    (REPORT_REASONS as readonly string[]).includes(value)
  );
}

export function isValidReportStatus(
  value: string | undefined | null
): value is ReportStatus {
  return (
    value !== undefined &&
    value !== null &&
    (REPORT_STATUSES as readonly string[]).includes(value)
  );
}

export function isAllowedUploadMimeType(
  value: string
): value is AllowedUploadMimeType {
  return (ALLOWED_UPLOAD_MIME_TYPES as readonly string[]).includes(value);
}

export function isValidChangeRequestType(
  value: string | undefined | null
): value is ChangeRequestType {
  return value === 'delete_course' || value === 'reset_code';
}

export function isValidChangeRequestStatus(
  value: string | undefined | null
): value is ChangeRequestStatus {
  return value === 'pending' || value === 'approved' || value === 'rejected';
}

export function isImageMimeType(value: string): boolean {
  return (ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(value);
}
