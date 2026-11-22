import { cookies, headers } from 'next/headers';
import { getRequestConfig } from 'next-intl/server';
import { DEFAULT_LOCALE, isValidLocale, LOCALE_COOKIE_NAME, type Locale } from './config';

function detectLocaleFromHeader(acceptLanguage: string | null): Locale {
  if (!acceptLanguage) return DEFAULT_LOCALE;
  const lower = acceptLanguage.toLowerCase();
  const trIndex = lower.indexOf('tr');
  const enIndex = lower.indexOf('en');

  if (trIndex === -1 && enIndex === -1) return DEFAULT_LOCALE;
  if (trIndex === -1) return 'en';
  if (enIndex === -1) return 'tr';
  return trIndex <= enIndex ? 'tr' : 'en';
}

export default getRequestConfig(async () => {
  const cookieStore = await cookies();
  const cookieLocale = cookieStore.get(LOCALE_COOKIE_NAME)?.value;

  let locale: Locale;
  if (isValidLocale(cookieLocale)) {
    locale = cookieLocale;
  } else {
    const headerStore = await headers();
    locale = detectLocaleFromHeader(headerStore.get('accept-language'));
  }

  return {
    locale,
    messages: (await import(`../../messages/${locale}.json`)).default,
  };
});
