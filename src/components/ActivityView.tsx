'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { ArrowDown, ArrowUp, Bookmark } from 'lucide-react';
import { toggleBookmarkAction } from '@/app/actions/votes';
import type { Locale } from '@/i18n/config';
import type {
  ActivityBookmarkItem,
  ActivityCommentItem,
  ActivityPostItem,
  ActivityVoteItem,
} from '@/lib/types';

type ActivityTab = 'posts' | 'comments' | 'votes' | 'bookmarks';

function formatActivityDate(iso: string, locale: Locale): string {
  try {
    return new Intl.DateTimeFormat(locale === 'tr' ? 'tr-TR' : 'en-US', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function ActivityView({
  posts,
  comments,
  votes,
  initialBookmarks,
}: {
  posts: ActivityPostItem[];
  comments: ActivityCommentItem[];
  votes: ActivityVoteItem[];
  initialBookmarks: ActivityBookmarkItem[];
}) {
  const t = useTranslations('activity');
  const tPosts = useTranslations('room.posts');
  const tBookmarks = useTranslations('bookmarks');
  const locale = useLocale() as Locale;

  const [activeTab, setActiveTab] = useState<ActivityTab>('posts');
  const [bookmarks, setBookmarks] =
    useState<ActivityBookmarkItem[]>(initialBookmarks);
  const [removingIds, setRemovingIds] = useState<string[]>([]);
  const [toast, setToast] = useState<{
    id: number;
    message: string;
    isError?: boolean;
  } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setBookmarks(initialBookmarks);
  }, [initialBookmarks]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  function showToast(message: string, isError = false) {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ id: Date.now(), message, isError });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 2400);
  }

  async function handleRemoveBookmark(item: ActivityBookmarkItem) {
    if (removingIds.includes(item.post_id)) return;

    const prevBookmarks = bookmarks;
    setBookmarks((prev) => prev.filter((b) => b.post_id !== item.post_id));
    showToast(tBookmarks('toastRemoved'));

    setRemovingIds((prev) => [...prev, item.post_id]);
    const result = await toggleBookmarkAction({
      courseId: item.course_id,
      postId: item.post_id,
      bookmarked: false,
    });
    setRemovingIds((prev) => prev.filter((id) => id !== item.post_id));

    if (!result.ok) {
      setBookmarks(prevBookmarks);
      showToast(tBookmarks('toastError'), true);
    }
  }

  const tabs: { id: ActivityTab; label: string; count: number }[] = [
    { id: 'posts', label: t('tabs.posts'), count: posts.length },
    { id: 'comments', label: t('tabs.comments'), count: comments.length },
    { id: 'votes', label: t('tabs.votes'), count: votes.length },
    { id: 'bookmarks', label: t('tabs.bookmarks'), count: bookmarks.length },
  ];

  return (
    <section className="mx-auto w-full max-w-3xl">
      <div className="mb-6 flex flex-col gap-2 border-b border-border pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-normal tracking-tight text-text">
            {t('title')}
          </h1>
          <p className="mt-1.5 text-sm text-muted">{t('subtitle')}</p>
        </div>
        <Link
          href="/"
          className="text-sm text-muted underline-offset-4 transition-colors hover:text-accent hover:underline"
        >
          {t('backToRooms')}
        </Link>
      </div>

      {/* Tabs */}
      <nav
        aria-label={t('tabsAria')}
        className="mb-8 flex gap-5 overflow-x-auto border-b border-border"
      >
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              aria-current={active ? 'page' : undefined}
              className={`-mb-px inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 pb-2 text-sm transition-colors ${
                active
                  ? 'border-accent font-semibold text-accent'
                  : 'border-transparent text-muted hover:text-text'
              }`}
            >
              <span>{tab.label}</span>
              <span className="text-xs tabular-nums text-muted">
                ({tab.count})
              </span>
            </button>
          );
        })}
      </nav>

      {/* Tab content */}
      {activeTab === 'posts' && (
        posts.length === 0 ? (
          <div className="rounded-lg border border-border bg-card px-6 py-10 text-center">
            <p className="text-sm text-muted">{t('empty.posts')}</p>
          </div>
        ) : (
          <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
            {posts.map((post) => {
              const href = post.can_open
                ? `/rooms/${post.course_id}#post-${post.id}`
                : null;
              return (
                <li key={post.id} className="px-5 py-4">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
                    <span className="font-medium text-text">
                      {post.course_name}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="rounded-sm bg-soft-accent px-1.5 py-0.5 font-medium text-accent">
                      {tPosts(`categories.${post.category}`)}
                    </span>
                    {post.is_anonymous && (
                      <span className="italic text-muted">
                        {t('anonymousTag')}
                      </span>
                    )}
                    <span aria-hidden="true">·</span>
                    <time dateTime={post.created_at} suppressHydrationWarning>
                      {formatActivityDate(post.created_at, locale)}
                    </time>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">
                      {t('scoreLabel', { score: post.net_score })}
                    </span>
                  </div>

                  <div className="mt-1.5">
                    {href ? (
                      <Link
                        href={href}
                        className="text-base font-semibold text-text underline-offset-4 transition-colors hover:text-accent hover:underline"
                      >
                        {post.title}
                      </Link>
                    ) : (
                      <span className="text-base font-semibold text-text">
                        {post.title}
                      </span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )
      )}

      {activeTab === 'comments' && (
        comments.length === 0 ? (
          <div className="rounded-lg border border-border bg-card px-6 py-10 text-center">
            <p className="text-sm text-muted">{t('empty.comments')}</p>
          </div>
        ) : (
          <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
            {comments.map((comment) => {
              const href = comment.can_open
                ? `/rooms/${comment.course_id}#post-${comment.post_id}`
                : null;
              return (
                <li key={comment.id} className="px-5 py-4">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
                    <span className="font-medium text-text">
                      {comment.course_name}
                    </span>
                    <span aria-hidden="true">·</span>
                    {href ? (
                      <Link
                        href={href}
                        className="font-medium text-accent underline-offset-4 hover:underline"
                      >
                        {comment.post_title}
                      </Link>
                    ) : (
                      <span>{comment.post_title}</span>
                    )}
                    {comment.is_anonymous && (
                      <span className="italic text-muted">
                        {t('anonymousTag')}
                      </span>
                    )}
                    <span aria-hidden="true">·</span>
                    <time
                      dateTime={comment.created_at}
                      suppressHydrationWarning
                    >
                      {formatActivityDate(comment.created_at, locale)}
                    </time>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">
                      {t('scoreLabel', { score: comment.net_score })}
                    </span>
                  </div>

                  <p className="mt-2 line-clamp-3 whitespace-pre-wrap break-words text-sm leading-relaxed text-text">
                    {comment.body}
                  </p>
                </li>
              );
            })}
          </ul>
        )
      )}

      {activeTab === 'votes' && (
        votes.length === 0 ? (
          <div className="rounded-lg border border-border bg-card px-6 py-10 text-center">
            <p className="text-sm text-muted">{t('empty.votes')}</p>
          </div>
        ) : (
          <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
            {votes.map((vote) => {
              const href =
                vote.can_open && vote.course_id && vote.post_id
                  ? `/rooms/${vote.course_id}#post-${vote.post_id}`
                  : null;
              const isUp = vote.vote_value === 1;
              return (
                <li key={vote.id} className="px-5 py-4">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
                    <span
                      className={`inline-flex items-center gap-1 rounded-sm px-1.5 py-0.5 font-semibold ${
                        isUp
                          ? 'bg-soft-accent text-accent'
                          : 'bg-error-soft text-error'
                      }`}
                    >
                      {isUp ? (
                        <ArrowUp className="h-3 w-3" aria-hidden="true" />
                      ) : (
                        <ArrowDown className="h-3 w-3" aria-hidden="true" />
                      )}
                      {isUp ? t('upvoted') : t('downvoted')}
                    </span>
                    <span>
                      {vote.target_type === 'comment'
                        ? t('itemTypes.comment')
                        : t('itemTypes.post')}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-medium text-text">
                      {vote.course_name}
                    </span>
                    <span aria-hidden="true">·</span>
                    <time dateTime={vote.voted_at} suppressHydrationWarning>
                      {formatActivityDate(vote.voted_at, locale)}
                    </time>
                  </div>

                  <div className="mt-1.5">
                    {href ? (
                      <Link
                        href={href}
                        className="text-sm font-semibold text-text underline-offset-4 transition-colors hover:text-accent hover:underline"
                      >
                        {vote.post_title}
                      </Link>
                    ) : (
                      <span className="text-sm font-semibold text-text">
                        {vote.post_title}
                      </span>
                    )}
                  </div>

                  {vote.preview_text.trim().length > 0 && (
                    <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted">
                      {vote.preview_text}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        )
      )}

      {activeTab === 'bookmarks' && (
        bookmarks.length === 0 ? (
          <div className="rounded-lg border border-border bg-card px-6 py-10 text-center">
            <p className="text-sm text-muted">{t('empty.bookmarks')}</p>
          </div>
        ) : (
          <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
            {bookmarks.map((item) => {
              const href = item.can_open
                ? `/rooms/${item.course_id}#post-${item.post_id}`
                : null;
              const authorLabel = item.is_anonymous
                ? item.is_own
                  ? tPosts('authorYouAnonymous')
                  : tPosts('authorAnonymous')
                : item.author_display_name?.trim() || tPosts('fallbackAuthor');

              return (
                <li key={item.post_id} className="px-5 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
                        <span className="font-medium text-text">
                          {item.course_name}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="rounded-sm bg-soft-accent px-1.5 py-0.5 font-medium text-accent">
                          {tPosts(`categories.${item.category}`)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{authorLabel}</span>
                        <span aria-hidden="true">·</span>
                        <time
                          dateTime={item.post_created_at}
                          suppressHydrationWarning
                        >
                          {formatActivityDate(item.post_created_at, locale)}
                        </time>
                      </div>

                      <div className="mt-1.5">
                        {href ? (
                          <Link
                            href={href}
                            className="text-base font-semibold text-text underline-offset-4 transition-colors hover:text-accent hover:underline"
                          >
                            {item.title}
                          </Link>
                        ) : (
                          <span className="text-base font-semibold text-text">
                            {item.title}
                          </span>
                        )}
                      </div>

                      {item.body.trim().length > 0 && (
                        <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-muted">
                          {item.body}
                        </p>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleRemoveBookmark(item)}
                      disabled={removingIds.includes(item.post_id)}
                      aria-label={tBookmarks('removeAria')}
                      aria-pressed="true"
                      title={tBookmarks('removeAria')}
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-error transition-colors hover:bg-error-soft disabled:opacity-60"
                    >
                      <Bookmark
                        className="h-4 w-4 fill-current"
                        aria-hidden="true"
                      />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )
      )}

      {toast && (
        <div
          key={toast.id}
          role="status"
          aria-live="polite"
          className={`fixed bottom-5 left-1/2 z-50 max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-md border px-4 py-2.5 text-center text-sm font-medium shadow-sm ${
            toast.isError
              ? 'border-error bg-error-soft text-error'
              : 'border-border bg-card text-text'
          }`}
        >
          {toast.message}
        </div>
      )}
    </section>
  );
}
