'use client';

import { useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { ChevronLeft, ChevronRight, ExternalLink, X } from 'lucide-react';
import type { PostFile } from '@/lib/types';
import { getDisplayFileName } from '@/lib/validation';

export function PhotoLightbox({
  photos,
  activeIndex,
  onClose,
  onChangeIndex,
}: {
  photos: PostFile[];
  activeIndex: number;
  onClose: () => void;
  onChangeIndex: (nextIndex: number) => void;
}) {
  const tCommon = useTranslations('common');
  const tPosts = useTranslations('room.posts');

  const current = photos[activeIndex];
  const hasMultiple = photos.length > 1;

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onClose();
      } else if (hasMultiple && event.key === 'ArrowLeft') {
        onChangeIndex((activeIndex - 1 + photos.length) % photos.length);
      } else if (hasMultiple && event.key === 'ArrowRight') {
        onChangeIndex((activeIndex + 1) % photos.length);
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [activeIndex, hasMultiple, onChangeIndex, onClose, photos.length]);

  if (!current) return null;

  const fileUrl = `/api/files/${current.id}`;
  const fileName = getDisplayFileName(current.storage_path);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={fileName}
      onClick={onClose}
      className="fixed inset-0 z-50 flex flex-col bg-bg/95 p-4 backdrop-blur-xs sm:p-8"
    >
      {/* Top controls */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="mx-auto flex w-full max-w-4xl items-center justify-between gap-4 border-b border-border pb-3"
      >
        <div className="flex min-w-0 items-center gap-3">
          {hasMultiple && (
            <span className="shrink-0 text-xs font-medium text-muted">
              {tPosts('photoCounter', {
                current: activeIndex + 1,
                total: photos.length,
              })}
            </span>
          )}
          <span className="truncate text-sm text-text">{fileName}</span>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <a
            href={fileUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium text-text transition-colors hover:border-accent hover:text-accent"
          >
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">{tPosts('openOriginal')}</span>
          </a>

          <button
            type="button"
            onClick={onClose}
            aria-label={tCommon('close')}
            className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-md border border-border bg-card text-text transition-colors hover:border-accent hover:text-accent"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Main image */}
      <div className="relative mx-auto flex w-full max-w-4xl flex-1 items-center justify-center py-4">
        {hasMultiple && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onChangeIndex((activeIndex - 1 + photos.length) % photos.length);
            }}
            aria-label={tPosts('previousPhoto')}
            className="absolute left-0 z-10 inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border border-border bg-card/90 text-text transition-colors hover:border-accent hover:text-accent"
          >
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          </button>
        )}

        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={fileUrl}
          alt={fileName}
          onClick={(e) => e.stopPropagation()}
          className="max-h-[78dvh] max-w-full rounded-md border border-border bg-card object-contain"
        />

        {hasMultiple && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onChangeIndex((activeIndex + 1) % photos.length);
            }}
            aria-label={tPosts('nextPhoto')}
            className="absolute right-0 z-10 inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border border-border bg-card/90 text-text transition-colors hover:border-accent hover:text-accent"
          >
            <ChevronRight className="h-5 w-5" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}
