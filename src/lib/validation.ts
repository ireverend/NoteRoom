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

export const MIN_PASSWORD_LENGTH = 8;
export const MAX_COURSE_NAME_LENGTH = 120;
