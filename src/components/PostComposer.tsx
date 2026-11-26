'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { FileText, Image as ImageIcon, Paperclip, X } from 'lucide-react';
import {
  attachPostFilesAction,
  createPostAction,
  deletePostAction,
  type UploadedFilePayload,
} from '@/app/actions/posts';
import { prepareFileForUpload } from '@/lib/image-resize';
import { createClient } from '@/lib/supabase/client';
import {
  categorySupportsWeek,
  COURSE_FILES_BUCKET,
  DEFAULT_POST_CATEGORY,
  isImageMimeType,
  MAX_FILES_PER_POST,
  POST_CATEGORIES,
  type AllowedUploadMimeType,
  type PostCategory,
} from '@/lib/types';
import {
  formatFileSize,
  isValidOptionalWeek,
  MAX_POST_BODY_LENGTH,
  MAX_POST_TITLE_LENGTH,
  MAX_WEEK,
  MIN_WEEK,
  sanitizeStorageFileName,
} from '@/lib/validation';

interface StagedFile {
  id: string;
  file: File;
  mimeType: AllowedUploadMimeType;
}

const WEEK_NUMBERS = Array.from(
  { length: MAX_WEEK - MIN_WEEK + 1 },
  (_, index) => MIN_WEEK + index
);

export function PostComposer({
  courseId,
  onSuccess,
  onCancel,
}: {
  courseId: string;
  onSuccess: () => void;
  onCancel: () => void;
}) {
  const tPosts = useTranslations('room.posts');
  const tCommon = useTranslations('common');
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [category, setCategory] = useState<PostCategory>(DEFAULT_POST_CATEGORY);
  const [week, setWeek] = useState<string>('');
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [stagedFiles, setStagedFiles] = useState<StagedFile[]>([]);

  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [debugMessage, setDebugMessage] = useState<string | null>(null);
  const [phase, setPhase] = useState<'idle' | 'creating' | 'uploading'>('idle');

  const isBusy = phase !== 'idle';
  const showWeekField = categorySupportsWeek(category);

  function handleCategoryChange(nextCategory: PostCategory) {
    setCategory(nextCategory);
    if (!categorySupportsWeek(nextCategory)) {
      setWeek('');
    }
  }

  async function handleFileSelect(event: React.ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (selected.length === 0) return;

    setErrorKey(null);
    setDebugMessage(null);

    if (stagedFiles.length + selected.length > MAX_FILES_PER_POST) {
      setErrorKey('tooManyFiles');
      return;
    }

    const nextItems: StagedFile[] = [];

    for (const rawFile of selected) {
      const prepared = await prepareFileForUpload(rawFile);
      if (!prepared.ok) {
        if (prepared.error === 'invalidType') setErrorKey('invalidFileType');
        else if (prepared.error === 'tooLarge') setErrorKey('fileTooLarge');
        else setErrorKey('resizeFailed');
        return;
      }

      nextItems.push({
        id: crypto.randomUUID(),
        file: prepared.file,
        mimeType: prepared.mimeType,
      });
    }

    setStagedFiles((prev) => [...prev, ...nextItems]);
  }

  function handleRemoveStaged(fileId: string) {
    setStagedFiles((prev) => prev.filter((item) => item.id !== fileId));
    setErrorKey(null);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorKey(null);
    setDebugMessage(null);

    const trimmedTitle = title.trim();
    const parsedWeek =
      showWeekField && week !== '' ? Number(week) : null;

    if (!trimmedTitle) {
      setErrorKey('titleRequired');
      return;
    }
    if (trimmedTitle.length > MAX_POST_TITLE_LENGTH) {
      setErrorKey('titleTooLong');
      return;
    }
    if (body.length > MAX_POST_BODY_LENGTH) {
      setErrorKey('bodyTooLong');
      return;
    }
    if (!isValidOptionalWeek(parsedWeek)) {
      setErrorKey('weekInvalid');
      return;
    }
    if (stagedFiles.length > MAX_FILES_PER_POST) {
      setErrorKey('tooManyFiles');
      return;
    }

    setPhase('creating');
    const createResult = await createPostAction({
      courseId,
      title: trimmedTitle,
      body,
      week: parsedWeek,
      category,
      isAnonymous,
    });

    if (!createResult.ok || !createResult.postId) {
      setPhase('idle');
      setErrorKey(createResult.errorKey ?? 'createFailed');
      setDebugMessage(createResult.debugMessage ?? null);
      return;
    }

    const { postId } = createResult;

    if (stagedFiles.length > 0) {
      setPhase('uploading');
      const supabase = createClient();
      const uploadedPaths: string[] = [];
      const uploadedPayloads: UploadedFilePayload[] = [];

      for (const item of stagedFiles) {
        const safeName = sanitizeStorageFileName(
          isAnonymous ? 'attachment' : item.file.name,
          item.mimeType
        );
        const storagePath = `${courseId}/${postId}/${crypto.randomUUID()}-${safeName}`;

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
          await deletePostAction({ courseId, postId });
          setPhase('idle');
          const lower = uploadError.message.toLowerCase();
          if (lower.includes('mime') || lower.includes('type')) {
            setErrorKey('invalidFileType');
          } else if (
            lower.includes('size') ||
            lower.includes('large') ||
            lower.includes('exceeded')
          ) {
            setErrorKey('fileTooLarge');
          } else {
            setErrorKey('uploadFailed');
          }
          if (process.env.NODE_ENV === 'development') {
            setDebugMessage(uploadError.message);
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

      const attachResult = await attachPostFilesAction({
        courseId,
        postId,
        files: uploadedPayloads,
      });

      if (!attachResult.ok) {
        await supabase.storage.from(COURSE_FILES_BUCKET).remove(uploadedPaths);
        await deletePostAction({ courseId, postId });
        setPhase('idle');
        setErrorKey(attachResult.errorKey ?? 'uploadFailed');
        setDebugMessage(attachResult.debugMessage ?? null);
        return;
      }
    }

    setPhase('idle');
    setTitle('');
    setBody('');
    setCategory(DEFAULT_POST_CATEGORY);
    setWeek('');
    setIsAnonymous(false);
    setStagedFiles([]);
    router.refresh();
    onSuccess();
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="mt-6 space-y-5 rounded-lg border border-border bg-card p-5 sm:p-6"
      noValidate
    >
      {/* Category picker */}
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
            const active = category === option;
            return (
              <button
                key={option}
                type="button"
                disabled={isBusy}
                onClick={() => handleCategoryChange(option)}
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
          htmlFor="new-post-title"
          className="block text-sm font-medium text-text"
        >
          {tPosts('titleLabel')}
        </label>
        <input
          id="new-post-title"
          type="text"
          maxLength={MAX_POST_TITLE_LENGTH}
          required
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={tPosts('titlePlaceholder')}
          className="block min-h-11 w-full rounded-md border border-border bg-bg px-3.5 py-2.5 text-base text-text placeholder:text-muted/70 focus:border-accent focus:outline-none sm:text-sm"
        />
      </div>

      {/* Optional week (only for lecture_notes, homework, lab) */}
      {showWeekField && (
        <div className="space-y-1.5 sm:max-w-xs">
          <label
            htmlFor="new-post-week"
            className="block text-sm font-medium text-text"
          >
            {tPosts('weekOptionalLabel')}
          </label>
          <select
            id="new-post-week"
            value={week}
            onChange={(e) => setWeek(e.target.value)}
            className="block min-h-11 w-full rounded-md border border-border bg-bg px-3.5 py-2.5 text-base text-text focus:border-accent focus:outline-none sm:text-sm"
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
          htmlFor="new-post-body"
          className="block text-sm font-medium text-text"
        >
          {tPosts('bodyLabel')}
        </label>
        <textarea
          id="new-post-body"
          rows={5}
          maxLength={MAX_POST_BODY_LENGTH}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder={tPosts('bodyPlaceholder')}
          className="block w-full rounded-md border border-border bg-bg px-3.5 py-2.5 text-base leading-relaxed text-text placeholder:text-muted/70 focus:border-accent focus:outline-none sm:text-sm"
        />
      </div>

      <div className="space-y-2.5 border-t border-border pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-sm font-medium text-text">
              {tPosts('filesLabel')}
            </p>
            <p className="mt-0.5 text-xs text-muted">{tPosts('filesHint')}</p>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp,application/pdf"
            onChange={(e) => void handleFileSelect(e)}
            className="hidden"
          />

          <button
            type="button"
            disabled={isBusy || stagedFiles.length >= MAX_FILES_PER_POST}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-border bg-bg px-3.5 py-2 text-xs font-semibold text-text transition-colors hover:border-accent hover:text-accent disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Paperclip className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{tPosts('chooseFiles')}</span>
          </button>
        </div>

        {stagedFiles.length > 0 && (
          <ul className="divide-y divide-border rounded-md border border-border bg-bg">
            {stagedFiles.map((item) => (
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
                  onClick={() => handleRemoveStaged(item.id)}
                  disabled={isBusy}
                  aria-label={tPosts('removeFile')}
                  className="inline-flex min-h-8 min-w-8 shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:text-error"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Anonymous switch */}
      <div className="border-t border-border pt-4">
        <label className="flex cursor-pointer items-start gap-3">
          <input
            type="checkbox"
            checked={isAnonymous}
            disabled={isBusy}
            onChange={(e) => setIsAnonymous(e.target.checked)}
            className="mt-0.5 h-4 w-4 shrink-0 accent-accent"
          />
          <span className="space-y-0.5">
            <span className="block text-sm font-medium text-text">
              {tPosts('postAnonymously')}
            </span>
            <span className="block text-xs text-muted">
              {tPosts('anonymousAdminNote')}
            </span>
          </span>
        </label>
      </div>

      {errorKey && (
        <div
          role="alert"
          className="space-y-1 border-l-2 border-error bg-error-soft px-4 py-3 text-sm text-error"
        >
          <p>{tPosts(`errors.${errorKey}`)}</p>
          {debugMessage && (
            <p className="font-mono text-xs opacity-80">{debugMessage}</p>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2.5 pt-1">
        <button
          type="submit"
          disabled={isBusy}
          className="min-h-11 rounded-md bg-accent px-5 py-2.5 text-sm font-semibold text-on-accent transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-60"
        >
          {phase === 'uploading'
            ? tPosts('uploadingFiles')
            : phase === 'creating'
              ? tPosts('publishing')
              : tPosts('publish')}
        </button>

        <button
          type="button"
          onClick={onCancel}
          disabled={isBusy}
          className="min-h-11 rounded-md border border-border bg-bg px-4 py-2.5 text-sm text-muted transition-colors hover:text-text"
        >
          {tCommon('cancel')}
        </button>
      </div>
    </form>
  );
}
