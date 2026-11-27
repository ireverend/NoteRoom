'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { X } from 'lucide-react';
import {
  deleteNotificationAction,
  markAllNotificationsReadAction,
  markNotificationReadAction,
} from '@/app/actions/notifications';
import { BackButton } from '@/components/BackButton';
import type { Locale } from '@/i18n/config';
import { getNotificationHref } from '@/lib/notifications';
import type { NotificationItem } from '@/lib/types';

function formatFullDate(iso: string, locale: Locale): string {
  try {
    return new Intl.DateTimeFormat(locale === 'tr' ? 'tr-TR' : 'en-US', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function NotificationsView({
  initialNotifications,
}: {
  initialNotifications: NotificationItem[];
}) {
  const t = useTranslations('notifications');
  const locale = useLocale() as Locale;
  const router = useRouter();

  const [items, setItems] = useState<NotificationItem[]>(initialNotifications);
  const [isMarkingAll, setIsMarkingAll] = useState(false);

  const unreadCount = items.filter((n) => !n.is_read).length;

  async function handleMarkAllRead() {
    if (isMarkingAll || unreadCount === 0) return;
    setIsMarkingAll(true);
    setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
    await markAllNotificationsReadAction();
    setIsMarkingAll(false);
    router.refresh();
  }

  async function handleItemClick(item: NotificationItem) {
    if (!item.is_read) {
      setItems((prev) =>
        prev.map((n) => (n.id === item.id ? { ...n, is_read: true } : n))
      );
      await markNotificationReadAction(item.id);
    }

    const href = getNotificationHref(item);
    if (!href) return;
    router.push(href);
  }

  async function handleDelete(item: NotificationItem) {
    setItems((prev) => prev.filter((n) => n.id !== item.id));
    await deleteNotificationAction(item.id);
    router.refresh();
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

  return (
    <section className="mx-auto w-full max-w-2xl">
      <div className="mb-5">
        <BackButton fallbackHref="/" />
      </div>

      <div className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-border pb-6">
        <div>
          <h1 className="text-3xl font-normal tracking-tight text-text">
            {t('title')}
          </h1>
          <p className="mt-1.5 text-sm text-muted">{t('pageSubtitle')}</p>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={() => void handleMarkAllRead()}
              disabled={isMarkingAll}
              className="min-h-9 rounded-md border border-border bg-card px-3.5 py-1.5 text-xs font-semibold text-accent transition-colors hover:border-accent disabled:opacity-50"
            >
              {t('markAllRead')}
            </button>
          )}
          <Link
            href="/profile?section=preferences"
            className="text-sm text-muted underline-offset-4 transition-colors hover:text-accent hover:underline"
          >
            {t('managePreferences')}
          </Link>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="rounded-lg border border-border bg-card px-6 py-10 text-center">
          <p className="text-sm text-muted">{t('empty')}</p>
        </div>
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
          {items.map((item) => {
            const href = getNotificationHref(item);
            const clickable = Boolean(href);
            return (
              <li
                key={item.id}
                className={`flex items-start justify-between gap-3 px-4 py-4 transition-colors ${
                  item.is_read ? 'bg-card' : 'bg-soft-accent/60'
                }`}
              >
                <button
                  type="button"
                  onClick={() => void handleItemClick(item)}
                  className={`min-w-0 flex-1 text-left ${
                    clickable ? 'cursor-pointer' : 'cursor-default'
                  }`}
                >
                  <p className="text-sm leading-relaxed text-text">
                    {!item.is_read && (
                      <span
                        aria-hidden="true"
                        className="mr-2 inline-block h-2 w-2 rounded-full bg-accent align-middle"
                      />
                    )}
                    {renderMessage(item)}
                  </p>
                  <div className="mt-1.5 flex items-center gap-2 text-xs text-muted">
                    <time dateTime={item.created_at} suppressHydrationWarning>
                      {formatFullDate(item.created_at, locale)}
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
                  onClick={() => void handleDelete(item)}
                  aria-label={t('deleteAria')}
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-bg hover:text-error"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
