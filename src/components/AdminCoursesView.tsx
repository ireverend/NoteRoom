'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { Check, Copy, RefreshCw, Trash2 } from 'lucide-react';
import {
  createCourseAction,
  deleteCourseAction,
  removeMemberAction,
  renameCourseAction,
  resetCourseCodeAction,
  setUserRoleAction,
} from '@/app/actions/admin';
import { submitChangeRequestAction } from '@/app/actions/requests';
import { BackButton } from '@/components/BackButton';
import type {
  AdminCourse,
  CourseMember,
  StaffMemberItem,
} from '@/lib/types';
import {
  isValidEmailFormat,
  MAX_COURSE_NAME_LENGTH,
  MAX_PROFESSOR_NAME_LENGTH,
} from '@/lib/validation';

function AdminCourseItem({
  course,
  isOwner,
  onDeleted,
}: {
  course: AdminCourse;
  isOwner: boolean;
  onDeleted: (courseId: string) => void;
}) {
  const tAdmin = useTranslations('admin');
  const tCommon = useTranslations('common');
  const router = useRouter();

  const [courseName, setCourseName] = useState(course.name);
  const [professorName, setProfessorName] = useState(course.professor_name);
  const [courseCode, setCourseCode] = useState<string | null>(course.code);
  const [members, setMembers] = useState<CourseMember[]>(course.members);
  const [pendingDeleteReq, setPendingDeleteReq] = useState(
    course.pending_delete_request
  );
  const [pendingResetReq, setPendingResetReq] = useState(
    course.pending_reset_request
  );

  useEffect(() => {
    setCourseName(course.name);
    setProfessorName(course.professor_name);
    setCourseCode(course.code);
    setMembers(course.members);
    setPendingDeleteReq(course.pending_delete_request);
    setPendingResetReq(course.pending_reset_request);
  }, [
    course.name,
    course.professor_name,
    course.code,
    course.members,
    course.pending_delete_request,
    course.pending_reset_request,
  ]);

  const [isRenaming, setIsRenaming] = useState(false);
  const [renameDraft, setRenameDraft] = useState(course.name);
  const [profDraft, setProfDraft] = useState(course.professor_name);
  const [copied, setCopied] = useState(false);
  const [confirmingReset, setConfirmingReset] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [confirmingRemoveUserId, setConfirmingRemoveUserId] = useState<
    string | null
  >(null);

  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [debugMessage, setDebugMessage] = useState<string | null>(null);

  const [isSavingRename, startRenameTransition] = useTransition();
  const [isResettingCode, startResetTransition] = useTransition();
  const [isDeletingCourse, startDeleteTransition] = useTransition();
  const [isRemovingMember, startRemoveTransition] = useTransition();
  const [isSubmittingRequest, startRequestTransition] = useTransition();

  const canRename = isOwner || course.is_creator;
  const canViewCode = Boolean(courseCode && (isOwner || course.is_creator));

  async function handleCopyCode() {
    if (!courseCode) return;
    try {
      await navigator.clipboard.writeText(courseCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API unavailable
    }
  }

  function handleSaveRename(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorText(null);
    setDebugMessage(null);
    setStatusNote(null);

    const trimmedName = renameDraft.trim();
    const trimmedProf = profDraft.trim();

    if (!trimmedName) {
      setErrorText(tAdmin('errors.emptyName'));
      return;
    }
    if (trimmedName.length > MAX_COURSE_NAME_LENGTH) {
      setErrorText(tAdmin('errors.nameTooLong'));
      return;
    }
    if (trimmedProf.length > MAX_PROFESSOR_NAME_LENGTH) {
      setErrorText(tAdmin('errors.professorTooLong'));
      return;
    }

    startRenameTransition(async () => {
      const result = await renameCourseAction(
        course.id,
        trimmedName,
        trimmedProf
      );
      if (!result.ok) {
        setErrorText(tAdmin(`errors.${result.errorKey ?? 'renameFailed'}`));
        setDebugMessage(result.debugMessage ?? null);
        return;
      }

      setCourseName(result.name ?? trimmedName);
      setProfessorName(result.professor_name ?? trimmedProf);
      setRenameDraft(result.name ?? trimmedName);
      setProfDraft(result.professor_name ?? trimmedProf);
      setIsRenaming(false);
      router.refresh();
    });
  }

  function handleConfirmResetCode() {
    if (!isOwner) return;
    setErrorText(null);
    setDebugMessage(null);
    setStatusNote(null);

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

  function handleConfirmDeleteCourse(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!isOwner) return;
    setErrorText(null);
    setDebugMessage(null);

    if (deleteConfirmText.trim() !== courseName.trim()) {
      setErrorText(tAdmin('errors.confirmMismatch'));
      return;
    }

    startDeleteTransition(async () => {
      const result = await deleteCourseAction(
        course.id,
        deleteConfirmText.trim()
      );
      if (!result.ok) {
        setErrorText(tAdmin(`errors.${result.errorKey ?? 'deleteFailed'}`));
        setDebugMessage(result.debugMessage ?? null);
        return;
      }

      onDeleted(course.id);
      router.refresh();
    });
  }

  function handleConfirmRemoveMember(userId: string) {
    if (!isOwner) return;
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

  function handleAdminChangeRequest(requestType: 'delete_course' | 'reset_code') {
    setErrorText(null);
    setDebugMessage(null);
    setStatusNote(null);

    startRequestTransition(async () => {
      const result = await submitChangeRequestAction(course.id, requestType);
      if (!result.ok) {
        setErrorText(
          result.errorKey === 'alreadyPending'
            ? tAdmin('requests.alreadyPending')
            : tAdmin('requests.submitFailed')
        );
        setDebugMessage(result.debugMessage ?? null);
        return;
      }

      if (requestType === 'delete_course') {
        setPendingDeleteReq(true);
        setStatusNote(tAdmin('requests.deleteSubmitted'));
      } else {
        setPendingResetReq(true);
        setStatusNote(tAdmin('requests.resetSubmitted'));
      }
      router.refresh();
    });
  }

  return (
    <article className="py-8 first:pt-2">
      {/* Course title + rename/delete */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        {isRenaming ? (
          <form
            onSubmit={handleSaveRename}
            className="w-full space-y-3"
            noValidate
          >
            <div className="grid gap-2.5 sm:grid-cols-2">
              <div className="space-y-1">
                <label
                  htmlFor={`rename-name-${course.id}`}
                  className="block text-xs font-medium text-muted"
                >
                  {tAdmin('courseNameLabel')}
                </label>
                <input
                  id={`rename-name-${course.id}`}
                  type="text"
                  autoFocus
                  maxLength={MAX_COURSE_NAME_LENGTH}
                  value={renameDraft}
                  onChange={(e) => setRenameDraft(e.target.value)}
                  className="block min-h-10 w-full rounded-md border border-border bg-card px-3 py-2 text-base text-text focus:border-accent focus:outline-none sm:text-sm"
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor={`rename-prof-${course.id}`}
                  className="block text-xs font-medium text-muted"
                >
                  {tAdmin('professorNameLabel')}
                </label>
                <input
                  id={`rename-prof-${course.id}`}
                  type="text"
                  maxLength={MAX_PROFESSOR_NAME_LENGTH}
                  value={profDraft}
                  onChange={(e) => setProfDraft(e.target.value)}
                  placeholder={tAdmin('professorNamePlaceholder')}
                  className="block min-h-10 w-full rounded-md border border-border bg-card px-3 py-2 text-base text-text placeholder:text-muted/70 focus:border-accent focus:outline-none sm:text-sm"
                />
              </div>
            </div>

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
                  setProfDraft(professorName);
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
            <div className="min-w-0">
              <h3 className="text-xl font-semibold text-text">{courseName}</h3>
              {professorName.trim().length > 0 && (
                <p className="mt-0.5 text-sm text-muted">{professorName}</p>
              )}
              {!isOwner && (
                <p className="mt-1 text-xs text-muted">
                  {tAdmin('membersHeading', { count: course.member_count })}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3 text-sm">
              {canRename && (
                <button
                  type="button"
                  onClick={() => {
                    setRenameDraft(courseName);
                    setProfDraft(professorName);
                    setIsRenaming(true);
                    setConfirmingDelete(false);
                    setErrorText(null);
                  }}
                  className="w-fit text-muted underline-offset-4 transition-colors hover:text-accent hover:underline"
                >
                  {tAdmin('rename')}
                </button>
              )}
              {isOwner && !confirmingDelete && (
                <button
                  type="button"
                  onClick={() => {
                    setConfirmingDelete(true);
                    setConfirmingReset(false);
                    setDeleteConfirmText('');
                    setErrorText(null);
                  }}
                  className="inline-flex w-fit items-center gap-1 text-muted underline-offset-4 transition-colors hover:text-error hover:underline"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{tAdmin('deleteCourse')}</span>
                </button>
              )}
            </div>
          </>
        )}
      </div>

      {statusNote && (
        <div
          role="status"
          className="mt-4 border-l-2 border-accent bg-soft-accent px-3.5 py-2.5 text-sm text-text"
        >
          {statusNote}
        </div>
      )}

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

      {/* Owner delete course typed confirmation */}
      {isOwner && confirmingDelete && (
        <form
          onSubmit={handleConfirmDeleteCourse}
          className="mt-4 space-y-3 rounded-md border border-error/40 bg-card p-4 text-sm"
          noValidate
        >
          <p className="text-text">
            {tAdmin('deleteCourseWarning', { name: courseName })}
          </p>
          <div className="space-y-1.5">
            <label
              htmlFor={`delete-course-${course.id}`}
              className="block text-xs font-medium text-muted"
            >
              {tAdmin('deleteConfirmLabel', { name: courseName })}
            </label>
            <input
              id={`delete-course-${course.id}`}
              type="text"
              autoComplete="off"
              value={deleteConfirmText}
              onChange={(e) => setDeleteConfirmText(e.target.value)}
              placeholder={courseName}
              className="block min-h-10 w-full rounded-md border border-border bg-bg px-3 py-2 text-sm text-text placeholder:text-muted/70 focus:border-error focus:outline-none sm:max-w-sm"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              disabled={
                isDeletingCourse ||
                deleteConfirmText.trim() !== courseName.trim()
              }
              className="min-h-9 rounded-md bg-error px-3.5 py-1.5 text-xs font-semibold text-on-accent transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isDeletingCourse
                ? tAdmin('deletingCourse')
                : tAdmin('deleteCourseConfirmButton')}
            </button>
            <button
              type="button"
              disabled={isDeletingCourse}
              onClick={() => {
                setConfirmingDelete(false);
                setDeleteConfirmText('');
                setErrorText(null);
              }}
              className="min-h-9 rounded-md border border-border bg-bg px-3 py-1.5 text-xs text-muted hover:text-text"
            >
              {tCommon('cancel')}
            </button>
          </div>
        </form>
      )}

      {/* Join code row (owner sees all; admin sees read-only ONLY for own created courses) */}
      {canViewCode ? (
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

            {isOwner && !confirmingReset && (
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
      ) : null}

      {/* Owner reset confirmation */}
      {isOwner && confirmingReset && (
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

      {/* Admin approval request buttons (non-owner admin only) */}
      {!isOwner && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={pendingResetReq || isSubmittingRequest}
            onClick={() => handleAdminChangeRequest('reset_code')}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-border bg-card px-3.5 py-1.5 text-xs font-medium text-text transition-colors hover:border-accent hover:text-accent disabled:cursor-not-allowed disabled:opacity-55"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {pendingResetReq
                ? tAdmin('requests.resetPending')
                : tAdmin('requests.requestResetCode')}
            </span>
          </button>

          <button
            type="button"
            disabled={pendingDeleteReq || isSubmittingRequest}
            onClick={() => handleAdminChangeRequest('delete_course')}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-border bg-card px-3.5 py-1.5 text-xs font-medium text-error transition-colors hover:border-error hover:bg-error-soft disabled:cursor-not-allowed disabled:opacity-55"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {pendingDeleteReq
                ? tAdmin('requests.deletePending')
                : tAdmin('requests.requestDelete')}
            </span>
          </button>
        </div>
      )}

      {/* Members list — OWNER ONLY (admins cannot see member emails or remove members) */}
      {isOwner && (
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
      )}
    </article>
  );
}

export function AdminCoursesView({
  isOwner,
  initialCourses,
  initialStaff,
  openReportCount,
  pendingRequestCount,
}: {
  isOwner: boolean;
  initialCourses: AdminCourse[];
  initialStaff: StaffMemberItem[];
  openReportCount: number;
  pendingRequestCount: number;
}) {
  const tAdmin = useTranslations('admin');
  const tRoles = useTranslations('admin.roleManagement');
  const tProfileRoles = useTranslations('profile.details.roles');
  const router = useRouter();

  const [courses, setCourses] = useState<AdminCourse[]>(initialCourses);
  const [staff, setStaff] = useState<StaffMemberItem[]>(initialStaff);

  useEffect(() => {
    setCourses(initialCourses);
  }, [initialCourses]);

  useEffect(() => {
    setStaff(initialStaff);
  }, [initialStaff]);

  // Create course form
  const [newCourseName, setNewCourseName] = useState('');
  const [newProfessorName, setNewProfessorName] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);
  const [createDebug, setCreateDebug] = useState<string | null>(null);
  const [createdCode, setCreatedCode] = useState<string | null>(null);
  const [isCreating, startCreateTransition] = useTransition();

  // Owner-only role management state
  const [roleEmail, setRoleEmail] = useState('');
  const [roleStatus, setRoleStatus] = useState<string | null>(null);
  const [roleError, setRoleError] = useState<string | null>(null);
  const [roleDebug, setRoleDebug] = useState<string | null>(null);
  const [isUpdatingRole, startRoleTransition] = useTransition();

  function handleCreateCourse(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreateError(null);
    setCreateDebug(null);
    setCreatedCode(null);

    const trimmedName = newCourseName.trim();
    const trimmedProf = newProfessorName.trim();

    if (!trimmedName) {
      setCreateError(tAdmin('errors.emptyName'));
      return;
    }
    if (trimmedName.length > MAX_COURSE_NAME_LENGTH) {
      setCreateError(tAdmin('errors.nameTooLong'));
      return;
    }
    if (!trimmedProf) {
      setCreateError(tAdmin('errors.emptyProfessor'));
      return;
    }
    if (trimmedProf.length > MAX_PROFESSOR_NAME_LENGTH) {
      setCreateError(tAdmin('errors.professorTooLong'));
      return;
    }

    startCreateTransition(async () => {
      const result = await createCourseAction(trimmedName, trimmedProf);
      if (!result.ok || !result.course) {
        setCreateError(tAdmin(`errors.${result.errorKey ?? 'createFailed'}`));
        setCreateDebug(result.debugMessage ?? null);
        return;
      }

      setCourses((prev) => [
        {
          ...result.course!,
          is_creator: true,
          member_count: 1,
          pending_delete_request: false,
          pending_reset_request: false,
          members: [],
        },
        ...prev,
      ]);
      setNewCourseName('');
      setNewProfessorName('');
      setCreatedCode(result.course.code);
      router.refresh();
    });
  }

  function handleSetRole(targetEmail: string, nextRole: 'admin' | 'member') {
    setRoleError(null);
    setRoleDebug(null);
    setRoleStatus(null);

    const trimmed = targetEmail.trim().toLowerCase();
    if (!trimmed || !isValidEmailFormat(trimmed)) {
      setRoleError(tRoles('errors.invalidEmail'));
      return;
    }

    startRoleTransition(async () => {
      const result = await setUserRoleAction(trimmed, nextRole);
      if (!result.ok) {
        setRoleError(tRoles(`errors.${result.errorKey ?? 'roleFailed'}`));
        setRoleDebug(result.debugMessage ?? null);
        return;
      }

      setRoleEmail('');
      setRoleStatus(
        nextRole === 'admin'
          ? tRoles('promotedSuccess', { email: trimmed })
          : tRoles('demotedSuccess', { email: trimmed })
      );

      if (result.member) {
        if (nextRole === 'admin') {
          setStaff((prev) => {
            const exists = prev.some(
              (s) => s.user_id === result.member!.user_id
            );
            if (exists) return prev;
            return [
              ...prev,
              {
                ...result.member!,
                created_at: new Date().toISOString(),
              },
            ];
          });
        } else {
          setStaff((prev) =>
            prev.filter((s) => s.user_id !== result.member!.user_id)
          );
        }
      }
      router.refresh();
    });
  }

  return (
    <section className="mx-auto w-full max-w-3xl">
      <div className="mb-5">
        <BackButton fallbackHref="/" />
      </div>

      <div className="mb-6 border-b border-border pb-6">
        <h1 className="text-3xl font-normal tracking-tight text-text sm:text-4xl">
          {isOwner ? tAdmin('ownerTitle') : tAdmin('title')}
        </h1>
        <p className="mt-2 text-sm text-muted">
          {isOwner ? tAdmin('ownerSubtitle') : tAdmin('subtitle')}
        </p>
      </div>

      {/* Staff section nav: Courses | Reports | Requests (owner only) */}
      <nav
        aria-label={tAdmin('navAria')}
        className="mb-8 flex gap-6 overflow-x-auto border-b border-border"
      >
        <Link
          href="/admin"
          aria-current="page"
          className="-mb-px min-h-10 shrink-0 whitespace-nowrap border-b-2 border-accent pb-2 text-sm font-semibold text-accent"
        >
          {tAdmin('tabs.courses')}
        </Link>
        <Link
          href="/admin/reports"
          className="-mb-px flex min-h-10 shrink-0 items-center gap-2 whitespace-nowrap border-b-2 border-transparent pb-2 text-sm text-muted transition-colors hover:text-text"
        >
          <span>{tAdmin('tabs.reports')}</span>
          {openReportCount > 0 && (
            <span className="rounded-sm bg-error-soft px-1.5 py-0.5 text-xs font-semibold text-error">
              {openReportCount}
            </span>
          )}
        </Link>
        {isOwner && (
          <Link
            href="/admin/requests"
            className="-mb-px flex min-h-10 shrink-0 items-center gap-2 whitespace-nowrap border-b-2 border-transparent pb-2 text-sm text-muted transition-colors hover:text-text"
          >
            <span>{tAdmin('tabs.requests')}</span>
            {pendingRequestCount > 0 && (
              <span className="rounded-sm bg-error-soft px-1.5 py-0.5 text-xs font-semibold text-error">
                {pendingRequestCount}
              </span>
            )}
          </Link>
        )}
      </nav>

      {/* Owner-only role management */}
      {isOwner && (
        <div className="mb-8 border-b border-border pb-8">
          <h2 className="text-lg font-semibold text-text">
            {tRoles('heading')}
          </h2>
          <p className="mt-1 text-sm text-muted">{tRoles('description')}</p>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSetRole(roleEmail, 'admin');
            }}
            className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end"
            noValidate
          >
            <div className="flex-1 space-y-1.5">
              <label
                htmlFor="role-manage-email"
                className="block text-sm font-medium text-text"
              >
                {tRoles('emailLabel')}
              </label>
              <input
                id="role-manage-email"
                type="email"
                autoComplete="off"
                value={roleEmail}
                onChange={(e) => {
                  setRoleEmail(e.target.value);
                  if (roleError) setRoleError(null);
                  if (roleStatus) setRoleStatus(null);
                }}
                placeholder={tRoles('emailPlaceholder')}
                className="block min-h-11 w-full rounded-md border border-border bg-card px-3.5 py-2.5 text-base text-text placeholder:text-muted/70 focus:border-accent focus:outline-none sm:text-sm"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="submit"
                disabled={isUpdatingRole}
                className="min-h-11 shrink-0 rounded-md bg-accent px-4 py-2 text-sm font-semibold text-on-accent transition-colors hover:bg-accent-hover disabled:opacity-60"
              >
                {tRoles('promoteButton')}
              </button>
              <button
                type="button"
                disabled={isUpdatingRole}
                onClick={() => handleSetRole(roleEmail, 'member')}
                className="min-h-11 shrink-0 rounded-md border border-border bg-card px-4 py-2 text-sm font-medium text-muted transition-colors hover:border-error hover:text-error disabled:opacity-60"
              >
                {tRoles('demoteButton')}
              </button>
            </div>
          </form>

          {roleStatus && (
            <div
              role="status"
              className="mt-4 border-l-2 border-accent bg-soft-accent px-4 py-3 text-sm text-text"
            >
              {roleStatus}
            </div>
          )}

          {roleError && (
            <div
              role="alert"
              className="mt-4 space-y-1 border-l-2 border-error bg-error-soft px-4 py-3 text-sm text-error"
            >
              <p>{roleError}</p>
              {roleDebug && (
                <p className="font-mono text-xs opacity-80">{roleDebug}</p>
              )}
            </div>
          )}

          {/* Current staff list */}
          {staff.length > 0 && (
            <div className="mt-5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
                {tRoles('currentStaffHeading')}
              </h3>
              <ul className="mt-2.5 divide-y divide-border rounded-lg border border-border bg-card">
                {staff.map((person) => (
                  <li
                    key={person.user_id}
                    className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-medium text-text">
                          {person.display_name}
                        </span>
                        <span className="rounded-sm bg-soft-accent px-1.5 py-0.5 text-xs font-semibold text-accent">
                          {tProfileRoles(person.role)}
                        </span>
                      </div>
                      <p className="truncate text-xs text-muted">
                        {person.email}
                      </p>
                    </div>

                    {person.role === 'admin' && (
                      <button
                        type="button"
                        disabled={isUpdatingRole}
                        onClick={() => handleSetRole(person.email, 'member')}
                        className="w-fit shrink-0 text-xs font-medium text-muted underline-offset-4 transition-colors hover:text-error hover:underline disabled:opacity-50"
                      >
                        {tRoles('demoteButton')}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Create course */}
      <div className="border-b border-border pb-8">
        <h2 className="text-lg font-semibold text-text">
          {tAdmin('createHeading')}
        </h2>

        <form
          onSubmit={handleCreateCourse}
          className="mt-4 space-y-3"
          noValidate
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="new-course-name"
                className="block text-sm font-medium text-text"
              >
                {tAdmin('courseNameLabel')}
              </label>
              <input
                id="new-course-name"
                type="text"
                required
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

            <div className="space-y-1.5">
              <label
                htmlFor="new-professor-name"
                className="block text-sm font-medium text-text"
              >
                {tAdmin('professorNameLabel')}
              </label>
              <input
                id="new-professor-name"
                type="text"
                required
                maxLength={MAX_PROFESSOR_NAME_LENGTH}
                value={newProfessorName}
                onChange={(e) => {
                  setNewProfessorName(e.target.value);
                  if (createError) setCreateError(null);
                }}
                placeholder={tAdmin('professorNamePlaceholder')}
                className="block min-h-11 w-full rounded-md border border-border bg-card px-3.5 py-2.5 text-base text-text placeholder:text-muted/70 focus:border-accent focus:outline-none sm:text-sm"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={isCreating}
            className="min-h-11 rounded-md bg-accent px-5 py-2.5 text-sm font-semibold text-on-accent transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-60"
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
              <AdminCourseItem
                key={course.id}
                course={course}
                isOwner={isOwner}
                onDeleted={(deletedId) =>
                  setCourses((prev) => prev.filter((c) => c.id !== deletedId))
                }
              />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
