'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { LeaveRoomButton } from '@/components/LeaveRoomButton';
import { PhotoLightbox } from '@/components/PhotoLightbox';
import { PostComposer } from '@/components/PostComposer';
import { PostItem } from '@/components/PostItem';
import type { PostFile, RoomPost } from '@/lib/types';

export function RoomFeedView({
  courseId,
  courseName,
  memberCount,
  initialPosts,
  currentUserId,
  isMember,
  isAdmin,
}: {
  courseId: string;
  courseName: string;
  memberCount: number;
  initialPosts: RoomPost[];
  currentUserId: string;
  isMember: boolean;
  isAdmin: boolean;
}) {
  const tRoom = useTranslations('room');
  const tPosts = useTranslations('room.posts');

  const [isComposerOpen, setIsComposerOpen] = useState(false);
  const [selectedWeek, setSelectedWeek] = useState<string>('');
  const [selectedTopic, setSelectedTopic] = useState<string>('');
  const [lightbox, setLightbox] = useState<{
    photos: PostFile[];
    index: number;
  } | null>(null);

  const usedWeeks = useMemo(() => {
    const set = new Set<number>();
    for (const post of initialPosts) {
      set.add(post.week);
    }
    return Array.from(set).sort((a, b) => a - b);
  }, [initialPosts]);

  const usedTopics = useMemo(() => {
    const map = new Map<string, string>();
    for (const post of initialPosts) {
      const key = post.topic.trim().toLowerCase();
      if (key && !map.has(key)) {
        map.set(key, post.topic.trim());
      }
    }
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
  }, [initialPosts]);

  const filteredPosts = useMemo(() => {
    return initialPosts.filter((post) => {
      if (selectedWeek && post.week !== Number(selectedWeek)) {
        return false;
      }
      if (
        selectedTopic &&
        post.topic.trim().toLowerCase() !== selectedTopic.trim().toLowerCase()
      ) {
        return false;
      }
      return true;
    });
  }, [initialPosts, selectedTopic, selectedWeek]);

  const hasActiveFilters = Boolean(selectedWeek || selectedTopic);

  return (
    <section className="mx-auto w-full max-w-3xl">
      <div className="mb-6">
        <Link
          href="/"
          className="text-sm text-muted underline-offset-4 transition-colors hover:text-accent hover:underline"
        >
          {tRoom('backToRooms')}
        </Link>
      </div>

      {/* Room header */}
      <div className="flex flex-col gap-4 border-b border-border pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-normal tracking-tight text-text sm:text-4xl">
            {courseName}
          </h1>
          <p className="mt-2 text-sm text-muted">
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
          existingTopics={usedTopics}
          onSuccess={() => setIsComposerOpen(false)}
          onCancel={() => setIsComposerOpen(false)}
        />
      )}

      {/* Week & Topic filters */}
      {initialPosts.length > 0 && (
        <div className="mt-6 flex flex-col gap-3 border-b border-border pb-6 sm:flex-row sm:items-end">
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

          <div className="flex-1 space-y-1">
            <label
              htmlFor="filter-topic"
              className="block text-xs font-medium text-muted"
            >
              {tPosts('filterTopicLabel')}
            </label>
            <select
              id="filter-topic"
              value={selectedTopic}
              onChange={(e) => setSelectedTopic(e.target.value)}
              className="block min-h-10 w-full rounded-md border border-border bg-card px-3 py-2 text-sm text-text focus:border-accent focus:outline-none"
            >
              <option value="">{tPosts('filterAllTopics')}</option>
              {usedTopics.map((topic) => (
                <option key={topic} value={topic}>
                  {topic}
                </option>
              ))}
            </select>
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setSelectedWeek('');
                setSelectedTopic('');
              }}
              className="min-h-10 shrink-0 rounded-md border border-border bg-card px-3.5 py-2 text-xs font-medium text-muted transition-colors hover:border-accent hover:text-text"
            >
              {tPosts('clearFilters')}
            </button>
          )}
        </div>
      )}

      {/* Feed */}
      {initialPosts.length === 0 ? (
        <div className="mt-10 rounded-lg border border-border bg-card px-6 py-10 sm:px-10 sm:py-12">
          <h2 className="text-lg font-semibold text-text">
            {tPosts('emptyTitle')}
          </h2>
          <p className="mt-2 max-w-md text-sm leading-relaxed text-muted">
            {tPosts('emptyDescription')}
          </p>
        </div>
      ) : filteredPosts.length === 0 ? (
        <div className="mt-8 rounded-lg border border-border bg-card px-6 py-8">
          <h2 className="text-base font-semibold text-text">
            {tPosts('emptyFilteredTitle')}
          </h2>
          <p className="mt-1.5 text-sm text-muted">
            {tPosts('emptyFilteredDescription')}
          </p>
          <button
            type="button"
            onClick={() => {
              setSelectedWeek('');
              setSelectedTopic('');
            }}
            className="mt-4 min-h-10 rounded-md border border-border bg-bg px-4 py-2 text-xs font-semibold text-accent transition-colors hover:border-accent"
          >
            {tPosts('clearFilters')}
          </button>
        </div>
      ) : (
        <div className="divide-y divide-border">
          {filteredPosts.map((post) => (
            <PostItem
              key={post.id}
              post={post}
              courseId={courseId}
              currentUserId={currentUserId}
              isMember={isMember}
              isAdmin={isAdmin}
              existingTopics={usedTopics}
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
    </section>
  );
}
