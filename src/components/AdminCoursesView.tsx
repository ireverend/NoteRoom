'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { Check, Copy, RefreshCw } from 'lucide-react';
import {
  createCourseAction,
  removeMemberAction,
  renameCourseAction,
  resetCourseCodeAction,
} from '@/app/actions/admin';
import type { AdminCourse, CourseMember } from '@/lib/types';
import { MAX_COURSE_NAME_LENGTH } from '@/lib/validation';

function AdminCourseItem({ course }: { course: AdminCourse }) {
  const tAdmin = useTranslations('admin');
  const tCommon = useTranslations('common');
  const router = useRouter();

  const [courseName, setCourseName] = useState(course.name);
  const [courseCode, setCourseCode] = useState(course.code);
  const [members, setMembers] = useState<CourseMember[]>(course.members);

  useEffect(() => {
    setCourseName(course.name);
    setCourseCode(course.code);
    setMembers(course.members);
  }, [course.name, course.code, course.members]);

  const [isRenaming, setIsRenaming] = useState(false);
  const [renameDraft, setRenameDraft] = useState(course.name);
  const [copied, setCopied] = useState(false);
  const [confirmingReset, setConfirmingReset] = useState(false);
  const [confirmingRemoveUserId, setConfirmingRemoveUserId] = useState<
    string | null
  >(null);

  const [errorText, setErrorText] = useState<string | null>(null);
  const [debugMessage, setDebugMessage] = useState<string | null>(null);

  const [isSavingRename, startRenameTransition] = useTransition();
  const [isResettingCode, startResetTransition] = useTransition();
  const [isRemovingMember, startRemoveTransition] = useTransition();

  async function handleCopyCode() {
    try {
      await navigator.clipboard.writeText(courseCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored if clipboard API is unavailable.
    }
  }

  function handleSaveRename(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorText(null);
    setDebugMessage(null);

    const trimmed = renameDraft.trim();
    if (!trimmed) {
      setErrorText(tAdmin('errors.emptyName'));
      return;
    }
    if (trimmed.length > MAX_COURSE_NAME_LENGTH) {
      setErrorText(tAdmin('errors.nameTooLong'));
      return;
    }

    startRenameTransition(async () => {
      const result = await renameCourseAction(course.id, trimmed);
      if (!result.ok) {
        setErrorText(tAdmin(`errors.${result.errorKey ?? 'renameFailed'}`));
        setDebugMessage(result.debugMessage ?? null);
        return;
      }

      setCourseName(result.name ?? trimmed);
      setRenameDraft(result.name ?? trimmed);
      setIsRenaming(false);
      router.refresh();
    });
  }

  function handleConfirmResetCode() {
    setErrorText(null);
    setDebugMessage(null);

    startResetTransition(async () => {
      const result = await resetCourseCodeAction(course.id);
      if (!result.ok || !result.code) {
        setErrorText(tAdmin('errors.resetFailed'));
        setDebugMessage(result.debugMessage ?? null);
        return;
      }

      setCourseCode(result.code);
      setConfirmingReset(false);
      router.refresh();
    });
  }

  function handleConfirmRemoveMember(userId: string) {
    setErrorText(null);
    setDebugMessage(null);

    startRemoveTransition(async () => {
      const result = await removeMemberAction(course.id, userId);
      if (!result.ok) {
        setErrorText(tAdmin('errors.removeFailed'));
        setDebugMessage(result.debugMessage ?? null);
        return;
      }

      setMembers((prev) => prev.filter((m) => m.user_id !== userId));
      setConfirmingRemoveUserId(null);
      router.refresh();
    });
  }

  return (
    <article className="py-8 first:pt-2">
      {/* Course title + rename */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        {isRenaming ? (
          <form
            onSubmit={handleSaveRename}
            className="flex w-full flex-col gap-2.5 sm:flex-row sm:items-center"
            noValidate
          >
            <label htmlFor={`rename-${course.id}`} className="sr-only">
              {tAdmin('renameLabel')}
            </label>
            <input
              id={`rename-${course.id}`}
              type="text"
              autoFocus
              maxLength={MAX_COURSE_NAME_LENGTH}
              value={renameDraft}
              onChange={(e) => setRenameDraft(e.target.value)}
              className="block min-h-10 w-full rounded-md border border-border bg-card px-3 py-2 text-base text-text focus:border-accent focus:outline-none sm:max-w-sm sm:text-sm"
            />
            <div className="flex items-center gap-2">
              <button
                type="submit"
                disabled={isSavingRename}
                className="min-h-10 rounded-md bg-accent px-4 py-1.5 text-sm font-semibold text-on-accent transition-colors hover:bg-accent-hover disabled:opacity-60"
              >
                {isSavingRename ? tCommon('saving') : tCommon('save')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsRenaming(false);
                  setRenameDraft(courseName);
                  setErrorText(null);
                }}
                disabled={isSavingRename}
                className="min-h-10 rounded-md border border-border bg-card px-3.5 py-1.5 text-sm text-muted hover:text-text"
              >
                {tCommon('cancel')}
              </button>
            </div>
          </form>
        ) : (
          <>
            <h3 className="text-xl font-semibold text-text">{courseName}</h3>
            <button
              type="button"
              onClick={() => {
                setRenameDraft(courseName);
                setIsRenaming(true);
                setErrorText(null);
              }}
              className="w-fit text-sm text-muted underline-offset-4 transition-colors hover:text-accent hover:underline"
            >
              {tAdmin('rename')}
            </button>
          </>
        )}
      </div>

      {errorText && (
        <div
          role="alert"
          className="mt-4 space-y-1 border-l-2 border-error bg-error-soft px-3.5 py-2.5 text-sm text-error"
        >
          <p>{errorText}</p>
          {debugMessage && (
            <p className="font-mono text-xs opacity-80">{debugMessage}</p>
          )}
        </div>
      )}

      {/* Join code row */}
      <div className="mt-5 flex flex-col gap-3 rounded-lg border border-border bg-card px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs text-muted">{tAdmin('joinCodeLabel')}</p>
          <p className="mt-0.5 font-mono text-lg font-semibold tracking-[0.2em] text-text">
            {courseCode}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleCopyCode()}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-border bg-bg px-3.5 py-1.5 text-xs font-semibold text-text transition-colors hover:border-accent hover:text-accent"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
            ) : (
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{copied ? tAdmin('copied') : tAdmin('copyCode')}</span>
          </button>

          {!confirmingReset && (
            <button
              type="button"
              onClick={() => setConfirmingReset(true)}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-border bg-bg px-3.5 py-1.5 text-xs font-medium text-muted transition-colors hover:border-accent hover:text-text"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{tAdmin('resetCode')}</span>
            </button>
          )}
        </div>
      </div>

      {confirmingReset && (
        <div className="mt-3 flex flex-col gap-3 rounded-md border border-border bg-bg px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
          <p className="text-text">{tAdmin('resetConfirmMessage')}</p>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={handleConfirmResetCode}
              disabled={isResettingCode}
              className="min-h-9 rounded-md bg-accent px-3.5 py-1.5 text-xs font-semibold text-on-accent transition-colors hover:bg-accent-hover disabled:opacity-60"
            >
              {isResettingCode
                ? tAdmin('resetting')
                : tAdmin('resetConfirmButton')}
            </button>
            <button
              type="button"
              onClick={() => setConfirmingReset(false)}
              disabled={isResettingCode}
              className="min-h-9 rounded-md border border-border bg-card px-3 py-1.5 text-xs text-muted hover:text-text"
            >
              {tCommon('cancel')}
            </button>
          </div>
        </div>
      )}

      {/* Members list */}
      <div className="mt-6">
        <h4 className="text-xs font-semibold uppercase tracking-wider text-muted">
          {tAdmin('membersHeading', { count: members.length })}
        </h4>

        {members.length === 0 ? (
          <p className="mt-2.5 text-sm text-muted">{tAdmin('noMembers')}</p>
        ) : (
          <ul className="mt-3 divide-y divide-border border-y border-border">
            {members.map((member) => {
              const isConfirmingThis =
                confirmingRemoveUserId === member.user_id;
              return (
                <li
                  key={member.user_id}
                  className="flex flex-col gap-2.5 py-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-text">
                      {member.display_name}
                    </p>
                    <p className="truncate text-xs text-muted">
                      {member.email}
                    </p>
                  </div>

                  {isConfirmingThis ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs text-text">
                        {tAdmin('removeConfirmMessage', {
                          name: member.display_name,
                        })}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleConfirmRemoveMember(member.user_id)
                        }
                        disabled={isRemovingMember}
                        className="min-h-8 rounded-md border border-error bg-error-soft px-3 py-1 text-xs font-semibold text-error disabled:opacity-60"
                      >
                        {isRemovingMember
                          ? tAdmin('removing')
                          : tAdmin('removeConfirmButton')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmingRemoveUserId(null)}
                        disabled={isRemovingMember}
                        className="min-h-8 rounded-md border border-border bg-card px-3 py-1 text-xs text-muted hover:text-text"
                      >
                        {tCommon('cancel')}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmingRemoveUserId(member.user_id)}
                      className="w-fit shrink-0 text-xs font-medium text-muted underline-offset-4 transition-colors hover:text-error hover:underline"
                    >
                      {tAdmin('removeMember')}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </article>
  );
}

export function AdminCoursesView({
  initialCourses,
  openReportCount,
}: {
  initialCourses: AdminCourse[];
  openReportCount: number;
}) {
  const tAdmin = useTranslations('admin');
  const router = useRouter();

  const [courses, setCourses] = useState<AdminCourse[]>(initialCourses);

  useEffect(() => {
    setCourses(initialCourses);
  }, [initialCourses]);
  const [newCourseName, setNewCourseName] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);
  const [createDebug, setCreateDebug] = useState<string | null>(null);
  const [createdCode, setCreatedCode] = useState<string | null>(null);
  const [isCreating, startCreateTransition] = useTransition();

  function handleCreateCourse(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreateError(null);
    setCreateDebug(null);
    setCreatedCode(null);

    const trimmed = newCourseName.trim();
    if (!trimmed) {
      setCreateError(tAdmin('errors.emptyName'));
      return;
    }
    if (trimmed.length > MAX_COURSE_NAME_LENGTH) {
      setCreateError(tAdmin('errors.nameTooLong'));
      return;
    }

    startCreateTransition(async () => {
      const result = await createCourseAction(trimmed);
      if (!result.ok || !result.course) {
        setCreateError(
          tAdmin(`errors.${result.errorKey ?? 'createFailed'}`)
        );
        setCreateDebug(result.debugMessage ?? null);
        return;
      }

      setCourses((prev) => [{ ...result.course!, members: [] }, ...prev]);
      setNewCourseName('');
      setCreatedCode(result.course.code);
      router.refresh();
    });
  }

  return (
    <section className="mx-auto w-full max-w-3xl">
      <div className="mb-6 flex flex-col gap-2 border-b border-border pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-normal tracking-tight text-text sm:text-4xl">
            {tAdmin('title')}
          </h1>
          <p className="mt-2 text-sm text-muted">{tAdmin('subtitle')}</p>
        </div>
        <Link
          href="/"
          className="text-sm text-muted underline-offset-4 transition-colors hover:text-accent hover:underline"
        >
          {tAdmin('backToRooms')}
        </Link>
      </div>

      {/* Admin section nav: Courses | Reports */}
      <nav
        aria-label={tAdmin('navAria')}
        className="mb-8 flex gap-6 border-b border-border"
      >
        <Link
          href="/admin"
          aria-current="page"
          className="-mb-px min-h-10 border-b-2 border-accent pb-2 text-sm font-semibold text-accent"
        >
          {tAdmin('tabs.courses')}
        </Link>
        <Link
          href="/admin/reports"
          className="-mb-px flex min-h-10 items-center gap-2 border-b-2 border-transparent pb-2 text-sm text-muted transition-colors hover:text-text"
        >
          <span>{tAdmin('tabs.reports')}</span>
          {openReportCount > 0 && (
            <span className="rounded-sm bg-error-soft px-1.5 py-0.5 text-xs font-semibold text-error">
              {openReportCount}
            </span>
          )}
        </Link>
      </nav>

      {/* Create course */}
      <div className="border-b border-border pb-8">
        <h2 className="text-lg font-semibold text-text">
          {tAdmin('createHeading')}
        </h2>

        <form
          onSubmit={handleCreateCourse}
          className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end"
          noValidate
        >
          <div className="flex-1 space-y-1.5">
            <label
              htmlFor="new-course-name"
              className="block text-sm font-medium text-text"
            >
              {tAdmin('courseNameLabel')}
            </label>
            <input
              id="new-course-name"
              type="text"
              maxLength={MAX_COURSE_NAME_LENGTH}
              value={newCourseName}
              onChange={(e) => {
                setNewCourseName(e.target.value);
                if (createError) setCreateError(null);
              }}
              placeholder={tAdmin('courseNamePlaceholder')}
              className="block min-h-11 w-full rounded-md border border-border bg-card px-3.5 py-2.5 text-base text-text placeholder:text-muted/70 focus:border-accent focus:outline-none sm:text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={isCreating}
            className="min-h-11 shrink-0 rounded-md bg-accent px-5 py-2.5 text-sm font-semibold text-on-accent transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isCreating ? tAdmin('creating') : tAdmin('createSubmit')}
          </button>
        </form>

        {createdCode && (
          <div
            role="status"
            className="mt-4 border-l-2 border-accent bg-soft-accent px-4 py-3 text-sm text-text"
          >
            {tAdmin('createSuccess', { code: createdCode })}
          </div>
        )}

        {createError && (
          <div
            role="alert"
            className="mt-4 space-y-1 border-l-2 border-error bg-error-soft px-4 py-3 text-sm text-error"
          >
            <p>{createError}</p>
            {createDebug && (
              <p className="font-mono text-xs opacity-80">{createDebug}</p>
            )}
          </div>
        )}
      </div>

      {/* Courses list */}
      <div className="mt-8">
        <h2 className="text-lg font-semibold text-text">
          {tAdmin('coursesHeading')}
        </h2>

        {courses.length === 0 ? (
          <p className="mt-4 text-sm text-muted">{tAdmin('emptyCourses')}</p>
        ) : (
          <div className="mt-4 divide-y divide-border">
            {courses.map((course) => (
              <AdminCourseItem key={course.id} course={course} />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
