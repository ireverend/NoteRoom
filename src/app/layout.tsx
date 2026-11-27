import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getMessages, getTranslations } from 'next-intl/server';
import { FontProvider } from '@/components/FontProvider';
import { Footer } from '@/components/Footer';
import { Header } from '@/components/Header';
import { SetupBanner } from '@/components/SetupBanner';
import { ThemeProvider } from '@/components/ThemeProvider';
import { FONT_VARIABLE_CLASSES } from '@/lib/fonts';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { createClient } from '@/lib/supabase/server';
import {
  DEFAULT_FONT,
  FONT_COOKIE_NAME,
  isOwnerRole,
  isStaffRole,
  isValidFont,
  isValidTheme,
  isValidUserRole,
  THEME_COOKIE_NAME,
  type FontPreference,
  type ThemePreference,
} from '@/lib/types';
import './globals.css';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('metadata');
  return {
    title: t('title'),
    description: t('description'),
  };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const locale = await getLocale();
  const messages = await getMessages();
  const cookieStore = await cookies();
  const supabaseReady = isSupabaseConfigured();

  const cookieTheme = cookieStore.get(THEME_COOKIE_NAME)?.value;
  let initialTheme: ThemePreference = isValidTheme(cookieTheme)
    ? cookieTheme
    : 'system';

  const cookieFont = cookieStore.get(FONT_COOKIE_NAME)?.value;
  let initialFont: FontPreference = isValidFont(cookieFont)
    ? cookieFont
    : DEFAULT_FONT;

  let isAuthenticated = false;
  let isStaff = false;
  let isOwner = false;
  let staffBadgeCount = 0;
  let initialUnreadNotifications = 0;
  let userDisplayName: string | null = null;
  let syncThemeFromServer = false;
  let syncFontFromServer = false;

  if (supabaseReady) {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user) {
      isAuthenticated = true;
      const emailFallback = user.email?.split('@')[0] ?? user.email ?? '';
      userDisplayName = emailFallback;

      const [{ data: profile, error: profileError }, { count: unreadCount }] =
        await Promise.all([
          supabase
            .from('profiles')
            .select('display_name, theme, font, role')
            .eq('id', user.id)
            .maybeSingle(),
          supabase
            .from('notifications')
            .select('id', { count: 'exact', head: true })
            .eq('user_id', user.id)
            .eq('is_read', false),
        ]);

      initialUnreadNotifications = unreadCount ?? 0;

      if (!profileError && profile) {
        if (profile.display_name && profile.display_name.trim().length > 0) {
          userDisplayName = profile.display_name.trim();
        }
        const role = isValidUserRole(profile.role) ? profile.role : 'member';
        if (isStaffRole(role)) {
          isStaff = true;
          isOwner = isOwnerRole(role);
          if (isOwner) {
            const [{ count: openReports }, { count: pendingRequests }] =
              await Promise.all([
                supabase
                  .from('reports')
                  .select('id', { count: 'exact', head: true })
                  .eq('status', 'open'),
                supabase
                  .from('change_requests')
                  .select('id', { count: 'exact', head: true })
                  .eq('status', 'pending'),
              ]);
            staffBadgeCount = (openReports ?? 0) + (pendingRequests ?? 0);
          } else {
            const { data: openReports } = await supabase.rpc(
              'admin_list_reports',
              { filter_status: 'open' }
            );
            staffBadgeCount = Array.isArray(openReports)
              ? openReports.length
              : 0;
          }
        }
        if (isValidTheme(profile.theme)) {
          initialTheme = profile.theme;
          syncThemeFromServer = true;
        }
        if (isValidFont(profile.font)) {
          initialFont = profile.font;
          syncFontFromServer = true;
        }
      }
    }
  }

  const initScript = `
    (function() {
      try {
        var serverTheme = ${JSON.stringify(initialTheme)};
        var useServerTheme = ${JSON.stringify(syncThemeFromServer)};
        var storedTheme = localStorage.getItem('noteroom-theme');
        var validTheme = storedTheme === 'light' || storedTheme === 'dark' || storedTheme === 'system';
        var theme = useServerTheme ? serverTheme : (validTheme ? storedTheme : serverTheme);
        if (useServerTheme) {
          localStorage.setItem('noteroom-theme', theme);
        }
        var prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
        var dark = theme === 'dark' || (theme === 'system' && prefersDark);
        document.documentElement.classList.toggle('dark', dark);
        document.documentElement.style.colorScheme = dark ? 'dark' : 'light';

        var serverFont = ${JSON.stringify(initialFont)};
        var useServerFont = ${JSON.stringify(syncFontFromServer)};
        var storedFont = localStorage.getItem('noteroom-font');
        var validFonts = ['georgia', 'lora', 'inter', 'open_sans', 'arial'];
        var validFont = validFonts.indexOf(storedFont) !== -1;
        var font = useServerFont ? serverFont : (validFont ? storedFont : serverFont);
        if (useServerFont) {
          localStorage.setItem('noteroom-font', font);
        }
        document.documentElement.dataset.font = font;
      } catch (e) {}
    })();
  `;

  return (
    <html
      lang={locale}
      data-font={initialFont}
      className={FONT_VARIABLE_CLASSES}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: initScript }} />
      </head>
      <body className="min-h-dvh bg-bg text-text">
        <NextIntlClientProvider locale={locale} messages={messages}>
          <ThemeProvider
            initialTheme={initialTheme}
            syncFromServer={syncThemeFromServer}
          >
            <FontProvider
              initialFont={initialFont}
              syncFromServer={syncFontFromServer}
            >
              <div className="flex min-h-dvh flex-col">
                <Header
                  isAuthenticated={isAuthenticated}
                  isStaff={isStaff}
                  isOwner={isOwner}
                  staffBadgeCount={staffBadgeCount}
                  initialUnreadNotifications={initialUnreadNotifications}
                  userDisplayName={userDisplayName}
                />
                <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col px-5 py-10 sm:px-8 sm:py-14">
                  {!supabaseReady && <SetupBanner />}
                  {children}
                </main>
                <Footer />
              </div>
            </FontProvider>
          </ThemeProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
