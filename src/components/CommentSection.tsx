'use client';

import { useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { ChevronDown, ChevronUp, MessageSquare } from 'lucide-react';
import {
  createCommentAction,
  deleteCommentAction,
  updateCommentAction,
  type CommentErrorKey,
} from '@/app/actions/comments';
import { AnonymousToggle } from '@/components/AnonymousToggle';
import { ReportForm } from '@/components/ReportControl';
import { VoteControl } from '@/components/VoteControl';
import type { Locale } from '@/i18n/config';
import type { PostComment } from '@/lib/types';
import { MAX_COMMENT_BODY_LENGTH } from '@/lib/validation';

function formatCommentDate(iso: string, locale: Locale): string {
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

export function CommentSection({
  courseId,
  postId,
  initialComments,
  initialReportedCommentIds,
  isMember,
  canModerate,
  canSeeAnonymous,
}: {
  courseId: string;
  postId: string;
  initialComments: PostComment[];
  initialReportedCommentIds: string[];
  isMember: boolean;
  canModerate: boolean;
  canSeeAnonymous: boolean;
}) {
  const tComments = useTranslations('room.comments');
  const tReport = useTranslations('report');
  const tCommon = useTranslations('common');
  const locale = useLocale() as Locale;

  const [comments, setComments] = useState<PostComment[]>(initialComments);
  const [isOpen, setIsOpen] = useState(false);

  // Report state (own reports only)
  const [reportedIds, setReportedIds] = useState<string[]>(
    initialReportedCommentIds
  );
  const [reportingCommentId, setReportingCommentId] = useState<string | null>(
    null
  );

  // Composer state
  const [draft, setDraft] = useState('');
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitErrorKey, setSubmitErrorKey] = useState<CommentErrorKey | null>(
    null
  );
  const [submitDebug, setSubmitDebug] = useState<string | null>(null);

  // Edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [editErrorKey, setEditErrorKey] = useState<CommentErrorKey | null>(
    null
  );
  const [editDebug, setEditDebug] = useState<string | null>(null);

  // Delete state
  const [confirmingDeleteId, setConfirmingDeleteId] = useState<string | null>(
    null
  );
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteErrorKey, setDeleteErrorKey] = useState<CommentErrorKey | null>(
    null
  );

  useEffect(() => {
    setComments(initialComments);
  }, [initialComments]);

  async function handleCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitErrorKey(null);
    setSubmitDebug(null);

    const trimmed = draft.trim();
    if (!trimmed) {
      setSubmitErrorKey('bodyRequired');
      return;
    }
    if (draft.length > MAX_COMMENT_BODY_LENGTH) {
      setSubmitErrorKey('bodyTooLong');
      return;
    }

    setIsSubmitting(true);
    const result = await createCommentAction({
      courseId,
      postId,
      body: draft,
      isAnonymous,
    });
    setIsSubmitting(false);

    if (!result.ok) {
      setSubmitErrorKey(result.errorKey ?? 'createFailed');
      setSubmitDebug(result.debugMessage ?? null);
      return;
    }

    if (result.comments) {
      setComments(result.comments);
    }
    setDraft('');
    setIsAnonymous(false);
  }

  function startEdit(comment: PostComment) {
    setEditingId(comment.id);
    setEditDraft(comment.body);
    setEditErrorKey(null);
    setEditDebug(null);
    setConfirmingDeleteId(null);
  }

  function cancelEdit() {
    setEditingId(null);
    setEditDraft('');
    setEditErrorKey(null);
    setEditDebug(null);
  }

  async function handleSaveEdit(
    event: React.FormEvent<HTMLFormElement>,
    commentId: string
  ) {
    event.preventDefault();
    setEditErrorKey(null);
    setEditDebug(null);

    const trimmed = editDraft.trim();
    if (!trimmed) {
      setEditErrorKey('bodyRequired');
      return;
    }
    if (editDraft.length > MAX_COMMENT_BODY_LENGTH) {
      setEditErrorKey('bodyTooLong');
      return;
    }

    setIsSavingEdit(true);
    const result = await updateCommentAction({
      courseId,
      postId,
      commentId,
      body: editDraft,
    });
    setIsSavingEdit(false);

    if (!result.ok) {
      setEditErrorKey(result.errorKey ?? 'updateFailed');
      setEditDebug(result.debugMessage ?? null);
      return;
    }

    if (result.comments) {
      setComments(result.comments);
    }
    setEditingId(null);
    setEditDraft('');
  }

  async function handleConfirmDelete(commentId: string) {
    setIsDeleting(true);
    setDeleteErrorKey(null);

    const result = await deleteCommentAction({
      courseId,
      postId,
      commentId,
    });
    setIsDeleting(false);

    if (!result.ok) {
      setDeleteErrorKey(result.errorKey ?? 'deleteFailed');
      return;
    }

    if (result.comments) {
      setComments(result.comments);
    } else {
      setComments((prev) => prev.filter((c) => c.id !== commentId));
    }
    setConfirmingDeleteId(null);
  }

  return (
    <div className="mt-5">
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        className="inline-flex min-h-9 items-center gap-1.5 text-xs font-medium text-muted transition-colors hover:text-accent"
      >
        <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
        <span>{tComments('count', { count: comments.length })}</span>
        {isOpen ? (
          <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
        ) : (
          <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
        )}
      </button>

      {isOpen && (
        <div className="mt-3 border-l border-border pl-4 sm:pl-5">
          {comments.length === 0 ? (
            <p className="py-2 text-xs text-muted">{tComments('empty')}</p>
          ) : (
            <ul className="divide-y divide-border">
              {comments.map((comment) => {
                const isAuthor = comment.is_own;
                const canEdit = isAuthor && isMember;
                const canDelete = isAuthor || canModerate;
                const canReport = isMember && !isAuthor;
                const hasReportedThis = reportedIds.includes(comment.id);
                const isReportingThis = reportingCommentId === comment.id;
                const isEditingThis = editingId === comment.id;
                const isDeletingThis = confirmingDeleteId === comment.id;
                const isEdited =
                  new Date(comment.updated_at).getTime() -
                    new Date(comment.created_at).getTime() >
                  10_000;
                const displayName = comment.is_anonymous
                  ? comment.is_own
                    ? tComments('authorYouAnonymous')
                    : canSeeAnonymous && comment.author_display_name?.trim()
                      ? tComments('authorNameAnonymous', {
                          name: comment.author_display_name.trim(),
                        })
                      : tComments('authorAnonymous')
                  : comment.author_display_name?.trim() ||
                    tComments('fallbackAuthor');

                return (
                  <li key={comment.id} className="py-3.5 first:pt-1">
                    {isEditingThis ? (
                      <form
                        onSubmit={(e) => void handleSaveEdit(e, comment.id)}
                        className="space-y-2.5"
                        noValidate
                      >
                        <label
                          htmlFor={`edit-comment-${comment.id}`}
                          className="sr-only"
                        >
                          {tComments('editLabel')}
                        </label>
                        <textarea
                          id={`edit-comment-${comment.id}`}
                          rows={3}
                          value={editDraft}
                          onChange={(e) => {
                            setEditDraft(e.target.value);
                            if (editErrorKey) setEditErrorKey(null);
                          }}
                          className="block w-full rounded-md border border-border bg-card px-3 py-2 text-base leading-relaxed text-text focus:border-accent focus:outline-none sm:text-sm"
                        />

                        {editDraft.length >= 1600 && (
                          <p
                            className={`text-right text-xs ${
                              editDraft.length > MAX_COMMENT_BODY_LENGTH
                                ? 'text-error'
                                : 'text-muted'
                            }`}
                          >
                            {editDraft.length} / {MAX_COMMENT_BODY_LENGTH}
                          </p>
                        )}

                        {editErrorKey && (
                          <div
                            role="alert"
                            className="space-y-1 border-l-2 border-error bg-error-soft px-3 py-2 text-xs text-error"
                          >
                            <p>{tComments(`errors.${editErrorKey}`)}</p>
                            {editDebug && (
                              <p className="font-mono opacity-80">{editDebug}</p>
                            )}
                          </div>
                        )}

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="submit"
                            disabled={isSavingEdit}
                            className="min-h-9 rounded-md bg-accent px-3.5 py-1.5 text-xs font-semibold text-on-accent transition-colors hover:bg-accent-hover disabled:opacity-60"
                          >
                            {isSavingEdit
                              ? tCommon('saving')
                              : tCommon('save')}
                          </button>
                          <button
                            type="button"
                            onClick={cancelEdit}
                            disabled={isSavingEdit}
                            className="min-h-9 rounded-md border border-border bg-card px-3 py-1.5 text-xs text-muted hover:text-text"
                          >
                            {tCommon('cancel')}
                          </button>
                        </div>
                      </form>
                    ) : (
                      <>
                        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted">
                            <span className="font-semibold text-text">
                              {displayName}
                            </span>
                            <span aria-hidden="true">·</span>
                            <time
                              dateTime={comment.created_at}
                              suppressHydrationWarning
                            >
                              {formatCommentDate(comment.created_at, locale)}
                            </time>
                            {isEdited && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="italic">
                                  {tComments('editedLabel')}
                                </span>
                              </>
                            )}
                          </div>

                          {(canEdit || canDelete || canReport) &&
                            !isDeletingThis && (
                              <div className="flex shrink-0 items-center gap-3 text-xs">
                                {canEdit && (
                                  <button
                                    type="button"
                                    onClick={() => startEdit(comment)}
                                    className="text-muted underline-offset-4 transition-colors hover:text-accent hover:underline"
                                  >
                                    {tComments('edit')}
                                  </button>
                                )}
                                {canReport &&
                                  (hasReportedThis ? (
                                    <span className="text-muted">
                                      {tReport('reported')}
                                    </span>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setReportingCommentId((prev) =>
                                          prev === comment.id
                                            ? null
                                            : comment.id
                                        );
                                      }}
                                      className="text-muted underline-offset-4 transition-colors hover:text-error hover:underline"
                                    >
                                      {tReport('button')}
                                    </button>
                                  ))}
                                {canDelete && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setDeleteErrorKey(null);
                                      setEditingId(null);
                                      setReportingCommentId(null);
                                      setConfirmingDeleteId(comment.id);
                                    }}
                                    className="text-muted underline-offset-4 transition-colors hover:text-error hover:underline"
                                  >
                                    {tComments('delete')}
                                  </button>
                                )}
                              </div>
                            )}
                        </div>

                        {canReport && isReportingThis && !hasReportedThis && (
                          <ReportForm
                            courseId={courseId}
                            targetType="comment"
                            targetId={comment.id}
                            onSubmitted={() => {
                              setReportedIds((prev) =>
                                prev.includes(comment.id)
                                  ? prev
                                  : [...prev, comment.id]
                              );
                              setReportingCommentId(null);
                            }}
                            onCancel={() => setReportingCommentId(null)}
                          />
                        )}

                        {isDeletingThis && (
                          <div className="mt-2.5 space-y-2.5 rounded-md border border-border bg-card p-3 text-xs">
                            <p className="text-text">
                              {tComments('deleteConfirmMessage')}
                            </p>
                            {deleteErrorKey && (
                              <p role="alert" className="text-error">
                                {tComments(`errors.${deleteErrorKey}`)}
                              </p>
                            )}
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  void handleConfirmDelete(comment.id)
                                }
                                disabled={isDeleting}
                                className="min-h-8 rounded-md border border-error bg-error-soft px-3 py-1 text-xs font-semibold text-error disabled:opacity-60"
                              >
                                {isDeleting
                                  ? tComments('deleting')
                                  : tComments('deleteConfirmButton')}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setConfirmingDeleteId(null);
                                  setDeleteErrorKey(null);
                                }}
                                disabled={isDeleting}
                                className="min-h-8 rounded-md border border-border bg-bg px-3 py-1 text-xs text-muted hover:text-text"
                              >
                                {tCommon('cancel')}
                              </button>
                            </div>
                          </div>
                        )}

                        <p className="mt-1.5 whitespace-pre-wrap break-words text-sm leading-relaxed text-text/90">
                          {comment.body}
                        </p>

                        <div className="mt-2">
                          <VoteControl
                            courseId={courseId}
                            targetType="comment"
                            targetId={comment.id}
                            initialScore={comment.net_score}
                            initialUserVote={comment.user_vote}
                            canVote={isMember && !isAuthor}
                            isOwn={isAuthor}
                            compact
                            onVoteChange={(netScore, userVote) => {
                              setComments((prev) =>
                                prev.map((item) =>
                                  item.id === comment.id
                                    ? {
                                        ...item,
                                        net_score: netScore,
                                        user_vote: userVote,
                                      }
                                    : item
                                )
                              );
                            }}
                          />
                        </div>
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {/* New comment form */}
          {isMember && (
            <form
              onSubmit={(e) => void handleCreate(e)}
              className="mt-3 space-y-2.5 border-t border-border pt-3.5"
              noValidate
            >
              <label htmlFor={`new-comment-${postId}`} className="sr-only">
                {tComments('inputLabel')}
              </label>

              <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                <textarea
                  id={`new-comment-${postId}`}
                  rows={2}
                  value={draft}
                  onChange={(e) => {
                    setDraft(e.target.value);
                    if (submitErrorKey) setSubmitErrorKey(null);
                  }}
                  placeholder={tComments('placeholder')}
                  className="block min-h-11 w-full flex-1 rounded-md border border-border bg-card px-3 py-2 text-base leading-relaxed text-text placeholder:text-muted/70 focus:border-accent focus:outline-none sm:text-sm"
                />

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="min-h-11 w-full shrink-0 rounded-md bg-accent px-4 py-2 text-sm font-semibold text-on-accent transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
                >
                  {isSubmitting ? tComments('sending') : tComments('send')}
                </button>
              </div>

              <AnonymousToggle
                checked={isAnonymous}
                disabled={isSubmitting}
                onChange={setIsAnonymous}
                label={tComments('postAnonymously')}
                infoMessage={tComments('anonymousAdminNote')}
                infoAriaLabel={tComments('anonymousInfoAria')}
                compact
              />

              {draft.length >= 1600 && (
                <p
                  className={`text-right text-xs ${
                    draft.length > MAX_COMMENT_BODY_LENGTH
                      ? 'text-error'
                      : 'text-muted'
                  }`}
                >
                  {draft.length} / {MAX_COMMENT_BODY_LENGTH}
                </p>
              )}

              {submitErrorKey && (
                <div
                  role="alert"
                  className="space-y-1 border-l-2 border-error bg-error-soft px-3 py-2 text-xs text-error"
                >
                  <p>{tComments(`errors.${submitErrorKey}`)}</p>
                  {submitDebug && (
                    <p className="font-mono opacity-80">{submitDebug}</p>
                  )}
                </div>
              )}
            </form>
          )}
        </div>
      )}
    </div>
  );
}
