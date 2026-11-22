export const ALLOWED_EMAIL_DOMAIN = '@stu.aydin.edu.tr';
const ALLOWED_EMAIL_REGEX = /^[^@\s]+@stu\.aydin\.edu\.tr$/i;
const OTP_CODE_REGEX = /^\d{6}$/;
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// =============================================================================
// TEMPORARY TEST ONLY: REMOVE BEFORE LAUNCH
// Allows one exact test email so signup & 6-digit OTP can be tested end-to-end.
// Does NOT allow any other @gmail.com email addresses.
// =============================================================================
const TEMPORARY_TEST_ONLY_ALLOWED_EMAIL = 'sadeqsadeq405@gmail.com';

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isAllowedStudentEmail(email: string): boolean {
  const normalized = normalizeEmail(email);
  return (
    ALLOWED_EMAIL_REGEX.test(normalized) ||
    normalized === TEMPORARY_TEST_ONLY_ALLOWED_EMAIL
  );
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

export const MIN_PASSWORD_LENGTH = 8;
export const MAX_COURSE_NAME_LENGTH = 120;
