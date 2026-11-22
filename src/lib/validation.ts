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

export function isEmailAllowedForDomains(
  email: string,
  allowedDomains: string[]
): boolean {
  const normalized = normalizeEmail(email);
  if (!EMAIL_FORMAT_REGEX.test(normalized)) {
    return false;
  }

  if (allowedDomains.length === 0) {
    return true;
  }

  const emailDomain = normalized.split('@')[1] ?? '';
  return allowedDomains.some(
    (entry) => entry.trim().toLowerCase().replace(/^@+/, '') === emailDomain
  );
}

export function formatAllowedDomains(allowedDomains: string[]): string {
  return allowedDomains
    .map((entry) => entry.trim().toLowerCase().replace(/^@+/, ''))
    .filter(Boolean)
    .map((domain) => `@${domain}`)
    .join(', ');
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
