'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Check,
  Copy,
  GripVertical,
  MoreVertical,
  Plus,
  X,
} from 'lucide-react';
import {
  createCourseAction,
  deleteCourseAction,
  renameCourseAction,
  resetCourseCodeAction,
} from '@/app/actions/admin';
import { submitChangeRequestAction } from '@/app/actions/requests';
import {
  joinCourseAction,
  leaveRoomFromListAction,
  reorderMyRoomsAction,
} from '@/app/actions/rooms';
import {
  isOwnerRole,
  isStaffRole,
  type JoinedRoom,
  type UserRole,
} from '@/lib/types';
import {
  MAX_COURSE_NAME_LENGTH,
  MAX_PROFESSOR_NAME_LENGTH,
} from '@/lib/validation';

type ActiveModal =
  | null
  | { type: 'code'; room: JoinedRoom }
  | { type: 'rename'; room: JoinedRoom }
  | { type: 'resetCode'; room: JoinedRoom }
  | { type: 'delete'; room: JoinedRoom }
  | { type: 'leave'; room: JoinedRoom };

export function MyRoomsView({
  initialRooms,
  role,
}: {
  initialRooms: JoinedRoom[];
  role: UserRole;
}) {
  const tRooms = useTranslations('rooms');
  const tAdmin = useTranslations('admin');
  const tCommon = useTranslations('common');
  const router = useRouter();

  const isOwner = isOwnerRole(role);
  const isStaff = isStaffRole(role);

  const [rooms, setRooms] = useState<JoinedRoom[]>(initialRooms);
  useEffect(() => {
    setRooms(initialRooms);
  }, [initialRooms]);

  // Top forms: join or create
  const [activeTopForm, setActiveTopForm] = useState<'none' | 'join' | 'create'>(
    'none'
  );

  // Join course state
  const [joinCode, setJoinCode] = useState('');
  const [joinErrorKey, setJoinErrorKey] = useState<
    'invalidCode' | 'alreadyJoined' | 'rateLimited' | 'generic' | null
  >(null);
  const [joinDebug, setJoinDebug] = useState<string | null>(null);
  const [isJoining, startJoinTransition] = useTransition();

  // Create course state (staff/owner)
  const [newCourseName, setNewCourseName] = useState('');
  const [newProfessorName, setNewProfessorName] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);
  const [createDebug, setCreateDebug] = useState<string | null>(null);
  const [isCreating, startCreateTransition] = useTransition();

  // Status banner / toast
  const [statusBanner, setStatusBanner] = useState<{
    message: string;
    code?: string;
    isError?: boolean;
  } | null>(null);
  const [copiedBannerCode, setCopiedBannerCode] = useState(false);

  // Three-dots dropdown state
  const [openMenuRoomId, setOpenMenuRoomId] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  // Active action modal
  const [activeModal, setActiveModal] = useState<ActiveModal>(null);
  const [renameName, setRenameName] = useState('');
  const [renameProfessor, setRenameProfessor] = useState('');
  const [deleteConfirmInput, setDeleteConfirmInput] = useState('');
  const [modalError, setModalError] = useState<string | null>(null);
  const [modalDebug, setModalDebug] = useState<string | null>(null);
  const [copiedModalCode, setCopiedModalCode] = useState(false);
  const [isModalPending, startModalTransition] = useTransition();

  // Drag-and-drop state (desktop)
  const [draggedRoomId, setDraggedRoomId] = useState<string | null>(null);
  const [dragOverRoomId, setDragOverRoomId] = useState<string | null>(null);

  useEffect(() => {
    if (!openMenuRoomId) return;

    function handlePointerDown(event: MouseEvent | TouchEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setOpenMenuRoomId(null);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpenMenuRoomId(null);
      }
    }

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openMenuRoomId]);

  useEffect(() => {
    if (!activeModal) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !isModalPending) {
        setActiveModal(null);
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [activeModal, isModalPending]);

  async function copyToClipboard(text: string, onSuccess: () => void) {
    try {
      await navigator.clipboard.writeText(text);
      onSuccess();
    } catch {
      // Clipboard unavailable
    }
  }

  function openJoinForm() {
    setActiveTopForm('join');
    setJoinErrorKey(null);
    setJoinDebug(null);
    setStatusBanner(null);
  }

  function openCreateForm() {
    setActiveTopForm('create');
    setCreateError(null);
    setCreateDebug(null);
    setStatusBanner(null);
  }

  function closeTopForm() {
    setActiveTopForm('none');
    setJoinCode('');
    setJoinErrorKey(null);
    setJoinDebug(null);
    setNewCourseName('');
    setNewProfessorName('');
    setCreateError(null);
    setCreateDebug(null);
  }

  function handleJoinSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setJoinErrorKey(null);
    setJoinDebug(null);
    setStatusBanner(null);

    if (!joinCode.trim()) {
      setJoinErrorKey('invalidCode');
      return;
    }

    startJoinTransition(async () => {
      const result = await joinCourseAction(joinCode);

      if (result.status === 'joined') {
        setJoinCode('');
        setActiveTopForm('none');
        setStatusBanner({
          message: tRooms('joinedSuccess', { name: result.courseName ?? '' }),
        });
        router.refresh();
        return;
      }

      if (result.status === 'invalid_code') {
        setJoinErrorKey('invalidCode');
        return;
      }
      if (result.status === 'already_joined') {
        setJoinErrorKey('alreadyJoined');
        return;
      }
      if (result.status === 'rate_limited') {
        setJoinErrorKey('rateLimited');
        return;
      }

      setJoinErrorKey('generic');
      setJoinDebug(result.debugMessage ?? null);
    });
  }

  function handleCreateSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreateError(null);
    setCreateDebug(null);
    setStatusBanner(null);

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

      setNewCourseName('');
      setNewProfessorName('');
      setActiveTopForm('none');
      setStatusBanner({
        message: tAdmin('createSuccess', { code: result.course.code }),
        code: result.course.code,
      });
      router.refresh();
    });
  }

  async function persistOrder(nextRooms: JoinedRoom[], previousRooms: JoinedRoom[]) {
    setRooms(nextRooms);
    const result = await reorderMyRoomsAction(nextRooms.map((r) => r.id));
    if (!result.ok) {
      setRooms(previousRooms);
      setStatusBanner({
        message: tRooms('errors.reorderFailed'),
        isError: true,
      });
    }
  }

  function handleMoveRoom(index: number, direction: -1 | 1) {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= rooms.length) return;
    const prev = rooms;
    const next = [...rooms];
    const [moved] = next.splice(index, 1);
    next.splice(targetIndex, 0, moved);
    setOpenMenuRoomId(null);
    void persistOrder(next, prev);
  }

  function handleDropOnRoom(targetRoomId: string) {
    if (!draggedRoomId || draggedRoomId === targetRoomId) {
      setDraggedRoomId(null);
      setDragOverRoomId(null);
      return;
    }

    const fromIndex = rooms.findIndex((r) => r.id === draggedRoomId);
    const toIndex = rooms.findIndex((r) => r.id === targetRoomId);
    setDraggedRoomId(null);
    setDragOverRoomId(null);

    if (fromIndex === -1 || toIndex === -1) return;

    const prev = rooms;
    const next = [...rooms];
    const [moved] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, moved);
    void persistOrder(next, prev);
  }

  function openModal(modal: ActiveModal) {
    setOpenMenuRoomId(null);
    setModalError(null);
    setModalDebug(null);
    setCopiedModalCode(false);
    setDeleteConfirmInput('');
    if (modal?.type === 'rename') {
      setRenameName(modal.room.name);
      setRenameProfessor(modal.room.professor_name);
    }
    setActiveModal(modal);
  }

  function handleSubmitRequest(
    room: JoinedRoom,
    requestType: 'delete_course' | 'reset_code'
  ) {
    setOpenMenuRoomId(null);
    setStatusBanner(null);

    startModalTransition(async () => {
      const result = await submitChangeRequestAction(room.id, requestType);
      if (!result.ok) {
        setStatusBanner({
          message:
            result.errorKey === 'alreadyPending'
              ? tRooms('menu.requestAlreadyPending')
              : tRooms('menu.requestFailed'),
          isError: true,
        });
        return;
      }

      setRooms((prev) =>
        prev.map((r) =>
          r.id === room.id
            ? {
                ...r,
                pending_delete_request:
                  requestType === 'delete_course'
                    ? true
                    : r.pending_delete_request,
                pending_reset_request:
                  requestType === 'reset_code' ? true : r.pending_reset_request,
              }
            : r
        )
      );
      setStatusBanner({
        message:
          requestType === 'delete_course'
            ? tRooms('menu.deleteRequestedSuccess', { name: room.name })
            : tRooms('menu.resetRequestedSuccess', { name: room.name }),
      });
      router.refresh();
    });
  }

  function handleRenameSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (activeModal?.type !== 'rename') return;

    setModalError(null);
    setModalDebug(null);

    const trimmedName = renameName.trim();
    const trimmedProf = renameProfessor.trim();

    if (!trimmedName) {
      setModalError(tAdmin('errors.emptyName'));
      return;
    }
    if (trimmedName.length > MAX_COURSE_NAME_LENGTH) {
      setModalError(tAdmin('errors.nameTooLong'));
      return;
    }
    if (trimmedProf.length > MAX_PROFESSOR_NAME_LENGTH) {
      setModalError(tAdmin('errors.professorTooLong'));
      return;
    }

    const targetRoomId = activeModal.room.id;

    startModalTransition(async () => {
      const result = await renameCourseAction(
        targetRoomId,
        trimmedName,
        trimmedProf
      );
      if (!result.ok) {
        setModalError(tAdmin(`errors.${result.errorKey ?? 'renameFailed'}`));
        setModalDebug(result.debugMessage ?? null);
        return;
      }

      setRooms((prev) =>
        prev.map((r) =>
          r.id === targetRoomId
            ? {
                ...r,
                name: result.name ?? trimmedName,
                professor_name: result.professor_name ?? trimmedProf,
              }
            : r
        )
      );
      setActiveModal(null);
      router.refresh();
    });
  }

  function handleConfirmResetCode() {
    if (activeModal?.type !== 'resetCode') return;
    setModalError(null);
    setModalDebug(null);

    const targetRoom = activeModal.room;

    startModalTransition(async () => {
      const result = await resetCourseCodeAction(targetRoom.id);
      if (!result.ok || !result.code) {
        setModalError(tAdmin('errors.resetFailed'));
        setModalDebug(result.debugMessage ?? null);
        return;
      }

      const newCode = result.code;
      setRooms((prev) =>
        prev.map((r) => (r.id === targetRoom.id ? { ...r, code: newCode } : r))
      );
      setActiveModal({
        type: 'code',
        room: { ...targetRoom, code: newCode },
      });
      setStatusBanner({
        message: tRooms('menu.codeResetSuccess', {
          name: targetRoom.name,
          code: newCode,
        }),
        code: newCode,
      });
      router.refresh();
    });
  }

  function handleConfirmDeleteCourse(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (activeModal?.type !== 'delete') return;

    setModalError(null);
    setModalDebug(null);

    const targetRoom = activeModal.room;
    if (deleteConfirmInput.trim() !== targetRoom.name.trim()) {
      setModalError(tAdmin('errors.confirmMismatch'));
      return;
    }

    startModalTransition(async () => {
      const result = await deleteCourseAction(
        targetRoom.id,
        deleteConfirmInput.trim()
      );
      if (!result.ok) {
        setModalError(tAdmin(`errors.${result.errorKey ?? 'deleteFailed'}`));
        setModalDebug(result.debugMessage ?? null);
        return;
      }

      setRooms((prev) => prev.filter((r) => r.id !== targetRoom.id));
      setActiveModal(null);
      setStatusBanner({
        message: tAdmin('courseDeletedSuccess', { name: targetRoom.name }),
      });
      router.refresh();
    });
  }

  function handleConfirmLeaveRoom() {
    if (activeModal?.type !== 'leave') return;
    setModalError(null);
    setModalDebug(null);

    const targetRoom = activeModal.room;

    startModalTransition(async () => {
      const result = await leaveRoomFromListAction(targetRoom.id);
      if (!result.ok) {
        setModalError(tRooms('errors.leaveFailed'));
        setModalDebug(result.debugMessage ?? null);
        return;
      }

      setRooms((prev) => prev.filter((r) => r.id !== targetRoom.id));
      setActiveModal(null);
      router.refresh();
    });
  }

  return (
    <section className="mx-auto w-full max-w-2xl">
      <div className="flex flex-col gap-4 border-b border-border pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-normal tracking-tight text-text sm:text-4xl">
            {tRooms('title')}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-muted sm:text-base">
            {tRooms('subtitle')}
          </p>
        </div>

        {activeTopForm === 'none' && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={openJoinForm}
              className="min-h-11 shrink-0 rounded-md bg-accent px-4 py-2 text-sm font-semibold text-on-accent transition-colors hover:bg-accent-hover"
            >
              {tRooms('joinWithCode')}
            </button>
            {isStaff && (
              <button
                type="button"
                onClick={openCreateForm}
                aria-label={tRooms('createCourse')}
                title={tRooms('createCourse')}
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md border border-border bg-card text-text transition-colors hover:border-accent hover:text-accent"
              >
                <Plus className="h-5 w-5" aria-hidden="true" />
              </button>
            )}
          </div>
        )}
      </div>

      {statusBanner && (
        <div
          role={statusBanner.isError ? 'alert' : 'status'}
          className={`mt-6 flex flex-wrap items-center justify-between gap-3 border-l-2 px-4 py-3 text-sm ${
            statusBanner.isError
              ? 'border-error bg-error-soft text-error'
              : 'border-accent bg-soft-accent text-text'
          }`}
        >
          <span>{statusBanner.message}</span>
          {statusBanner.code && (
            <button
              type="button"
              onClick={() =>
                void copyToClipboard(statusBanner.code!, () => {
                  setCopiedBannerCode(true);
                  window.setTimeout(() => setCopiedBannerCode(false), 2000);
                })
              }
              className="inline-flex min-h-8 items-center gap-1.5 rounded-md border border-border bg-card px-2.5 py-1 text-xs font-semibold text-text transition-colors hover:border-accent hover:text-accent"
            >
              {copiedBannerCode ? (
                <Check className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
              ) : (
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>
                {copiedBannerCode ? tAdmin('copied') : tAdmin('copyCode')}
              </span>
            </button>
          )}
        </div>
      )}

      {/* Join with code form */}
      {activeTopForm === 'join' && (
        <form
          onSubmit={handleJoinSubmit}
          className="mt-6 rounded-lg border border-border bg-card p-5"
          noValidate
        >
          <label
            htmlFor="join-course-code"
            className="block text-sm font-medium text-text"
          >
            {tRooms('joinFormLabel')}
          </label>

          <div className="mt-2.5 flex flex-col gap-2.5 sm:flex-row">
            <input
              id="join-course-code"
              name="code"
              type="text"
              autoFocus
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              maxLength={12}
              value={joinCode}
              onChange={(e) => {
                setJoinCode(e.target.value.toUpperCase());
                if (joinErrorKey) setJoinErrorKey(null);
              }}
              placeholder={tRooms('joinCodePlaceholder')}
              className="block min-h-11 w-full rounded-md border border-border bg-bg px-3.5 py-2 font-mono text-base tracking-[0.2em] text-text placeholder:font-sans placeholder:tracking-normal placeholder:text-muted/70 focus:border-accent focus:outline-none sm:max-w-xs sm:text-sm"
            />

            <div className="flex items-center gap-2">
              <button
                type="submit"
                disabled={isJoining}
                className="min-h-11 rounded-md bg-accent px-5 py-2 text-sm font-semibold text-on-accent transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isJoining ? tRooms('joining') : tRooms('joinSubmit')}
              </button>
              <button
                type="button"
                onClick={closeTopForm}
                disabled={isJoining}
                className="min-h-11 rounded-md border border-border bg-card px-4 py-2 text-sm text-muted transition-colors hover:text-text"
              >
                {tCommon('cancel')}
              </button>
            </div>
          </div>

          {joinErrorKey && (
            <div
              role="alert"
              className="mt-4 space-y-1 border-l-2 border-error bg-error-soft px-3.5 py-2.5 text-sm text-error"
            >
              <p>{tRooms(`errors.${joinErrorKey}`)}</p>
              {joinDebug && (
                <p className="font-mono text-xs opacity-80">{joinDebug}</p>
              )}
            </div>
          )}
        </form>
      )}

      {/* Create course form (owner & admin) */}
      {isStaff && activeTopForm === 'create' && (
        <form
          onSubmit={handleCreateSubmit}
          className="mt-6 space-y-4 rounded-lg border border-border bg-card p-5"
          noValidate
        >
          <h2 className="text-base font-semibold text-text">
            {tAdmin('createHeading')}
          </h2>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="rooms-new-course-name"
                className="block text-sm font-medium text-text"
              >
                {tAdmin('courseNameLabel')}
              </label>
              <input
                id="rooms-new-course-name"
                type="text"
                autoFocus
                required
                maxLength={MAX_COURSE_NAME_LENGTH}
                value={newCourseName}
                onChange={(e) => {
                  setNewCourseName(e.target.value);
                  if (createError) setCreateError(null);
                }}
                placeholder={tAdmin('courseNamePlaceholder')}
                className="block min-h-11 w-full rounded-md border border-border bg-bg px-3.5 py-2 text-base text-text placeholder:text-muted/70 focus:border-accent focus:outline-none sm:text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="rooms-new-professor-name"
                className="block text-sm font-medium text-text"
              >
                {tAdmin('professorNameLabel')}
              </label>
              <input
                id="rooms-new-professor-name"
                type="text"
                required
                maxLength={MAX_PROFESSOR_NAME_LENGTH}
                value={newProfessorName}
                onChange={(e) => {
                  setNewProfessorName(e.target.value);
                  if (createError) setCreateError(null);
                }}
                placeholder={tAdmin('professorNamePlaceholder')}
                className="block min-h-11 w-full rounded-md border border-border bg-bg px-3.5 py-2 text-base text-text placeholder:text-muted/70 focus:border-accent focus:outline-none sm:text-sm"
              />
            </div>
          </div>

          {createError && (
            <div
              role="alert"
              className="space-y-1 border-l-2 border-error bg-error-soft px-3.5 py-2.5 text-sm text-error"
            >
              <p>{createError}</p>
              {createDebug && (
                <p className="font-mono text-xs opacity-80">{createDebug}</p>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              disabled={isCreating}
              className="min-h-11 rounded-md bg-accent px-5 py-2 text-sm font-semibold text-on-accent transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isCreating ? tAdmin('creating') : tAdmin('createSubmit')}
            </button>
            <button
              type="button"
              onClick={closeTopForm}
              disabled={isCreating}
              className="min-h-11 rounded-md border border-border bg-bg px-4 py-2 text-sm text-muted transition-colors hover:text-text"
            >
              {tCommon('cancel')}
            </button>
          </div>
        </form>
      )}

      {/* Room list */}
      {rooms.length === 0 ? (
        <div className="mt-10 rounded-lg border border-border bg-card px-6 py-10 sm:px-10 sm:py-12">
          <h2 className="text-lg font-semibold text-text">
            {tRooms('emptyTitle')}
          </h2>
          <p className="mt-2 max-w-md text-sm leading-relaxed text-muted">
            {tRooms('emptyDescription')}
          </p>

          {activeTopForm === 'none' && (
            <div className="mt-6 flex items-center gap-2.5">
              <button
                type="button"
                onClick={openJoinForm}
                className="min-h-11 rounded-md border border-border bg-soft-accent px-5 py-2.5 text-sm font-semibold text-accent transition-colors hover:border-accent"
              >
                {tRooms('joinWithCode')}
              </button>
              {isStaff && (
                <button
                  type="button"
                  onClick={openCreateForm}
                  aria-label={tRooms('createCourse')}
                  title={tRooms('createCourse')}
                  className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md border border-border bg-bg text-text transition-colors hover:border-accent hover:text-accent"
                >
                  <Plus className="h-5 w-5" aria-hidden="true" />
                </button>
              )}
            </div>
          )}
        </div>
      ) : (
        <ul className="mt-6 divide-y divide-border border-b border-border">
          {rooms.map((room, index) => {
            const isMenuOpen = openMenuRoomId === room.id;
            const isBeingDragged = draggedRoomId === room.id;
            const isDragTarget =
              dragOverRoomId === room.id && draggedRoomId !== room.id;
            const canShowCode = Boolean(
              room.code && (isOwner || (isStaff && room.is_creator))
            );
            const canRename = isOwner || (isStaff && room.is_creator);
            const isNonOwnerAdmin = isStaff && !isOwner;

            return (
              <li
                key={room.id}
                draggable={rooms.length > 1}
                onDragStart={(e) => {
                  setDraggedRoomId(room.id);
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('text/plain', room.id);
                }}
                onDragOver={(e) => {
                  if (!draggedRoomId) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  if (dragOverRoomId !== room.id) {
                    setDragOverRoomId(room.id);
                  }
                }}
                onDragLeave={() => {
                  if (dragOverRoomId === room.id) {
                    setDragOverRoomId(null);
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  handleDropOnRoom(room.id);
                }}
                onDragEnd={() => {
                  setDraggedRoomId(null);
                  setDragOverRoomId(null);
                }}
                className={`relative flex items-center gap-2 transition-colors ${
                  isBeingDragged ? 'opacity-50' : ''
                } ${isDragTarget ? 'border-t-2 border-t-accent bg-soft-accent/40' : ''}`}
              >
                {/* Desktop drag handle */}
                {rooms.length > 1 && (
                  <span
                    aria-label={tRooms('reorder.dragAria', { name: room.name })}
                    title={tRooms('reorder.dragHint')}
                    className="hidden h-10 w-7 shrink-0 cursor-grab items-center justify-center rounded-md text-muted/70 transition-colors hover:text-text active:cursor-grabbing sm:inline-flex"
                  >
                    <GripVertical className="h-4 w-4" aria-hidden="true" />
                  </span>
                )}

                <Link
                  href={`/rooms/${room.id}`}
                  aria-label={`${room.name} — ${tRooms('openRoom')}`}
                  className="group flex min-h-16 min-w-0 flex-1 items-center justify-between gap-3 py-4 transition-colors hover:text-accent"
                >
                  <div className="min-w-0">
                    <p className="truncate text-lg text-text transition-colors group-hover:text-accent">
                      {room.name}
                    </p>
                    {room.professor_name.trim().length > 0 && (
                      <p className="mt-0.5 truncate text-xs text-muted sm:text-sm">
                        {room.professor_name}
                      </p>
                    )}
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-medium text-muted transition-colors group-hover:text-accent">
                    <span className="hidden sm:inline">
                      {tRooms('openRoom')}
                    </span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </span>
                </Link>

                {/* Three-dots room menu */}
                <div
                  ref={isMenuOpen ? menuRef : null}
                  className="relative shrink-0"
                >
                  <button
                    type="button"
                    onClick={() =>
                      setOpenMenuRoomId((prev) =>
                        prev === room.id ? null : room.id
                      )
                    }
                    aria-label={tRooms('menu.openAria', { name: room.name })}
                    aria-haspopup="menu"
                    aria-expanded={isMenuOpen}
                    className={`inline-flex h-10 w-10 items-center justify-center rounded-md border transition-colors ${
                      isMenuOpen
                        ? 'border-accent bg-soft-accent text-accent'
                        : 'border-transparent text-muted hover:border-border hover:bg-card hover:text-text'
                    }`}
                  >
                    <MoreVertical className="h-4 w-4" aria-hidden="true" />
                  </button>

                  {isMenuOpen && (
                    <div
                      role="menu"
                      aria-label={tRooms('menu.menuAria', { name: room.name })}
                      className="absolute right-0 z-20 mt-1 w-56 rounded-lg border border-border bg-card py-1.5 shadow-sm"
                    >
                      {/* Mobile / keyboard reorder controls */}
                      {rooms.length > 1 && (
                        <>
                          <button
                            type="button"
                            role="menuitem"
                            disabled={index === 0}
                            onClick={() => handleMoveRoom(index, -1)}
                            className="flex min-h-10 w-full items-center gap-2 px-4 py-2 text-left text-sm text-text transition-colors hover:bg-soft-accent hover:text-accent disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{tRooms('reorder.moveUp')}</span>
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            disabled={index === rooms.length - 1}
                            onClick={() => handleMoveRoom(index, 1)}
                            className="flex min-h-10 w-full items-center gap-2 px-4 py-2 text-left text-sm text-text transition-colors hover:bg-soft-accent hover:text-accent disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            <ArrowDown
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            <span>{tRooms('reorder.moveDown')}</span>
                          </button>
                          <div
                            role="separator"
                            className="my-1 border-t border-border"
                          />
                        </>
                      )}

                      {canShowCode && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => openModal({ type: 'code', room })}
                          className="flex min-h-10 w-full items-center px-4 py-2 text-left text-sm text-text transition-colors hover:bg-soft-accent hover:text-accent"
                        >
                          {tRooms('menu.showCode')}
                        </button>
                      )}

                      {canRename && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => openModal({ type: 'rename', room })}
                          className="flex min-h-10 w-full items-center px-4 py-2 text-left text-sm text-text transition-colors hover:bg-soft-accent hover:text-accent"
                        >
                          {tRooms('menu.rename')}
                        </button>
                      )}

                      {/* Owner direct actions */}
                      {isOwner && (
                        <>
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() =>
                              openModal({ type: 'resetCode', room })
                            }
                            className="flex min-h-10 w-full items-center px-4 py-2 text-left text-sm text-text transition-colors hover:bg-soft-accent hover:text-accent"
                          >
                            {tRooms('menu.resetCode')}
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => openModal({ type: 'delete', room })}
                            className="flex min-h-10 w-full items-center px-4 py-2 text-left text-sm text-error transition-colors hover:bg-error-soft"
                          >
                            {tRooms('menu.deleteCourse')}
                          </button>
                        </>
                      )}

                      {/* Admin request actions (ONLY on courses this admin created) */}
                      {isNonOwnerAdmin && room.is_creator && (
                        <>
                          <button
                            type="button"
                            role="menuitem"
                            disabled={
                              room.pending_reset_request || isModalPending
                            }
                            onClick={() =>
                              handleSubmitRequest(room, 'reset_code')
                            }
                            className="flex min-h-10 w-full items-center px-4 py-2 text-left text-sm text-text transition-colors hover:bg-soft-accent hover:text-accent disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {room.pending_reset_request
                              ? tRooms('menu.resetRequested')
                              : tRooms('menu.requestResetCode')}
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            disabled={
                              room.pending_delete_request || isModalPending
                            }
                            onClick={() =>
                              handleSubmitRequest(room, 'delete_course')
                            }
                            className="flex min-h-10 w-full items-center px-4 py-2 text-left text-sm text-error transition-colors hover:bg-error-soft disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {room.pending_delete_request
                              ? tRooms('menu.deleteRequested')
                              : tRooms('menu.requestDelete')}
                          </button>
                        </>
                      )}

                      {(canShowCode || canRename || isOwner || (isNonOwnerAdmin && room.is_creator)) && (
                        <div
                          role="separator"
                          className="my-1 border-t border-border"
                        />
                      )}

                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => openModal({ type: 'leave', room })}
                        className="flex min-h-10 w-full items-center px-4 py-2 text-left text-sm text-error transition-colors hover:bg-error-soft"
                      >
                        {tRooms('menu.leaveRoom')}
                      </button>
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {/* Quiet non-clickable coming soon placeholder */}
      <div className="mt-10 rounded-lg border border-dashed border-border bg-card/60 px-5 py-4">
        <p className="text-sm font-semibold text-text">
          {tRooms('comingSoon.title')}
        </p>
        <p className="mt-1 text-xs leading-relaxed text-muted">
          {tRooms('comingSoon.description')}
        </p>
      </div>

      {/* Action Modal */}
      {activeModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-text/30 p-4 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isModalPending) {
              setActiveModal(null);
            }
          }}
        >
          <div className="w-full max-w-md rounded-lg border border-border bg-card p-6 shadow-sm">
            <div className="flex items-start justify-between gap-3">
              <h2 className="text-lg font-semibold text-text">
                {activeModal.type === 'code' && tRooms('menu.showCode')}
                {activeModal.type === 'rename' && tRooms('menu.rename')}
                {activeModal.type === 'resetCode' && tRooms('menu.resetCode')}
                {activeModal.type === 'delete' && tRooms('menu.deleteCourse')}
                {activeModal.type === 'leave' && tRooms('menu.leaveRoom')}
              </h2>
              <button
                type="button"
                disabled={isModalPending}
                onClick={() => setActiveModal(null)}
                aria-label={tCommon('cancel')}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-bg hover:text-text"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {/* Show join code modal */}
            {activeModal.type === 'code' && (
              <div className="mt-4 space-y-4">
                <p className="text-sm text-muted">{activeModal.room.name}</p>
                <div className="flex items-center justify-between gap-3 rounded-md border border-border bg-bg px-4 py-3">
                  <span className="font-mono text-xl font-semibold tracking-[0.2em] text-text">
                    {activeModal.room.code}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      if (!activeModal.room.code) return;
                      void copyToClipboard(activeModal.room.code, () => {
                        setCopiedModalCode(true);
                        window.setTimeout(() => setCopiedModalCode(false), 2000);
                      });
                    }}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-xs font-semibold text-text transition-colors hover:border-accent hover:text-accent"
                  >
                    {copiedModalCode ? (
                      <Check
                        className="h-3.5 w-3.5 text-accent"
                        aria-hidden="true"
                      />
                    ) : (
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>
                      {copiedModalCode ? tAdmin('copied') : tAdmin('copyCode')}
                    </span>
                  </button>
                </div>
              </div>
            )}

            {/* Rename course modal */}
            {activeModal.type === 'rename' && (
              <form
                onSubmit={handleRenameSubmit}
                className="mt-4 space-y-4"
                noValidate
              >
                <div className="space-y-1.5">
                  <label
                    htmlFor="modal-rename-name"
                    className="block text-sm font-medium text-text"
                  >
                    {tAdmin('courseNameLabel')}
                  </label>
                  <input
                    id="modal-rename-name"
                    type="text"
                    autoFocus
                    maxLength={MAX_COURSE_NAME_LENGTH}
                    value={renameName}
                    onChange={(e) => setRenameName(e.target.value)}
                    className="block min-h-11 w-full rounded-md border border-border bg-bg px-3.5 py-2 text-base text-text focus:border-accent focus:outline-none sm:text-sm"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="modal-rename-professor"
                    className="block text-sm font-medium text-text"
                  >
                    {tAdmin('professorNameLabel')}
                  </label>
                  <input
                    id="modal-rename-professor"
                    type="text"
                    maxLength={MAX_PROFESSOR_NAME_LENGTH}
                    value={renameProfessor}
                    onChange={(e) => setRenameProfessor(e.target.value)}
                    placeholder={tAdmin('professorNamePlaceholder')}
                    className="block min-h-11 w-full rounded-md border border-border bg-bg px-3.5 py-2 text-base text-text placeholder:text-muted/70 focus:border-accent focus:outline-none sm:text-sm"
                  />
                </div>

                {modalError && (
                  <div
                    role="alert"
                    className="space-y-1 border-l-2 border-error bg-error-soft px-3 py-2 text-sm text-error"
                  >
                    <p>{modalError}</p>
                    {modalDebug && (
                      <p className="font-mono text-xs opacity-80">
                        {modalDebug}
                      </p>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="submit"
                    disabled={isModalPending}
                    className="min-h-10 rounded-md bg-accent px-4 py-2 text-sm font-semibold text-on-accent transition-colors hover:bg-accent-hover disabled:opacity-60"
                  >
                    {isModalPending ? tCommon('saving') : tCommon('save')}
                  </button>
                  <button
                    type="button"
                    disabled={isModalPending}
                    onClick={() => setActiveModal(null)}
                    className="min-h-10 rounded-md border border-border bg-bg px-4 py-2 text-sm text-muted hover:text-text"
                  >
                    {tCommon('cancel')}
                  </button>
                </div>
              </form>
            )}

            {/* Reset code confirm modal (owner) */}
            {activeModal.type === 'resetCode' && (
              <div className="mt-4 space-y-4">
                <p className="text-sm leading-relaxed text-muted">
                  {tAdmin('resetConfirmMessage')}
                </p>
                {modalError && (
                  <p role="alert" className="text-sm text-error">
                    {modalError}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isModalPending}
                    onClick={handleConfirmResetCode}
                    className="min-h-10 rounded-md bg-accent px-4 py-2 text-sm font-semibold text-on-accent transition-colors hover:bg-accent-hover disabled:opacity-60"
                  >
                    {isModalPending
                      ? tAdmin('resetting')
                      : tAdmin('resetConfirmButton')}
                  </button>
                  <button
                    type="button"
                    disabled={isModalPending}
                    onClick={() => setActiveModal(null)}
                    className="min-h-10 rounded-md border border-border bg-bg px-4 py-2 text-sm text-muted hover:text-text"
                  >
                    {tCommon('cancel')}
                  </button>
                </div>
              </div>
            )}

            {/* Delete course typed confirmation modal (owner) */}
            {activeModal.type === 'delete' && (
              <form
                onSubmit={handleConfirmDeleteCourse}
                className="mt-4 space-y-4"
                noValidate
              >
                <p className="text-sm leading-relaxed text-muted">
                  {tAdmin('deleteCourseWarning', {
                    name: activeModal.room.name,
                  })}
                </p>

                <div className="space-y-1.5">
                  <label
                    htmlFor="modal-delete-confirm-name"
                    className="block text-sm font-medium text-text"
                  >
                    {tAdmin('deleteConfirmLabel', {
                      name: activeModal.room.name,
                    })}
                  </label>
                  <input
                    id="modal-delete-confirm-name"
                    type="text"
                    autoFocus
                    autoComplete="off"
                    value={deleteConfirmInput}
                    onChange={(e) => {
                      setDeleteConfirmInput(e.target.value);
                      if (modalError) setModalError(null);
                    }}
                    placeholder={activeModal.room.name}
                    className="block min-h-11 w-full rounded-md border border-border bg-bg px-3.5 py-2 text-base text-text placeholder:text-muted/70 focus:border-error focus:outline-none sm:text-sm"
                  />
                </div>

                {modalError && (
                  <div
                    role="alert"
                    className="space-y-1 border-l-2 border-error bg-error-soft px-3 py-2 text-sm text-error"
                  >
                    <p>{modalError}</p>
                    {modalDebug && (
                      <p className="font-mono text-xs opacity-80">
                        {modalDebug}
                      </p>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="submit"
                    disabled={
                      isModalPending ||
                      deleteConfirmInput.trim() !== activeModal.room.name.trim()
                    }
                    className="min-h-10 rounded-md bg-error px-4 py-2 text-sm font-semibold text-on-accent transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {isModalPending
                      ? tAdmin('deletingCourse')
                      : tAdmin('deleteCourseConfirmButton')}
                  </button>
                  <button
                    type="button"
                    disabled={isModalPending}
                    onClick={() => setActiveModal(null)}
                    className="min-h-10 rounded-md border border-border bg-bg px-4 py-2 text-sm text-muted hover:text-text"
                  >
                    {tCommon('cancel')}
                  </button>
                </div>
              </form>
            )}

            {/* Leave room confirmation modal */}
            {activeModal.type === 'leave' && (
              <div className="mt-4 space-y-4">
                <p className="text-sm leading-relaxed text-muted">
                  {tRooms('menu.leaveConfirmMessage', {
                    name: activeModal.room.name,
                  })}
                </p>
                {modalError && (
                  <p role="alert" className="text-sm text-error">
                    {modalError}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isModalPending}
                    onClick={handleConfirmLeaveRoom}
                    className="min-h-10 rounded-md border border-error bg-error-soft px-4 py-2 text-sm font-semibold text-error disabled:opacity-60"
                  >
                    {isModalPending
                      ? tRooms('menu.leaving')
                      : tRooms('menu.leaveConfirmButton')}
                  </button>
                  <button
                    type="button"
                    disabled={isModalPending}
                    onClick={() => setActiveModal(null)}
                    className="min-h-10 rounded-md border border-border bg-bg px-4 py-2 text-sm text-muted hover:text-text"
                  >
                    {tCommon('cancel')}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
