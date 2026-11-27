'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import {
  Bookmark,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Paperclip,
  X,
} from 'lucide-react';
import {
  deletePostAction,
  updatePostAction,
  type UploadedFilePayload,
} from '@/app/actions/posts';
import { CommentSection } from '@/components/CommentSection';
import { ReportForm } from '@/components/ReportControl';
import { VoteControl } from '@/components/VoteControl';
import type { Locale } from '@/i18n/config';
import { prepareFileForUpload } from '@/lib/image-resize';
import { createClient } from '@/lib/supabase/client';
import {
  categorySupportsWeek,
  COURSE_FILES_BUCKET,
  isImageMimeType,
  MAX_FILES_PER_POST,
  POST_CATEGORIES,
  type AllowedUploadMimeType,
  type PostCategory,
  type PostFile,
  type RoomPost,
  type VoteValue,
} from '@/lib/types';
import {
  formatFileSize,
  getDisplayFileName,
  isValidOptionalWeek,
  MAX_POST_BODY_LENGTH,
  MAX_POST_TITLE_LENGTH,
  MAX_WEEK,
  MIN_WEEK,
  sanitizeStorageFileName,
} from '@/lib/validation';

interface StagedNewFile {
  id: string;
  file: File;
  mimeType: AllowedUploadMimeType;
}

const WEEK_NUMBERS = Array.from(
  { length: MAX_WEEK - MIN_WEEK + 1 },
  (_, index) => MIN_WEEK + index
);

function formatPostDate(iso: string, locale: Locale): string {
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

export function PostItem({
  post,
  courseId,
  isMember,
  canModerate,
  canSeeAnonymous,
  initialReported,
  reportedCommentIds,
  isBookmarked,
  bookmarkPending = false,
  onToggleBookmark,
  onVoteChange,
  onOpenPhotos,
}: {
  post: RoomPost;
  courseId: string;
  isMember: boolean;
  canModerate: boolean;
  canSeeAnonymous: boolean;
  initialReported: boolean;
  reportedCommentIds: string[];
  isBookmarked: boolean;
  bookmarkPending?: boolean;
  onToggleBookmark: (postId: string) => void;
  onVoteChange: (postId: string, netScore: number, userVote: VoteValue) => void;
  onOpenPhotos: (photos: PostFile[], startIndex: number) => void;
}) {
  const tPosts = useTranslations('room.posts');
  const tReport = useTranslations('report');
  const tBookmarks = useTranslations('bookmarks');
  const tCommon = useTranslations('common');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const editFileInputRef = useRef<HTMLInputElement>(null);

  const isAuthor = post.is_own;
  const canEdit = isAuthor && isMember;
  const canDelete = isAuthor || canModerate;
  const canReport = isMember && !isAuthor;

  const authorLabel = post.is_anonymous
    ? post.is_own
      ? tPosts('authorYouAnonymous')
      : canSeeAnonymous && post.author_display_name?.trim()
        ? tPosts('authorNameAnonymous', {
            name: post.author_display_name.trim(),
          })
        : tPosts('authorAnonymous')
    : post.author_display_name?.trim() || tPosts('fallbackAuthor');

  const photos = post.files.filter((f) => isImageMimeType(f.file_type));
  const pdfs = post.files.filter((f) => f.file_type === 'application/pdf');

  const isEdited =
    new Date(post.updated_at).getTime() - new Date(post.created_at).getTime() >
    10_000;

  // Report state
  const [hasReported, setHasReported] = useState(initialReported);
  const [isReporting, setIsReporting] = useState(false);

  // Delete state
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Edit state
  const [isEditing, setIsEditing] = useState(false);
  const [editTitle, setEditTitle] = useState(post.title);
  const [editBody, setEditBody] = useState(post.body);
  const [editCategory, setEditCategory] = useState<PostCategory>(post.category);
  const [editWeek, setEditWeek] = useState(
    post.week !== null ? String(post.week) : ''
  );
  const [removedFileIds, setRemovedFileIds] = useState<string[]>([]);
  const [newFiles, setNewFiles] = useState<StagedNewFile[]>([]);
  const [editErrorKey, setEditErrorKey] = useState<string | null>(null);
  const [editDebug, setEditDebug] = useState<string | null>(null);
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  const showEditWeekField = categorySupportsWeek(editCategory);
  const remainingExistingFiles = post.files.filter(
    (f) => !removedFileIds.includes(f.id)
  );
  const totalEditFileCount = remainingExistingFiles.length + newFiles.length;

  function startEdit() {
    setEditTitle(post.title);
    setEditBody(post.body);
    setEditCategory(post.category);
    setEditWeek(post.week !== null ? String(post.week) : '');
    setRemovedFileIds([]);
    setNewFiles([]);
    setEditErrorKey(null);
    setEditDebug(null);
    setConfirmingDelete(false);
    setIsEditing(true);
  }

  function cancelEdit() {
    setIsEditing(false);
    setRemovedFileIds([]);
    setNewFiles([]);
    setEditErrorKey(null);
    setEditDebug(null);
  }

  function handleEditCategoryChange(nextCategory: PostCategory) {
    setEditCategory(nextCategory);
    if (!categorySupportsWeek(nextCategory)) {
      setEditWeek('');
    }
  }

  async function handleEditFileSelect(
    event: React.ChangeEvent<HTMLInputElement>
  ) {
    const selected = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (selected.length === 0) return;

    setEditErrorKey(null);
    setEditDebug(null);

    if (totalEditFileCount + selected.length > MAX_FILES_PER_POST) {
      setEditErrorKey('tooManyFiles');
      return;
    }

    const nextItems: StagedNewFile[] = [];
    for (const rawFile of selected) {
      const prepared = await prepareFileForUpload(rawFile);
      if (!prepared.ok) {
        if (prepared.error === 'invalidType') setEditErrorKey('invalidFileType');
        else if (prepared.error === 'tooLarge') setEditErrorKey('fileTooLarge');
        else setEditErrorKey('resizeFailed');
        return;
      }
      nextItems.push({
        id: crypto.randomUUID(),
        file: prepared.file,
        mimeType: prepared.mimeType,
      });
    }

    setNewFiles((prev) => [...prev, ...nextItems]);
  }

  async function handleSaveEdit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setEditErrorKey(null);
    setEditDebug(null);

    const trimmedTitle = editTitle.trim();
    const parsedWeek =
      showEditWeekField && editWeek !== '' ? Number(editWeek) : null;

    if (!trimmedTitle) {
      setEditErrorKey('titleRequired');
      return;
    }
    if (trimmedTitle.length > MAX_POST_TITLE_LENGTH) {
      setEditErrorKey('titleTooLong');
      return;
    }
    if (editBody.length > MAX_POST_BODY_LENGTH) {
      setEditErrorKey('bodyTooLong');
      return;
    }
    if (!isValidOptionalWeek(parsedWeek)) {
      setEditErrorKey('weekInvalid');
      return;
    }
    if (totalEditFileCount > MAX_FILES_PER_POST) {
      setEditErrorKey('tooManyFiles');
      return;
    }

    setIsSavingEdit(true);

    const uploadedPaths: string[] = [];
    const uploadedPayloads: UploadedFilePayload[] = [];

    if (newFiles.length > 0) {
      const supabase = createClient();

      for (const item of newFiles) {
        const safeName = sanitizeStorageFileName(
          post.is_anonymous ? 'attachment' : item.file.name,
          item.mimeType
        );
        const storagePath = `${courseId}/${post.id}/${crypto.randomUUID()}-${safeName}`;

        const { error: uploadError } = await supabase.storage
          .from(COURSE_FILES_BUCKET)
          .upload(storagePath, item.file, {
            contentType: item.mimeType,
            upsert: false,
          });

        if (uploadError) {
          if (uploadedPaths.length > 0) {
            await supabase.storage
              .from(COURSE_FILES_BUCKET)
              .remove(uploadedPaths);
          }
          setIsSavingEdit(false);
          setEditErrorKey('uploadFailed');
          if (process.env.NODE_ENV === 'development') {
            setEditDebug(uploadError.message);
          }
          return;
        }

        uploadedPaths.push(storagePath);
        uploadedPayloads.push({
          storagePath,
          fileType: item.mimeType,
          size: item.file.size,
        });
      }
    }

    const result = await updatePostAction({
      courseId,
      postId: post.id,
      title: trimmedTitle,
      body: editBody,
      week: parsedWeek,
      category: editCategory,
      removedFileIds,
      addedFiles: uploadedPayloads,
    });

    if (!result.ok) {
      if (uploadedPaths.length > 0) {
        const supabase = createClient();
        await supabase.storage.from(COURSE_FILES_BUCKET).remove(uploadedPaths);
      }
      setIsSavingEdit(false);
      setEditErrorKey(result.errorKey ?? 'updateFailed');
      setEditDebug(result.debugMessage ?? null);
      return;
    }

    setIsSavingEdit(false);
    setIsEditing(false);
    router.refresh();
  }

  async function handleConfirmDelete() {
    setIsDeleting(true);
    setDeleteError(null);

    const result = await deletePostAction({
      courseId,
      postId: post.id,
    });

    if (!result.ok) {
      setIsDeleting(false);
      setDeleteError(tPosts('errors.deleteFailed'));
      return;
    }

    setIsDeleting(false);
    setConfirmingDelete(false);
    router.refresh();
  }

  if (isEditing) {
    return (
      <article className="py-7">
        <form
          onSubmit={handleSaveEdit}
          className="space-y-4 rounded-lg border border-border bg-card p-5"
          noValidate
        >
          {/* Category chips */}
          <div className="space-y-2">
            <span className="block text-sm font-medium text-text">
              {tPosts('categoryLabel')}
            </span>
            <div
              role="group"
              aria-label={tPosts('categoryLabel')}
              className="flex flex-wrap gap-2"
            >
              {POST_CATEGORIES.map((option) => {
                const active = editCategory === option;
                return (
                  <button
                    key={option}
                    type="button"
                    disabled={isSavingEdit}
                    onClick={() => handleEditCategoryChange(option)}
                    aria-pressed={active}
                    className={`min-h-9 rounded-md border px-3 py-1.5 text-xs transition-colors sm:text-sm ${
                      active
                        ? 'border-accent bg-soft-accent font-semibold text-accent'
                        : 'border-border bg-bg text-muted hover:border-accent hover:text-text'
                    }`}
                  >
                    {tPosts(`categories.${option}`)}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor={`edit-title-${post.id}`}
              className="block text-sm font-medium text-text"
            >
              {tPosts('titleLabel')}
            </label>
            <input
              id={`edit-title-${post.id}`}
              type="text"
              maxLength={MAX_POST_TITLE_LENGTH}
              required
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              className="block min-h-11 w-full rounded-md border border-border bg-bg px-3.5 py-2 text-base text-text focus:border-accent focus:outline-none sm:text-sm"
            />
          </div>

          {showEditWeekField && (
            <div className="space-y-1.5 sm:max-w-xs">
              <label
                htmlFor={`edit-week-${post.id}`}
                className="block text-sm font-medium text-text"
              >
                {tPosts('weekOptionalLabel')}
              </label>
              <select
                id={`edit-week-${post.id}`}
                value={editWeek}
                onChange={(e) => setEditWeek(e.target.value)}
                className="block min-h-11 w-full rounded-md border border-border bg-bg px-3.5 py-2 text-base text-text focus:border-accent focus:outline-none sm:text-sm"
              >
                <option value="">{tPosts('weekNoneOption')}</option>
                {WEEK_NUMBERS.map((num) => (
                  <option key={num} value={num}>
                    {tPosts('weekLabel', { week: num })}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor={`edit-body-${post.id}`}
              className="block text-sm font-medium text-text"
            >
              {tPosts('bodyLabel')}
            </label>
            <textarea
              id={`edit-body-${post.id}`}
              rows={5}
              maxLength={MAX_POST_BODY_LENGTH}
              value={editBody}
              onChange={(e) => setEditBody(e.target.value)}
              className="block w-full rounded-md border border-border bg-bg px-3.5 py-2.5 text-base leading-relaxed text-text focus:border-accent focus:outline-none sm:text-sm"
            />
          </div>

          {/* Manage files during edit */}
          <div className="space-y-3 border-t border-border pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-medium text-text">
                {tPosts('existingFilesLabel')} ({totalEditFileCount}/
                {MAX_FILES_PER_POST})
              </span>

              <input
                ref={editFileInputRef}
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp,application/pdf"
                onChange={(e) => void handleEditFileSelect(e)}
                className="hidden"
              />

              <button
                type="button"
                disabled={isSavingEdit || totalEditFileCount >= MAX_FILES_PER_POST}
                onClick={() => editFileInputRef.current?.click()}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-border bg-bg px-3 py-1.5 text-xs font-semibold text-text transition-colors hover:border-accent hover:text-accent disabled:opacity-50"
              >
                <Paperclip className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{tPosts('chooseFiles')}</span>
              </button>
            </div>

            {remainingExistingFiles.length > 0 && (
              <ul className="divide-y divide-border rounded-md border border-border bg-bg">
                {remainingExistingFiles.map((file) => (
                  <li
                    key={file.id}
                    className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      {isImageMimeType(file.file_type) ? (
                        <ImageIcon
                          className="h-4 w-4 shrink-0 text-accent"
                          aria-hidden="true"
                        />
                      ) : (
                        <FileText
                          className="h-4 w-4 shrink-0 text-accent"
                          aria-hidden="true"
                        />
                      )}
                      <span className="truncate font-medium text-text">
                        {getDisplayFileName(file.storage_path)}
                      </span>
                      <span className="shrink-0 text-muted">
                        {formatFileSize(file.size)}
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={isSavingEdit}
                      onClick={() =>
                        setRemovedFileIds((prev) => [...prev, file.id])
                      }
                      aria-label={tPosts('removeFile')}
                      className="inline-flex min-h-8 min-w-8 shrink-0 items-center justify-center rounded-md text-muted hover:text-error"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {newFiles.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-xs text-muted">{tPosts('newFilesLabel')}</p>
                <ul className="divide-y divide-border rounded-md border border-border bg-bg">
                  {newFiles.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        {isImageMimeType(item.mimeType) ? (
                          <ImageIcon
                            className="h-4 w-4 shrink-0 text-accent"
                            aria-hidden="true"
                          />
                        ) : (
                          <FileText
                            className="h-4 w-4 shrink-0 text-accent"
                            aria-hidden="true"
                          />
                        )}
                        <span className="truncate font-medium text-text">
                          {item.file.name}
                        </span>
                        <span className="shrink-0 text-muted">
                          {formatFileSize(item.file.size)}
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={isSavingEdit}
                        onClick={() =>
                          setNewFiles((prev) =>
                            prev.filter((f) => f.id !== item.id)
                          )
                        }
                        aria-label={tPosts('removeFile')}
                        className="inline-flex min-h-8 min-w-8 shrink-0 items-center justify-center rounded-md text-muted hover:text-error"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {editErrorKey && (
            <div
              role="alert"
              className="space-y-1 border-l-2 border-error bg-error-soft px-3.5 py-2.5 text-sm text-error"
            >
              <p>{tPosts(`errors.${editErrorKey}`)}</p>
              {editDebug && (
                <p className="font-mono text-xs opacity-80">{editDebug}</p>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="submit"
              disabled={isSavingEdit}
              className="min-h-10 rounded-md bg-accent px-4 py-2 text-sm font-semibold text-on-accent transition-colors hover:bg-accent-hover disabled:opacity-60"
            >
              {isSavingEdit ? tCommon('saving') : tCommon('save')}
            </button>
            <button
              type="button"
              onClick={cancelEdit}
              disabled={isSavingEdit}
              className="min-h-10 rounded-md border border-border bg-bg px-4 py-2 text-sm text-muted hover:text-text"
            >
              {tCommon('cancel')}
            </button>
          </div>
        </form>
      </article>
    );
  }

  return (
    <article id={`post-${post.id}`} className="scroll-mt-20 py-7">
      {/* Meta + actions */}
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-xs text-muted">
          <span className="rounded-sm bg-soft-accent px-2 py-0.5 font-semibold text-accent">
            {tPosts(`categories.${post.category}`)}
          </span>
          {post.week !== null && (
            <span className="rounded-sm border border-border bg-card px-2 py-0.5 font-medium text-text">
              {tPosts('weekLabel', { week: post.week })}
            </span>
          )}
          <span className={post.is_anonymous ? 'font-medium text-text' : undefined}>
            {authorLabel}
          </span>
          <span aria-hidden="true">·</span>
          <time dateTime={post.created_at} suppressHydrationWarning>
            {formatPostDate(post.created_at, locale)}
          </time>
          {isEdited && (
            <>
              <span aria-hidden="true">·</span>
              <span className="italic">{tPosts('editedLabel')}</span>
            </>
          )}
        </div>

        {(canEdit || canDelete || canReport || isMember) && !confirmingDelete && (
          <div className="flex shrink-0 items-center gap-3 text-xs">
            {canEdit && (
              <button
                type="button"
                onClick={startEdit}
                className="text-muted underline-offset-4 transition-colors hover:text-accent hover:underline"
              >
                {tPosts('edit')}
              </button>
            )}
            {canReport &&
              (hasReported ? (
                <span className="text-muted">{tReport('reported')}</span>
              ) : (
                <button
                  type="button"
                  onClick={() => setIsReporting((prev) => !prev)}
                  className="text-muted underline-offset-4 transition-colors hover:text-error hover:underline"
                >
                  {tReport('button')}
                </button>
              ))}
            {canDelete && (
              <button
                type="button"
                onClick={() => {
                  setDeleteError(null);
                  setIsReporting(false);
                  setConfirmingDelete(true);
                }}
                className="text-muted underline-offset-4 transition-colors hover:text-error hover:underline"
              >
                {tPosts('delete')}
              </button>
            )}
            {isMember && (
              <button
                type="button"
                onClick={() => onToggleBookmark(post.id)}
                disabled={bookmarkPending}
                aria-label={
                  isBookmarked
                    ? tBookmarks('removeAria')
                    : tBookmarks('addAria')
                }
                aria-pressed={isBookmarked}
                title={
                  isBookmarked
                    ? tBookmarks('removeAria')
                    : tBookmarks('addAria')
                }
                className={`inline-flex h-8 w-8 items-center justify-center rounded-md transition-colors ${
                  isBookmarked
                    ? 'text-error hover:bg-error-soft'
                    : 'text-muted hover:bg-card hover:text-text'
                } disabled:opacity-60`}
              >
                <Bookmark
                  className={`h-4 w-4 ${isBookmarked ? 'fill-current' : ''}`}
                  aria-hidden="true"
                />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Report form */}
      {canReport && isReporting && !hasReported && (
        <ReportForm
          courseId={courseId}
          targetType="post"
          targetId={post.id}
          onSubmitted={() => {
            setHasReported(true);
            setIsReporting(false);
          }}
          onCancel={() => setIsReporting(false)}
        />
      )}

      {/* Delete confirmation */}
      {confirmingDelete && (
        <div className="mt-4 space-y-3 rounded-md border border-border bg-card p-4 text-sm">
          <p className="text-text">{tPosts('deleteConfirmMessage')}</p>
          {deleteError && (
            <p role="alert" className="text-xs text-error">
              {deleteError}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleConfirmDelete()}
              disabled={isDeleting}
              className="min-h-9 rounded-md border border-error bg-error-soft px-3.5 py-1.5 text-xs font-semibold text-error disabled:opacity-60"
            >
              {isDeleting ? tPosts('deleting') : tPosts('deleteConfirmButton')}
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirmingDelete(false);
                setDeleteError(null);
              }}
              disabled={isDeleting}
              className="min-h-9 rounded-md border border-border bg-bg px-3.5 py-1.5 text-xs text-muted hover:text-text"
            >
              {tCommon('cancel')}
            </button>
          </div>
        </div>
      )}

      {/* Title & body */}
      <h2 className="mt-3 text-xl font-semibold leading-snug text-text">
        {post.title}
      </h2>

      {post.body.trim().length > 0 && (
        <p className="mt-2.5 whitespace-pre-wrap break-words text-sm leading-relaxed text-text/90 sm:text-base">
          {post.body}
        </p>
      )}

      {/* Photo gallery */}
      {photos.length > 0 && (
        <div
          className={`mt-4 grid gap-2.5 ${
            photos.length === 1
              ? 'max-w-md grid-cols-1'
              : 'grid-cols-2 sm:grid-cols-3'
          }`}
        >
          {photos.map((photo, index) => {
            const photoName = getDisplayFileName(photo.storage_path);
            return (
              <button
                key={photo.id}
                type="button"
                onClick={() => onOpenPhotos(photos, index)}
                aria-label={tPosts('openPhotoAria', { name: photoName })}
                className="group relative aspect-4/3 overflow-hidden rounded-md border border-border bg-card text-left focus:border-accent focus:outline-none"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={`/api/files/${photo.id}`}
                  alt={photoName}
                  loading="lazy"
                  className="h-full w-full object-cover transition-opacity group-hover:opacity-90"
                />
              </button>
            );
          })}
        </div>
      )}

      {/* PDF rows */}
      {pdfs.length > 0 && (
        <ul className="mt-4 space-y-2">
          {pdfs.map((pdf) => {
            const pdfName = getDisplayFileName(pdf.storage_path);
            return (
              <li key={pdf.id}>
                <a
                  href={`/api/files/${pdf.id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group flex min-h-12 items-center justify-between gap-3 rounded-md border border-border bg-card px-4 py-2.5 text-sm transition-colors hover:border-accent"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <FileText
                      className="h-4 w-4 shrink-0 text-accent"
                      aria-hidden="true"
                    />
                    <span className="truncate font-medium text-text group-hover:text-accent">
                      {pdfName}
                    </span>
                    <span className="shrink-0 text-xs text-muted">
                      {formatFileSize(pdf.size)}
                    </span>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-muted group-hover:text-accent">
                    <span className="hidden sm:inline">{tPosts('openPdf')}</span>
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                </a>
              </li>
            );
          })}
        </ul>
      )}
      {/* Post votes */}
      <div className="mt-4">
        <VoteControl
          courseId={courseId}
          targetType="post"
          targetId={post.id}
          initialScore={post.net_score}
          initialUserVote={post.user_vote}
          canVote={isMember && !isAuthor}
          isOwn={isAuthor}
          onVoteChange={(netScore, userVote) =>
            onVoteChange(post.id, netScore, userVote)
          }
        />
      </div>

      {/* Comments thread */}
      <CommentSection
        courseId={courseId}
        postId={post.id}
        initialComments={post.comments}
        initialReportedCommentIds={reportedCommentIds}
        isMember={isMember}
        canModerate={canModerate}
        canSeeAnonymous={canSeeAnonymous}
      />
    </article>
  );
}
