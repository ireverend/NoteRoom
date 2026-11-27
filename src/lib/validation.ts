const EMAIL_FORMAT_REGEX = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const OTP_CODE_REGEX = /^\d{6}$/;
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmailFormat(email: string): boolean {
  return EMAIL_FORMAT_REGEX.test(normalizeEmail(email));
}

export function isValidOtpCode(code: string): boolean {
  return OTP_CODE_REGEX.test(code.trim());
}

export function isValidUuid(value: string): boolean {
  return UUID_REGEX.test(value.trim());
}

export function normalizeJoinCode(code: string): string {
  return code.replace(/[\s-]+/g, '').toUpperCase();
}

export function isValidOptionalWeek(week: number | null): boolean {
  if (week === null) return true;
  return Number.isInteger(week) && week >= MIN_WEEK && week <= MAX_WEEK;
}

export function getDisplayFileName(storagePath: string): string {
  const segment = storagePath.split('/').pop() ?? storagePath;
  // Strip leading 36-char UUID + hyphen if present
  const stripped = segment.replace(
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-/i,
    ''
  );
  return stripped || segment;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function sanitizeStorageFileName(
  originalName: string,
  mimeType: string
): string {
  const extByMime: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'application/pdf': 'pdf',
  };
  const ext = extByMime[mimeType] ?? 'bin';
  const withoutExt = originalName.replace(/\.[^.]+$/, '');
  const safeBase = withoutExt
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);

  return `${safeBase || 'file'}.${ext}`;
}

export const MIN_PASSWORD_LENGTH = 8;
export const MAX_COURSE_NAME_LENGTH = 120;
export const MAX_PROFESSOR_NAME_LENGTH = 120;

export const MIN_WEEK = 1;
export const MAX_WEEK = 20;
export const MAX_POST_TITLE_LENGTH = 120;
export const MAX_POST_BODY_LENGTH = 10000;
export const MAX_COMMENT_BODY_LENGTH = 2000;
export const MAX_REPORT_NOTE_LENGTH = 500;
