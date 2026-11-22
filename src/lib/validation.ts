export const ALLOWED_EMAIL_DOMAIN = '@stu.aydin.edu.tr';
const ALLOWED_EMAIL_REGEX = /^[^@\s]+@stu\.aydin\.edu\.tr$/i;
const OTP_CODE_REGEX = /^\d{6}$/;

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isAllowedStudentEmail(email: string): boolean {
  return ALLOWED_EMAIL_REGEX.test(email.trim());
}

export function isValidOtpCode(code: string): boolean {
  return OTP_CODE_REGEX.test(code.trim());
}

export const MIN_PASSWORD_LENGTH = 8;
