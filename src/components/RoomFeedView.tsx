'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { toggleBookmarkAction } from '@/app/actions/votes';
import { BackButton } from '@/components/BackButton';
import { LeaveRoomButton } from '@/components/LeaveRoomButton';
import { PhotoLightbox } from '@/components/PhotoLightbox';
import { PostComposer } from '@/components/PostComposer';
import { PostItem } from '@/components/PostItem';
import {
  POST_CATEGORIES,
  type FeedSortOption,
  type PostCategory,
  type PostFile,
  type RoomPost,
  type VoteValue,
} from '@/lib/types';

export function RoomFeedView({
  courseId,
  courseName,
  professorName,
  memberCount,
  initialPosts,
  reportedPostIds,
  reportedCommentIds,
  initialBookmarkedPostIds,
  isMember,
  canModerate,
  canSeeAnonymous,
}: {
  courseId: string;
  courseName: string;
  professorName: string;
  memberCount: number;
  initialPosts: RoomPost[];
  reportedPostIds: string[];
  reportedCommentIds: string[];
  initialBookmarkedPostIds: string[];
  isMember: boolean;
  canModerate: boolean;
  canSeeAnonymous: boolean;
}) {
  const tRoom = useTranslations('room');
  const tPosts = useTranslations('room.posts');
  const tBookmarks = useTranslations('bookmarks');

  const [posts, setPosts] = useState<RoomPost[]>(initialPosts);
  const [isComposerOpen, setIsComposerOpen] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<string>('');
  const [selectedWeek, setSelectedWeek] = useState<string>('');
  const [sortBy, setSortBy] = useState<FeedSortOption>('newest');
  const [bookmarkedIds, setBookmarkedIds] = useState<string[]>(
    initialBookmarkedPostIds
  );
  const [pendingBookmarkIds, setPendingBookmarkIds] = useState<string[]>([]);
  const [toast, setToast] = useState<{
    id: number;
    message: string;
    isError?: boolean;
  } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const [lightbox, setLightbox] = useState<{
    photos: PostFile[];
    index: number;
  } | null>(null);

  useEffect(() => {
    setPosts(initialPosts);
  }, [initialPosts]);

  useEffect(() => {
    setBookmarkedIds(initialBookmarkedPostIds);
  }, [initialBookmarkedPostIds]);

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

  function handlePostVoteChange(
    postId: string,
    netScore: number,
    userVote: VoteValue
  ) {
    setPosts((prev) =>
      prev.map((post) =>
        post.id === postId
          ? { ...post, net_score: netScore, user_vote: userVote }
          : post
      )
    );
  }

  async function handleToggleBookmark(postId: string) {
    if (!isMember || pendingBookmarkIds.includes(postId)) return;

    const currentlyBookmarked = bookmarkedIds.includes(postId);
    const nextBookmarked = !currentlyBookmarked;

    setBookmarkedIds((prev) =>
      nextBookmarked
        ? prev.includes(postId)
          ? prev
          : [...prev, postId]
        : prev.filter((id) => id !== postId)
    );
    showToast(
      nextBookmarked ? tBookmarks('toastAdded') : tBookmarks('toastRemoved')
    );

    setPendingBookmarkIds((prev) => [...prev, postId]);
    const result = await toggleBookmarkAction({
      courseId,
      postId,
      bookmarked: nextBookmarked,
    });
    setPendingBookmarkIds((prev) => prev.filter((id) => id !== postId));

    if (!result.ok) {
      setBookmarkedIds((prev) =>
        currentlyBookmarked
          ? prev.includes(postId)
            ? prev
            : [...prev, postId]
          : prev.filter((id) => id !== postId)
      );
      showToast(tBookmarks('toastError'), true);
    }
  }

  const usedWeeks = useMemo(() => {
    const set = new Set<number>();
    for (const post of posts) {
      if (post.week !== null) {
        set.add(post.week);
      }
    }
    return Array.from(set).sort((a, b) => a - b);
  }, [posts]);

  const visiblePosts = useMemo(() => {
    const bookmarkedSet = new Set(bookmarkedIds);

    const filtered = posts.filter((post) => {
      if (sortBy === 'bookmarked' && !bookmarkedSet.has(post.id)) {
        return false;
      }
      if (
        selectedCategory &&
        post.category !== (selectedCategory as PostCategory)
      ) {
        return false;
      }
      if (selectedWeek && post.week !== Number(selectedWeek)) {
        return false;
      }
      return true;
    });

    if (sortBy === 'top') {
      return [...filtered].sort((a, b) => {
        if (b.net_score !== a.net_score) {
          return b.net_score - a.net_score;
        }
        return (
          new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
        );
      });
    }

    // Both 'newest' and 'bookmarked' are sorted newest first
    return [...filtered].sort(
      (a, b) =>
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
  }, [posts, bookmarkedIds, selectedCategory, selectedWeek, sortBy]);

  const hasWeeksInRoom = usedWeeks.length > 0;
  const hasActiveFilters = Boolean(
    selectedCategory || selectedWeek || sortBy === 'bookmarked'
  );

  function clearFilters() {
    setSelectedCategory('');
    setSelectedWeek('');
    if (sortBy === 'bookmarked') {
      setSortBy('newest');
    }
  }

  return (
    <section className="mx-auto w-full max-w-3xl">
      <div className="mb-5">
        <BackButton fallbackHref="/" />
      </div>

      {/* Room header */}
      <div className="flex flex-col gap-4 border-b border-border pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-normal tracking-tight text-text sm:text-4xl">
            {courseName}
          </h1>
          {professorName.trim().length > 0 && (
            <p className="mt-1.5 text-sm font-medium text-muted sm:text-base">
              {professorName}
            </p>
          )}
          <p className="mt-1.5 text-sm text-muted">
            {tRoom('memberCount', { count: memberCount })}
          </p>
        </div>

        {isMember && (
          <button
            type="button"
            onClick={() => setIsComposerOpen((prev) => !prev)}
            className="min-h-11 w-fit shrink-0 rounded-md bg-accent px-4 py-2 text-sm font-semibold text-on-accent transition-colors hover:bg-accent-hover"
          >
            {isComposerOpen ? tPosts('closeForm') : tPosts('newPost')}
          </button>
        )}
      </div>

      {/* New Post form */}
      {isMember && isComposerOpen && (
        <PostComposer
          courseId={courseId}
          onSuccess={() => setIsComposerOpen(false)}
          onCancel={() => setIsComposerOpen(false)}
        />
      )}

      {/* Sort, Category & optional Week filters */}
      {posts.length > 0 && (
        <div className="mt-6 flex flex-col gap-3 border-b border-border pb-6 sm:flex-row sm:items-end">
          <div className="flex-1 space-y-1">
            <label
              htmlFor="sort-posts"
              className="block text-xs font-medium text-muted"
            >
              {tPosts('sortLabel')}
            </label>
            <select
              id="sort-posts"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as FeedSortOption)}
              className="block min-h-10 w-full rounded-md border border-border bg-card px-3 py-2 text-sm text-text focus:border-accent focus:outline-none"
            >
              <option value="newest">{tPosts('sortOptions.newest')}</option>
              <option value="top">{tPosts('sortOptions.top')}</option>
              {isMember && (
                <option value="bookmarked">
                  {tPosts('sortOptions.bookmarked')}
                </option>
              )}
            </select>
          </div>

          <div className="flex-1 space-y-1">
            <label
              htmlFor="filter-category"
              className="block text-xs font-medium text-muted"
            >
              {tPosts('filterCategoryLabel')}
            </label>
            <select
              id="filter-category"
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="block min-h-10 w-full rounded-md border border-border bg-card px-3 py-2 text-sm text-text focus:border-accent focus:outline-none"
            >
              <option value="">{tPosts('filterAllCategories')}</option>
              {POST_CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {tPosts(`categories.${category}`)}
                </option>
              ))}
            </select>
          </div>

          {hasWeeksInRoom && (
            <div className="flex-1 space-y-1">
              <label
                htmlFor="filter-week"
                className="block text-xs font-medium text-muted"
              >
                {tPosts('filterWeekLabel')}
              </label>
              <select
                id="filter-week"
                value={selectedWeek}
                onChange={(e) => setSelectedWeek(e.target.value)}
                className="block min-h-10 w-full rounded-md border border-border bg-card px-3 py-2 text-sm text-text focus:border-accent focus:outline-none"
              >
                <option value="">{tPosts('filterAllWeeks')}</option>
                {usedWeeks.map((week) => (
                  <option key={week} value={week}>
                    {tPosts('weekLabel', { week })}
                  </option>
                ))}
              </select>
            </div>
          )}

          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="min-h-10 shrink-0 rounded-md border border-border bg-card px-3.5 py-2 text-xs font-medium text-muted transition-colors hover:border-accent hover:text-text"
            >
              {tPosts('clearFilters')}
            </button>
          )}
        </div>
      )}

      {/* Feed */}
      {posts.length === 0 ? (
        <div className="mt-10 rounded-lg border border-border bg-card px-6 py-10 sm:px-10 sm:py-12">
          <h2 className="text-lg font-semibold text-text">
            {tPosts('emptyTitle')}
          </h2>
          <p className="mt-2 max-w-md text-sm leading-relaxed text-muted">
            {tPosts('emptyDescription')}
          </p>
        </div>
      ) : visiblePosts.length === 0 ? (
        <div className="mt-8 rounded-lg border border-border bg-card px-6 py-8">
          <h2 className="text-base font-semibold text-text">
            {sortBy === 'bookmarked' && !selectedCategory && !selectedWeek
              ? tPosts('emptyBookmarkedTitle')
              : tPosts('emptyFilteredTitle')}
          </h2>
          <p className="mt-1.5 text-sm text-muted">
            {sortBy === 'bookmarked' && !selectedCategory && !selectedWeek
              ? tPosts('emptyBookmarkedDescription')
              : tPosts('emptyFilteredDescription')}
          </p>
          <button
            type="button"
            onClick={clearFilters}
            className="mt-4 min-h-10 rounded-md border border-border bg-bg px-4 py-2 text-xs font-semibold text-accent transition-colors hover:border-accent"
          >
            {tPosts('clearFilters')}
          </button>
        </div>
      ) : (
        <div className="divide-y divide-border">
          {visiblePosts.map((post) => (
            <PostItem
              key={post.id}
              post={post}
              courseId={courseId}
              isMember={isMember}
              canModerate={canModerate}
              canSeeAnonymous={canSeeAnonymous}
              initialReported={reportedPostIds.includes(post.id)}
              reportedCommentIds={reportedCommentIds}
              isBookmarked={bookmarkedIds.includes(post.id)}
              bookmarkPending={pendingBookmarkIds.includes(post.id)}
              onToggleBookmark={(id) => void handleToggleBookmark(id)}
              onVoteChange={handlePostVoteChange}
              onOpenPhotos={(photos, index) => setLightbox({ photos, index })}
            />
          ))}
        </div>
      )}

      {/* Leave room (for members) */}
      {isMember && (
        <div className="mt-12 border-t border-border pt-6">
          <LeaveRoomButton courseId={courseId} courseName={courseName} />
        </div>
      )}

      {/* Photo lightbox modal */}
      {lightbox && (
        <PhotoLightbox
          photos={lightbox.photos}
          activeIndex={lightbox.index}
          onClose={() => setLightbox(null)}
          onChangeIndex={(nextIndex) =>
            setLightbox((prev) =>
              prev ? { ...prev, index: nextIndex } : null
            )
          }
        />
      )}

      {/* Bookmark toast */}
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
