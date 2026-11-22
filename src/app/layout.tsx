import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getMessages, getTranslations } from 'next-intl/server';
import { Header } from '@/components/Header';
import { SetupBanner } from '@/components/SetupBanner';
import { ThemeProvider } from '@/components/ThemeProvider';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { createClient } from '@/lib/supabase/server';
import {
  isValidTheme,
  THEME_COOKIE_NAME,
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
  let isAuthenticated = false;
  let syncThemeFromServer = false;

  if (supabaseReady) {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user) {
      isAuthenticated = true;
      const { data: profile } = await supabase
        .from('profiles')
        .select('theme')
        .eq('id', user.id)
        .maybeSingle();

      if (profile && isValidTheme(profile.theme)) {
        initialTheme = profile.theme;
        syncThemeFromServer = true;
      }
    }
  }

  const themeInitScript = `
    (function() {
      try {
        var serverTheme = ${JSON.stringify(initialTheme)};
        var useServer = ${JSON.stringify(syncThemeFromServer)};
        var stored = localStorage.getItem('noteroom-theme');
        var valid = stored === 'light' || stored === 'dark' || stored === 'system';
        var theme = useServer ? serverTheme : (valid ? stored : serverTheme);
        if (useServer) {
          localStorage.setItem('noteroom-theme', theme);
        }
        var prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
        var dark = theme === 'dark' || (theme === 'system' && prefersDark);
        document.documentElement.classList.toggle('dark', dark);
        document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
      } catch (e) {}
    })();
  `;

  return (
    <html lang={locale} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="min-h-dvh font-sans">
        <NextIntlClientProvider locale={locale} messages={messages}>
          <ThemeProvider
            initialTheme={initialTheme}
            syncFromServer={syncThemeFromServer}
          >
            <div className="flex min-h-dvh flex-col">
              <Header isAuthenticated={isAuthenticated} />
              <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center px-4 py-8 sm:px-6 sm:py-12">
                {!supabaseReady && <SetupBanner />}
                {children}
              </main>
            </div>
          </ThemeProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
