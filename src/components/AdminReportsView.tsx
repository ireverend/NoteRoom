'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { removeMemberAction } from '@/app/actions/admin';
import {
  adminDeleteReportedContentAction,
  adminUpdateReportStatusAction,
} from '@/app/actions/reports';
import { BackButton } from '@/components/BackButton';
import type { Locale } from '@/i18n/config';
import {
  REPORT_STATUSES,
  type AdminReportItem,
  type ReportStatus,
} from '@/lib/types';

function formatReportDate(iso: string, locale: Locale): string {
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

function truncatePreview(text: string, maxLength = 360): string {
  const trimmed = text.trim();
  if (trimmed.length <= maxLength) return trimmed;
  return `${trimmed.slice(0, maxLength).trimEnd()}…`;
}

function AdminReportRow({
  report,
  isOwner,
}: {
  report: AdminReportItem;
  isOwner: boolean;
}) {
  const tAdmin = useTranslations('admin');
  const tReports = useTranslations('admin.reports');
  const tReport = useTranslations('report');
  const tCommon = useTranslations('common');
  const locale = useLocale() as Locale;
  const router = useRouter();

  const [busyAction, setBusyAction] = useState<
    null | 'delete' | 'resolve' | 'dismiss' | 'removeAuthor'
  >(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [confirmingRemoveAuthor, setConfirmingRemoveAuthor] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [debugMessage, setDebugMessage] = useState<string | null>(null);

  const isBusy = busyAction !== null;

  async function handleStatusChange(nextStatus: ReportStatus) {
    setErrorMessage(null);
    setDebugMessage(null);
    setBusyAction(nextStatus === 'resolved' ? 'resolve' : 'dismiss');

    const result = await adminUpdateReportStatusAction({
      reportId: report.id,
      status: nextStatus,
    });
    setBusyAction(null);

    if (!result.ok) {
      setErrorMessage(tReports('errors.updateFailed'));
      setDebugMessage(result.debugMessage ?? null);
      return;
    }

    router.refresh();
  }

  async function handleConfirmDeleteContent() {
    setErrorMessage(null);
    setDebugMessage(null);
    setBusyAction('delete');

    const result = await adminDeleteReportedContentAction({
      reportId: report.id,
      targetType: report.target_type,
      targetId: report.target_id,
      courseId: report.course_id,
    });
    setBusyAction(null);

    if (!result.ok) {
      setErrorMessage(tReports('errors.deleteFailed'));
      setDebugMessage(result.debugMessage ?? null);
      return;
    }

    setConfirmingDelete(false);
    router.refresh();
  }

  async function handleConfirmRemoveAuthor() {
    if (!report.course_id || !report.author_id) return;
    setErrorMessage(null);
    setDebugMessage(null);
    setBusyAction('removeAuthor');

    const result = await removeMemberAction(report.course_id, report.author_id);
    setBusyAction(null);

    if (!result.ok) {
      setErrorMessage(tAdmin('errors.removeFailed'));
      setDebugMessage(result.debugMessage ?? null);
      return;
    }

    setConfirmingRemoveAuthor(false);
    router.refresh();
  }

  return (
    <article className="py-7 first:pt-2">
      {/* Top metadata */}
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-xs text-muted">
        <span className="rounded-sm bg-soft-accent px-2 py-0.5 font-semibold text-accent">
          {tReports(`targetTypes.${report.target_type}`)}
        </span>
        <span className="rounded-sm border border-border bg-card px-2 py-0.5 font-medium text-text">
          {tReport(`reasons.${report.reason}`)}
        </span>
        {report.course_name && (
          <span className="font-medium text-text">{report.course_name}</span>
        )}
        <span aria-hidden="true">·</span>
        <span>
          {tReports('reporterCount', {
            count: report.distinct_reporter_count,
          })}
        </span>
        <span aria-hidden="true">·</span>
        <time dateTime={report.created_at} suppressHydrationWarning>
          {formatReportDate(report.created_at, locale)}
        </time>
      </div>

      {/* Reported content preview */}
      <div className="mt-4 rounded-md border border-border bg-card p-4">
        {report.target_exists ? (
          <div className="space-y-2">
            {report.target_title && (
              <p className="text-sm font-semibold text-text">
                {report.target_type === 'comment'
                  ? tReports('onPostTitle', { title: report.target_title })
                  : report.target_title}
              </p>
            )}
            {report.target_body && (
              <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-text/90">
                {truncatePreview(report.target_body)}
              </p>
            )}
          </div>
        ) : (
          <p className="text-sm italic text-muted">
            {tReports('contentDeleted')}
          </p>
        )}

        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-border pt-3 text-xs text-muted">
          {(report.author_display_name || report.target_is_anonymous) && (
            <span>
              <strong className="font-medium text-text">
                {tReports('authorLabel')}:
              </strong>{' '}
              {report.author_display_name
                ? report.author_display_name
                : tReports('anonymousAuthorHidden')}
              {isOwner && report.author_email ? ` (${report.author_email})` : ''}
              {report.target_is_anonymous && report.author_display_name && (
                <span className="ml-1.5 rounded-sm bg-soft-accent px-1.5 py-0.5 text-xs font-medium text-accent">
                  {tReports('postedAnonymously')}
                </span>
              )}
            </span>
          )}
          {report.reporter_display_name && (
            <span>
              <strong className="font-medium text-text">
                {tReports('reportedByLabel')}:
              </strong>{' '}
              {report.reporter_display_name}
            </span>
          )}
        </div>
      </div>

      {/* Optional reporter note */}
      {report.note.trim().length > 0 && (
        <div className="mt-3 border-l-2 border-border pl-3.5 text-sm text-text/90">
          <p className="text-xs font-medium text-muted">
            {tReports('noteLabel')}
          </p>
          <p className="mt-0.5 whitespace-pre-wrap break-words">
            {report.note}
          </p>
        </div>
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

      {/* Confirmation banners */}
      {confirmingDelete && (
        <div className="mt-4 space-y-2.5 rounded-md border border-border bg-bg p-3.5 text-xs">
          <p className="text-text">
            {report.target_type === 'post'
              ? tReports('deletePostConfirm')
              : tReports('deleteCommentConfirm')}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleConfirmDeleteContent()}
              disabled={isBusy}
              className="min-h-9 rounded-md border border-error bg-error-soft px-3.5 py-1.5 text-xs font-semibold text-error disabled:opacity-60"
            >
              {busyAction === 'delete'
                ? tReports('deletingContent')
                : tReports('confirmDeleteContent')}
            </button>
            <button
              type="button"
              onClick={() => setConfirmingDelete(false)}
              disabled={isBusy}
              className="min-h-9 rounded-md border border-border bg-card px-3 py-1.5 text-xs text-muted hover:text-text"
            >
              {tCommon('cancel')}
            </button>
          </div>
        </div>
      )}

      {confirmingRemoveAuthor && (
        <div className="mt-4 space-y-2.5 rounded-md border border-border bg-bg p-3.5 text-xs">
          <p className="text-text">
            {tReports('removeAuthorConfirm', {
              name: report.author_display_name,
              course: report.course_name,
            })}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleConfirmRemoveAuthor()}
              disabled={isBusy}
              className="min-h-9 rounded-md border border-error bg-error-soft px-3.5 py-1.5 text-xs font-semibold text-error disabled:opacity-60"
            >
              {busyAction === 'removeAuthor'
                ? tAdmin('removing')
                : tReports('confirmRemoveAuthor')}
            </button>
            <button
              type="button"
              onClick={() => setConfirmingRemoveAuthor(false)}
              disabled={isBusy}
              className="min-h-9 rounded-md border border-border bg-card px-3 py-1.5 text-xs text-muted hover:text-text"
            >
              {tCommon('cancel')}
            </button>
          </div>
        </div>
      )}

      {/* Moderation action buttons */}
      {!confirmingDelete && !confirmingRemoveAuthor && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {report.target_exists && (
            <button
              type="button"
              onClick={() => setConfirmingDelete(true)}
              disabled={isBusy}
              className="min-h-9 rounded-md border border-error bg-error-soft px-3.5 py-1.5 text-xs font-semibold text-error transition-opacity hover:opacity-90 disabled:opacity-60"
            >
              {tReports('deleteContent')}
            </button>
          )}

          {report.status !== 'resolved' && (
            <button
              type="button"
              onClick={() => void handleStatusChange('resolved')}
              disabled={isBusy}
              className="min-h-9 rounded-md bg-accent px-3.5 py-1.5 text-xs font-semibold text-on-accent transition-colors hover:bg-accent-hover disabled:opacity-60"
            >
              {busyAction === 'resolve'
                ? tReports('updating')
                : tReports('markResolved')}
            </button>
          )}

          {report.status !== 'dismissed' && (
            <button
              type="button"
              onClick={() => void handleStatusChange('dismissed')}
              disabled={isBusy}
              className="min-h-9 rounded-md border border-border bg-card px-3.5 py-1.5 text-xs font-medium text-muted transition-colors hover:border-accent hover:text-text disabled:opacity-60"
            >
              {busyAction === 'dismiss'
                ? tReports('updating')
                : tReports('dismiss')}
            </button>
          )}

          {isOwner &&
            report.author_id &&
            report.course_id &&
            report.author_is_member && (
              <button
                type="button"
                onClick={() => setConfirmingRemoveAuthor(true)}
                disabled={isBusy}
                className="min-h-9 rounded-md border border-border bg-card px-3.5 py-1.5 text-xs font-medium text-muted transition-colors hover:border-error hover:text-error disabled:opacity-60"
              >
                {tReports('removeAuthor')}
              </button>
            )}
        </div>
      )}
    </article>
  );
}

export function AdminReportsView({
  isOwner,
  activeStatus,
  reports,
  counts,
  pendingRequestCount,
}: {
  isOwner: boolean;
  activeStatus: ReportStatus;
  reports: AdminReportItem[];
  counts: { open: number; resolved: number; dismissed: number };
  pendingRequestCount: number;
}) {
  const tAdmin = useTranslations('admin');
  const tReports = useTranslations('admin.reports');

  return (
    <section className="mx-auto w-full max-w-3xl">
      <div className="mb-5">
        <BackButton fallbackHref="/admin" />
      </div>

      <div className="mb-6 border-b border-border pb-6">
        <h1 className="text-3xl font-normal tracking-tight text-text sm:text-4xl">
          {isOwner ? tAdmin('ownerTitle') : tAdmin('title')}
        </h1>
        <p className="mt-2 text-sm text-muted">
          {isOwner ? tReports('subtitle') : tReports('adminSubtitle')}
        </p>
      </div>

      {/* Staff section nav: Courses | Reports | Requests (owner only) */}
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
          aria-current="page"
          className="-mb-px flex min-h-10 shrink-0 items-center gap-2 whitespace-nowrap border-b-2 border-accent pb-2 text-sm font-semibold text-accent"
        >
          <span>{tAdmin('tabs.reports')}</span>
          {counts.open > 0 && (
            <span className="rounded-sm bg-soft-accent px-1.5 py-0.5 text-xs font-semibold text-accent">
              {counts.open}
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

      {/* Status filter pills */}
      <div
        role="group"
        aria-label={tReports('filterAria')}
        className="mb-6 flex flex-wrap gap-2"
      >
        {REPORT_STATUSES.map((status) => {
          const active = activeStatus === status;
          const count = counts[status];
          return (
            <Link
              key={status}
              href={`/admin/reports?status=${status}`}
              aria-current={active ? 'page' : undefined}
              className={`inline-flex min-h-9 items-center gap-1.5 rounded-md border px-3.5 py-1.5 text-xs transition-colors sm:text-sm ${
                active
                  ? 'border-accent bg-soft-accent font-semibold text-accent'
                  : 'border-border bg-card text-muted hover:border-accent hover:text-text'
              }`}
            >
              <span>{tReports(`statuses.${status}`)}</span>
              <span className="opacity-75">({count})</span>
            </Link>
          );
        })}
      </div>

      {/* Reports list */}
      {reports.length === 0 ? (
        <div className="rounded-lg border border-border bg-card px-6 py-10">
          <p className="text-sm text-muted">
            {tReports(`empty.${activeStatus}`)}
          </p>
        </div>
      ) : (
        <div className="divide-y divide-border">
          {reports.map((report) => (
            <AdminReportRow
              key={report.id}
              report={report}
              isOwner={isOwner}
            />
          ))}
        </div>
      )}
    </section>
  );
}
