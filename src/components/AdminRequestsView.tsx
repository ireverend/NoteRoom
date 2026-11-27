'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Check, Copy } from 'lucide-react';
import {
  approveChangeRequestAction,
  rejectChangeRequestAction,
} from '@/app/actions/requests';
import { BackButton } from '@/components/BackButton';
import type { Locale } from '@/i18n/config';
import {
  CHANGE_REQUEST_STATUSES,
  type ChangeRequestItem,
  type ChangeRequestStatus,
} from '@/lib/types';

function formatRequestDate(iso: string, locale: Locale): string {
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

function RequestRow({
  request,
  onNewCode,
}: {
  request: ChangeRequestItem;
  onNewCode: (courseName: string, newCode: string) => void;
}) {
  const tAdmin = useTranslations('admin');
  const tReq = useTranslations('admin.requests');
  const tCommon = useTranslations('common');
  const locale = useLocale() as Locale;
  const router = useRouter();

  const [confirmingApprove, setConfirmingApprove] = useState(false);
  const [confirmNameInput, setConfirmNameInput] = useState('');
  const [busyAction, setBusyAction] = useState<null | 'approve' | 'reject'>(
    null
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [debugMessage, setDebugMessage] = useState<string | null>(null);

  const isBusy = busyAction !== null;
  const isDelete = request.request_type === 'delete_course';

  async function handleApprove() {
    setErrorMessage(null);
    setDebugMessage(null);

    if (isDelete && confirmNameInput.trim() !== request.course_name.trim()) {
      setErrorMessage(tAdmin('errors.confirmMismatch'));
      return;
    }

    setBusyAction('approve');
    const result = await approveChangeRequestAction({
      requestId: request.id,
      courseId: request.course_id,
      requestType: request.request_type,
      confirmName: isDelete ? confirmNameInput.trim() : undefined,
    });
    setBusyAction(null);

    if (!result.ok) {
      setErrorMessage(
        result.errorKey === 'confirmMismatch'
          ? tAdmin('errors.confirmMismatch')
          : result.errorKey === 'storageCleanupFailed'
            ? tAdmin('errors.storageCleanupFailed')
            : tReq('approveFailed')
      );
      setDebugMessage(result.debugMessage ?? null);
      return;
    }

    setConfirmingApprove(false);
    setConfirmNameInput('');
    if (result.newCode) {
      onNewCode(request.course_name, result.newCode);
    }
    router.refresh();
  }

  async function handleReject() {
    setErrorMessage(null);
    setDebugMessage(null);
    setBusyAction('reject');

    const result = await rejectChangeRequestAction(request.id);
    setBusyAction(null);

    if (!result.ok) {
      setErrorMessage(tReq('rejectFailed'));
      setDebugMessage(result.debugMessage ?? null);
      return;
    }

    router.refresh();
  }

  return (
    <article className="py-6 first:pt-2">
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-xs text-muted">
        <span
          className={`rounded-sm px-2 py-0.5 font-semibold ${
            isDelete
              ? 'bg-error-soft text-error'
              : 'bg-soft-accent text-accent'
          }`}
        >
          {tReq(`types.${request.request_type}`)}
        </span>
        <span>
          {tReq('requestedBy', { name: request.requested_by_name })}
        </span>
        <span aria-hidden="true">·</span>
        <time dateTime={request.created_at} suppressHydrationWarning>
          {formatRequestDate(request.created_at, locale)}
        </time>
      </div>

      <div className="mt-2.5">
        <h3 className="text-lg font-semibold text-text">
          {request.course_name}
        </h3>
        {request.professor_name.trim().length > 0 && (
          <p className="mt-0.5 text-sm text-muted">{request.professor_name}</p>
        )}
        {!request.course_exists && (
          <p className="mt-1 text-xs italic text-muted">
            {tReq('courseAlreadyDeleted')}
          </p>
        )}
      </div>

      {request.status !== 'pending' && request.decided_at && (
        <p className="mt-2 text-xs text-muted">
          {tReq('decidedMeta', {
            name: request.decided_by_name,
            date: formatRequestDate(request.decided_at, locale),
          })}
        </p>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="mt-3 space-y-1 border-l-2 border-error bg-error-soft px-3.5 py-2.5 text-xs text-error"
        >
          <p>{errorMessage}</p>
          {debugMessage && (
            <p className="font-mono opacity-80">{debugMessage}</p>
          )}
        </div>
      )}

      {request.status === 'pending' && (
        <div className="mt-4">
          {confirmingApprove ? (
            <div className="space-y-3 rounded-md border border-border bg-card p-4 text-sm">
              <p className="text-text">
                {isDelete
                  ? tAdmin('deleteCourseWarning', {
                      name: request.course_name,
                    })
                  : tAdmin('resetConfirmMessage')}
              </p>

              {isDelete && (
                <div className="space-y-1.5">
                  <label
                    htmlFor={`approve-delete-${request.id}`}
                    className="block text-xs font-medium text-muted"
                  >
                    {tAdmin('deleteConfirmLabel', {
                      name: request.course_name,
                    })}
                  </label>
                  <input
                    id={`approve-delete-${request.id}`}
                    type="text"
                    autoFocus
                    autoComplete="off"
                    value={confirmNameInput}
                    onChange={(e) => {
                      setConfirmNameInput(e.target.value);
                      if (errorMessage) setErrorMessage(null);
                    }}
                    placeholder={request.course_name}
                    className="block min-h-10 w-full rounded-md border border-border bg-bg px-3 py-2 text-sm text-text placeholder:text-muted/70 focus:border-error focus:outline-none sm:max-w-sm"
                  />
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={
                    isBusy ||
                    (isDelete &&
                      confirmNameInput.trim() !== request.course_name.trim())
                  }
                  onClick={() => void handleApprove()}
                  className={`min-h-9 rounded-md px-3.5 py-1.5 text-xs font-semibold text-on-accent transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 ${
                    isDelete ? 'bg-error' : 'bg-accent hover:bg-accent-hover'
                  }`}
                >
                  {busyAction === 'approve'
                    ? tReq('approving')
                    : isDelete
                      ? tAdmin('deleteCourseConfirmButton')
                      : tReq('confirmApproveReset')}
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => {
                    setConfirmingApprove(false);
                    setConfirmNameInput('');
                    setErrorMessage(null);
                  }}
                  className="min-h-9 rounded-md border border-border bg-bg px-3 py-1.5 text-xs text-muted hover:text-text"
                >
                  {tCommon('cancel')}
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              {request.course_exists && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => {
                    setErrorMessage(null);
                    setConfirmNameInput('');
                    setConfirmingApprove(true);
                  }}
                  className={`min-h-9 rounded-md px-4 py-1.5 text-xs font-semibold transition-colors disabled:opacity-60 ${
                    isDelete
                      ? 'border border-error bg-error-soft text-error'
                      : 'bg-accent text-on-accent hover:bg-accent-hover'
                  }`}
                >
                  {tReq('approve')}
                </button>
              )}
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleReject()}
                className="min-h-9 rounded-md border border-border bg-card px-4 py-1.5 text-xs font-medium text-muted transition-colors hover:border-accent hover:text-text disabled:opacity-60"
              >
                {busyAction === 'reject' ? tReq('rejecting') : tReq('reject')}
              </button>
            </div>
          )}
        </div>
      )}
    </article>
  );
}

export function AdminRequestsView({
  activeStatus,
  requests,
  counts,
  openReportCount,
}: {
  activeStatus: ChangeRequestStatus;
  requests: ChangeRequestItem[];
  counts: { pending: number; approved: number; rejected: number };
  openReportCount: number;
}) {
  const tAdmin = useTranslations('admin');
  const tReq = useTranslations('admin.requests');

  const [generatedCodeBanner, setGeneratedCodeBanner] = useState<{
    courseName: string;
    code: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    if (!generatedCodeBanner) return;
    try {
      await navigator.clipboard.writeText(generatedCodeBanner.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  }

  return (
    <section className="mx-auto w-full max-w-3xl">
      <div className="mb-5">
        <BackButton fallbackHref="/admin" />
      </div>

      <div className="mb-6 border-b border-border pb-6">
        <h1 className="text-3xl font-normal tracking-tight text-text sm:text-4xl">
          {tAdmin('ownerTitle')}
        </h1>
        <p className="mt-2 text-sm text-muted">{tReq('subtitle')}</p>
      </div>

      {/* Owner section nav: Courses | Reports | Requests */}
      <nav
        aria-label={tAdmin('navAria')}
        className="mb-6 flex gap-6 overflow-x-auto border-b border-border"
      >
        <Link
          href="/admin"
          className="-mb-px min-h-10 shrink-0 whitespace-nowrap border-b-2 border-transparent pb-2 text-sm text-muted transition-colors hover:text-text"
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
        <Link
          href="/admin/requests"
          aria-current="page"
          className="-mb-px flex min-h-10 shrink-0 items-center gap-2 whitespace-nowrap border-b-2 border-accent pb-2 text-sm font-semibold text-accent"
        >
          <span>{tAdmin('tabs.requests')}</span>
          {counts.pending > 0 && (
            <span className="rounded-sm bg-soft-accent px-1.5 py-0.5 text-xs font-semibold text-accent">
              {counts.pending}
            </span>
          )}
        </Link>
      </nav>

      {generatedCodeBanner && (
        <div
          role="status"
          className="mb-6 flex flex-wrap items-center justify-between gap-3 border-l-2 border-accent bg-soft-accent px-4 py-3 text-sm text-text"
        >
          <span>
            {tReq('resetApprovedBanner', {
              name: generatedCodeBanner.courseName,
              code: generatedCodeBanner.code,
            })}
          </span>
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex min-h-8 items-center gap-1.5 rounded-md border border-border bg-card px-2.5 py-1 text-xs font-semibold text-text transition-colors hover:border-accent hover:text-accent"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
            ) : (
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{copied ? tAdmin('copied') : tAdmin('copyCode')}</span>
          </button>
        </div>
      )}

      {/* Status filter pills */}
      <div
        role="group"
        aria-label={tReq('filterAria')}
        className="mb-6 flex flex-wrap gap-2"
      >
        {CHANGE_REQUEST_STATUSES.map((status) => {
          const active = activeStatus === status;
          const count = counts[status];
          return (
            <Link
              key={status}
              href={`/admin/requests?status=${status}`}
              aria-current={active ? 'page' : undefined}
              className={`inline-flex min-h-9 items-center gap-1.5 rounded-md border px-3.5 py-1.5 text-xs transition-colors sm:text-sm ${
                active
                  ? 'border-accent bg-soft-accent font-semibold text-accent'
                  : 'border-border bg-card text-muted hover:border-accent hover:text-text'
              }`}
            >
              <span>{tReq(`statuses.${status}`)}</span>
              <span className="opacity-75">({count})</span>
            </Link>
          );
        })}
      </div>

      {/* Requests list */}
      {requests.length === 0 ? (
        <div className="rounded-lg border border-border bg-card px-6 py-10">
          <p className="text-sm text-muted">{tReq(`empty.${activeStatus}`)}</p>
        </div>
      ) : (
        <div className="divide-y divide-border">
          {requests.map((req) => (
            <RequestRow
              key={req.id}
              request={req}
              onNewCode={(courseName, code) => {
                setCopied(false);
                setGeneratedCodeBanner({ courseName, code });
              }}
            />
          ))}
        </div>
      )}
    </section>
  );
}
