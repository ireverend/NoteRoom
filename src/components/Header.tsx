'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Settings } from 'lucide-react';
import { setLanguageAction } from '@/app/actions/preferences';
import { logOutAction } from '@/app/actions/auth';
import { FeedbackModal } from '@/components/FeedbackModal';
import { NotificationBell } from '@/components/NotificationBell';
import type { Locale } from '@/i18n/config';
import { recordAppNavigation } from '@/lib/nav-history';

export function Header({
  isAuthenticated,
  isStaff,
  isOwner,
  staffBadgeCount,
  initialUnreadNotifications = 0,
}: {
  isAuthenticated: boolean;
  isStaff: boolean;
  isOwner: boolean;
  staffBadgeCount: number;
  initialUnreadNotifications?: number;
  userDisplayName?: string | null;
}) {
  const tCommon = useTranslations('common');
  const tHeader = useTranslations('header');
  const locale = useLocale() as Locale;
  const pathname = usePathname();
  const router = useRouter();

  const [menuOpen, setMenuOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const menuContainerRef = useRef<HTMLDivElement>(null);

  const [isChangingLang, startLangTransition] = useTransition();
  const [isLoggingOut, startLogoutTransition] = useTransition();

  useEffect(() => {
    recordAppNavigation(pathname);
    setMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!menuOpen) return;

    function handlePointerDown(event: MouseEvent | TouchEvent) {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(event.target as Node)
      ) {
        setMenuOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setMenuOpen(false);
      }
    }

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  function handleLanguageSwitch(nextLocale: Locale) {
    if (nextLocale === locale) return;
    startLangTransition(async () => {
      await setLanguageAction(nextLocale);
      router.refresh();
    });
  }

  function handleLogOut() {
    setMenuOpen(false);
    startLogoutTransition(async () => {
      await logOutAction();
    });
  }

  const isOnProfile =
    pathname === '/profile' ||
    pathname.startsWith('/profile/') ||
    pathname === '/activity' ||
    pathname === '/how-to-use';
  const isOnAdmin = pathname === '/admin' || pathname.startsWith('/admin/');

  const languageSwitch = (
    <div
      role="group"
      aria-label={tHeader('languageLabel')}
      className="inline-flex shrink-0 items-center gap-0.5 rounded-md border border-border bg-card p-0.5"
    >
      <button
        type="button"
        disabled={isChangingLang}
        onClick={() => handleLanguageSwitch('tr')}
        aria-label={tHeader('switchToTurkish')}
        aria-pressed={locale === 'tr'}
        className={`min-h-8 min-w-8 rounded-sm px-2 text-xs font-semibold transition-colors ${
          locale === 'tr'
            ? 'bg-soft-accent text-accent'
            : 'text-muted hover:text-text'
        }`}
      >
        {tHeader('languageShortTr')}
      </button>
      <button
        type="button"
        disabled={isChangingLang}
        onClick={() => handleLanguageSwitch('en')}
        aria-label={tHeader('switchToEnglish')}
        aria-pressed={locale === 'en'}
        className={`min-h-8 min-w-8 rounded-sm px-2 text-xs font-semibold transition-colors ${
          locale === 'en'
            ? 'bg-soft-accent text-accent'
            : 'text-muted hover:text-text'
        }`}
      >
        {tHeader('languageShortEn')}
      </button>
    </div>
  );

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-border bg-bg/95 backdrop-blur-xs">
        <div className="mx-auto flex min-h-16 max-w-4xl flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-2 sm:flex-nowrap sm:gap-4 sm:px-8 sm:py-0">
          <Link
            href="/"
            aria-label={tHeader('homeAria')}
            className="shrink-0 text-xl font-bold tracking-tight text-text transition-opacity hover:opacity-80"
          >
            {tCommon('appName')}
          </Link>

          {isAuthenticated ? (
            <nav className="flex min-w-0 items-center gap-2 sm:gap-3">
              {isStaff && (
                <>
                  <Link
                    href="/admin"
                    aria-label={
                      isOwner ? tHeader('ownerAria') : tHeader('adminAria')
                    }
                    aria-current={isOnAdmin ? 'page' : undefined}
                    className={`inline-flex shrink-0 items-center gap-1.5 py-1 text-sm transition-colors ${
                      isOnAdmin
                        ? 'border-b-2 border-accent font-semibold text-accent'
                        : 'text-muted hover:text-accent'
                    }`}
                  >
                    <span>
                      {isOwner ? tHeader('ownerLink') : tHeader('adminLink')}
                    </span>
                    {staffBadgeCount > 0 && (
                      <span
                        aria-label={tHeader('openReportsAria', {
                          count: staffBadgeCount,
                        })}
                        className="rounded-sm bg-error-soft px-1.5 py-0.5 text-xs font-semibold leading-none text-error"
                      >
                        {staffBadgeCount}
                      </span>
                    )}
                  </Link>
                  <span
                    className="h-4 w-px shrink-0 bg-border"
                    aria-hidden="true"
                  />
                </>
              )}

              {languageSwitch}

              <NotificationBell
                initialUnreadCount={initialUnreadNotifications}
              />

              <div ref={menuContainerRef} className="relative">
                <button
                  type="button"
                  onClick={() => setMenuOpen((prev) => !prev)}
                  aria-label={tHeader('settingsAria')}
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  className={`inline-flex h-10 w-10 items-center justify-center rounded-md border transition-colors ${
                    menuOpen || isOnProfile
                      ? 'border-accent bg-soft-accent text-accent'
                      : 'border-border bg-card text-text hover:border-accent/60 hover:text-accent'
                  }`}
                >
                  <Settings className="h-4 w-4" aria-hidden="true" />
                </button>

                {menuOpen && (
                  <div
                    role="menu"
                    aria-label={tHeader('settingsMenuAria')}
                    className="absolute right-0 mt-2 w-56 rounded-lg border border-border bg-card py-1.5 shadow-sm"
                  >
                    <Link
                      href="/profile?section=profile"
                      role="menuitem"
                      onClick={() => setMenuOpen(false)}
                      className="flex min-h-10 items-center px-4 py-2 text-sm text-text transition-colors hover:bg-soft-accent hover:text-accent"
                    >
                      {tHeader('menu.profile')}
                    </Link>
                    <Link
                      href="/profile?section=preferences"
                      role="menuitem"
                      onClick={() => setMenuOpen(false)}
                      className="flex min-h-10 items-center px-4 py-2 text-sm text-text transition-colors hover:bg-soft-accent hover:text-accent"
                    >
                      {tHeader('menu.preferences')}
                    </Link>
                    <Link
                      href="/activity"
                      role="menuitem"
                      onClick={() => setMenuOpen(false)}
                      className="flex min-h-10 items-center px-4 py-2 text-sm text-text transition-colors hover:bg-soft-accent hover:text-accent"
                    >
                      {tHeader('menu.activity')}
                    </Link>
                    <Link
                      href="/profile?section=password"
                      role="menuitem"
                      onClick={() => setMenuOpen(false)}
                      className="flex min-h-10 items-center px-4 py-2 text-sm text-text transition-colors hover:bg-soft-accent hover:text-accent"
                    >
                      {tHeader('menu.changePassword')}
                    </Link>
                    <Link
                      href="/how-to-use"
                      role="menuitem"
                      onClick={() => setMenuOpen(false)}
                      className="flex min-h-10 items-center px-4 py-2 text-sm text-text transition-colors hover:bg-soft-accent hover:text-accent"
                    >
                      {tHeader('menu.howToUse')}
                    </Link>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        setFeedbackOpen(true);
                      }}
                      className="flex min-h-10 w-full items-center px-4 py-2 text-left text-sm text-text transition-colors hover:bg-soft-accent hover:text-accent"
                    >
                      {tHeader('menu.feedback')}
                    </button>

                    <div
                      role="separator"
                      className="my-1.5 border-t border-border"
                    />

                    <Link
                      href="/privacy"
                      role="menuitem"
                      onClick={() => setMenuOpen(false)}
                      className="flex min-h-10 items-center px-4 py-2 text-sm text-text transition-colors hover:bg-soft-accent hover:text-accent"
                    >
                      {tHeader('menu.privacy')}
                    </Link>
                    <Link
                      href="/terms"
                      role="menuitem"
                      onClick={() => setMenuOpen(false)}
                      className="flex min-h-10 items-center px-4 py-2 text-sm text-text transition-colors hover:bg-soft-accent hover:text-accent"
                    >
                      {tHeader('menu.terms')}
                    </Link>

                    <div
                      role="separator"
                      className="my-1.5 border-t border-border"
                    />

                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleLogOut}
                      disabled={isLoggingOut}
                      className="flex min-h-10 w-full items-center px-4 py-2 text-left text-sm text-error transition-colors hover:bg-error-soft disabled:opacity-50"
                    >
                      {isLoggingOut ? tCommon('loggingOut') : tCommon('logOut')}
                    </button>

                    <div
                      role="separator"
                      className="my-1.5 border-t border-border"
                    />

                    <p className="select-none px-4 py-1 text-[11px] text-muted/80">
                      {tHeader('versionLabel')}
                    </p>
                  </div>
                )}
              </div>
            </nav>
          ) : (
            languageSwitch
          )}
        </div>
      </header>

      {isAuthenticated && (
        <FeedbackModal
          open={feedbackOpen}
          onClose={() => setFeedbackOpen(false)}
        />
      )}
    </>
  );
}
