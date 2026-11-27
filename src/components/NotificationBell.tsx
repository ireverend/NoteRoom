'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Bell, X } from 'lucide-react';
import {
  deleteNotificationAction,
  markAllNotificationsReadAction,
  markNotificationReadAction,
} from '@/app/actions/notifications';
import type { Locale } from '@/i18n/config';
import { getNotificationHref } from '@/lib/notifications';
import type { NotificationItem } from '@/lib/types';

function formatShortDate(iso: string, locale: Locale): string {
  try {
    return new Intl.DateTimeFormat(locale === 'tr' ? 'tr-TR' : 'en-US', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function NotificationBell({
  initialUnreadCount,
}: {
  initialUnreadCount: number;
}) {
  const t = useTranslations('notifications');
  const locale = useLocale() as Locale;
  const pathname = usePathname();
  const router = useRouter();

  const [open, setOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(initialUnreadCount);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [isMarkingAll, setIsMarkingAll] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);

  const fetchNotifications = useCallback(async () => {
    try {
      const response = await fetch('/api/notifications?limit=20', {
        cache: 'no-store',
      });
      if (!response.ok) return;
      const data = (await response.json()) as {
        unreadCount?: number;
        notifications?: NotificationItem[];
      };
      if (typeof data.unreadCount === 'number') {
        setUnreadCount(data.unreadCount);
      }
      if (Array.isArray(data.notifications)) {
        setItems(data.notifications);
      }
      setLoaded(true);
    } catch {
      // Ignore transient network errors during background refresh
    }
  }, []);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  // Refresh on window focus, tab visibility, and every 60 seconds (no realtime channels)
  useEffect(() => {
    function handleFocus() {
      void fetchNotifications();
    }

    function handleVisibility() {
      if (document.visibilityState === 'visible') {
        void fetchNotifications();
      }
    }

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void fetchNotifications();
      }
    }, 60_000);

    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [fetchNotifications]);

  // Close panel on outside click or Escape
  useEffect(() => {
    if (!open) return;

    function handlePointerDown(event: MouseEvent | TouchEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false);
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
  }, [open]);

  function handleToggle() {
    const nextOpen = !open;
    setOpen(nextOpen);
    if (nextOpen) {
      void fetchNotifications();
    }
  }

  async function handleMarkAllRead() {
    if (isMarkingAll || unreadCount === 0) return;
    setIsMarkingAll(true);
    setUnreadCount(0);
    setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
    await markAllNotificationsReadAction();
    setIsMarkingAll(false);
  }

  async function handleItemClick(item: NotificationItem) {
    if (!item.is_read) {
      setUnreadCount((prev) => Math.max(0, prev - 1));
      setItems((prev) =>
        prev.map((n) => (n.id === item.id ? { ...n, is_read: true } : n))
      );
      void markNotificationReadAction(item.id);
    }

    const href = getNotificationHref(item);
    if (!href) {
      return;
    }

    setOpen(false);
    router.push(href);
  }

  async function handleDelete(
    event: React.MouseEvent,
    item: NotificationItem
  ) {
    event.stopPropagation();
    setItems((prev) => prev.filter((n) => n.id !== item.id));
    if (!item.is_read) {
      setUnreadCount((prev) => Math.max(0, prev - 1));
    }
    await deleteNotificationAction(item.id);
  }

  function renderMessage(item: NotificationItem): string {
    const targetWord =
      item.target_type === 'comment'
        ? t('targetTypes.comment')
        : t('targetTypes.post');

    switch (item.type) {
      case 'new_post':
        if (item.is_anonymous_actor || !item.actor_display_name) {
          return t('messages.newPostAnonymous', {
            course: item.course_name,
            title: item.post_title,
          });
        }
        return t('messages.newPost', {
          actor: item.actor_display_name,
          course: item.course_name,
          title: item.post_title,
        });
      case 'new_comment':
        if (item.is_anonymous_actor || !item.actor_display_name) {
          return t('messages.newCommentAnonymous', {
            title: item.post_title,
          });
        }
        return t('messages.newComment', {
          actor: item.actor_display_name,
          title: item.post_title,
        });
      case 'report_resolved':
        return t('messages.reportResolved', { target: targetWord });
      case 'report_dismissed':
        return t('messages.reportDismissed', { target: targetWord });
      case 'content_removed':
        return t('messages.contentRemoved', {
          target: targetWord,
          course: item.course_name,
        });
      case 'course_removed':
        return t('messages.courseRemoved', { course: item.course_name });
      case 'request_approved':
        return item.target_type === 'delete_course'
          ? t('messages.requestApprovedDelete', { course: item.course_name })
          : t('messages.requestApprovedReset', { course: item.course_name });
      case 'request_rejected':
        return item.target_type === 'delete_course'
          ? t('messages.requestRejectedDelete', { course: item.course_name })
          : t('messages.requestRejectedReset', { course: item.course_name });
      default:
        return '';
    }
  }

  const isOnNotificationsPage = pathname === '/notifications';

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={handleToggle}
        aria-label={t('bellAria')}
        aria-haspopup="true"
        aria-expanded={open}
        className={`relative inline-flex h-10 w-10 items-center justify-center rounded-md border transition-colors ${
          open || isOnNotificationsPage
            ? 'border-accent bg-soft-accent text-accent'
            : 'border-border bg-card text-text hover:border-accent/60 hover:text-accent'
        }`}
      >
        <Bell className="h-4 w-4" aria-hidden="true" />
        {unreadCount > 0 && (
          <span
            aria-label={t('unreadBadgeAria', { count: unreadCount })}
            className="absolute -right-1 -top-1 flex min-h-4.5 min-w-4.5 items-center justify-center rounded-full bg-error px-1 text-[10px] font-semibold leading-none text-on-accent tabular-nums"
          >
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="region"
          aria-label={t('panelAria')}
          className="fixed left-4 right-4 top-18 z-40 max-h-[75dvh] overflow-hidden rounded-lg border border-border bg-card shadow-md sm:absolute sm:left-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-96"
        >
          <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
            <span className="text-sm font-semibold text-text">
              {t('title')}
            </span>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => void handleMarkAllRead()}
                disabled={isMarkingAll}
                className="text-xs font-medium text-accent underline-offset-4 hover:underline disabled:opacity-50"
              >
                {t('markAllRead')}
              </button>
            )}
          </div>

          <div className="max-h-[55dvh] divide-y divide-border overflow-y-auto">
            {!loaded ? (
              <p className="px-4 py-6 text-center text-xs text-muted">
                {t('loading')}
              </p>
            ) : items.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-muted">
                {t('empty')}
              </p>
            ) : (
              items.map((item) => {
                const href = getNotificationHref(item);
                const clickable = Boolean(href);
                return (
                  <div
                    key={item.id}
                    className={`flex items-start gap-2 px-4 py-3 text-left transition-colors ${
                      item.is_read ? 'bg-card' : 'bg-soft-accent/60'
                    } ${clickable ? 'hover:bg-bg/70' : ''}`}
                  >
                    <button
                      type="button"
                      onClick={() => void handleItemClick(item)}
                      className={`min-w-0 flex-1 text-left ${
                        clickable ? 'cursor-pointer' : 'cursor-default'
                      }`}
                    >
                      <p className="text-xs leading-relaxed text-text">
                        {!item.is_read && (
                          <span
                            aria-hidden="true"
                            className="mr-1.5 inline-block h-1.5 w-1.5 rounded-full bg-accent align-middle"
                          />
                        )}
                        {renderMessage(item)}
                      </p>
                      <div className="mt-1 flex items-center gap-2 text-[11px] text-muted">
                        <time
                          dateTime={item.created_at}
                          suppressHydrationWarning
                        >
                          {formatShortDate(item.created_at, locale)}
                        </time>
                        {!clickable &&
                          item.type !== 'course_removed' &&
                          item.type !== 'content_removed' &&
                          item.type !== 'request_approved' &&
                          item.type !== 'request_rejected' && (
                            <span>· {t('unavailable')}</span>
                          )}
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={(e) => void handleDelete(e, item)}
                      aria-label={t('deleteAria')}
                      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-sm text-muted transition-colors hover:bg-bg hover:text-error"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                );
              })
            )}
          </div>

          <div className="border-t border-border bg-bg/50 px-4 py-2.5 text-center">
            <Link
              href="/notifications"
              onClick={() => setOpen(false)}
              className="text-xs font-semibold text-accent underline-offset-4 hover:underline"
            >
              {t('viewAll')}
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
