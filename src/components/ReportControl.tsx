'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  submitReportAction,
  type ReportErrorKey,
} from '@/app/actions/reports';
import {
  REPORT_REASONS,
  type ReportReason,
  type ReportTargetType,
} from '@/lib/types';
import { MAX_REPORT_NOTE_LENGTH } from '@/lib/validation';

export function ReportForm({
  courseId,
  targetType,
  targetId,
  onSubmitted,
  onCancel,
}: {
  courseId: string;
  targetType: ReportTargetType;
  targetId: string;
  onSubmitted: () => void;
  onCancel: () => void;
}) {
  const tReport = useTranslations('report');
  const tCommon = useTranslations('common');

  const [reason, setReason] = useState<ReportReason | ''>('');
  const [note, setNote] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorKey, setErrorKey] = useState<ReportErrorKey | null>(null);
  const [debugMessage, setDebugMessage] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorKey(null);
    setDebugMessage(null);

    if (!reason) {
      setErrorKey('reasonRequired');
      return;
    }

    if (note.length > MAX_REPORT_NOTE_LENGTH) {
      setErrorKey('noteTooLong');
      return;
    }

    setIsSubmitting(true);
    const result = await submitReportAction({
      courseId,
      targetType,
      targetId,
      reason,
      note,
    });
    setIsSubmitting(false);

    if (!result.ok) {
      if (result.alreadyReported) {
        onSubmitted();
        return;
      }
      setErrorKey(result.errorKey ?? 'submitFailed');
      setDebugMessage(result.debugMessage ?? null);
      return;
    }

    onSubmitted();
  }

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className="mt-3 space-y-3.5 rounded-md border border-border bg-card p-4 text-sm"
      noValidate
    >
      <div>
        <p className="text-xs font-semibold text-text">
          {tReport('formTitle')}
        </p>
        <p className="mt-0.5 text-xs text-muted">{tReport('formHint')}</p>
      </div>

      <div
        role="group"
        aria-label={tReport('reasonLabel')}
        className="flex flex-wrap gap-1.5"
      >
        {REPORT_REASONS.map((option) => {
          const active = reason === option;
          return (
            <button
              key={option}
              type="button"
              disabled={isSubmitting}
              onClick={() => {
                setReason(option);
                if (errorKey === 'reasonRequired') setErrorKey(null);
              }}
              aria-pressed={active}
              className={`min-h-8 rounded-md border px-2.5 py-1 text-xs transition-colors ${
                active
                  ? 'border-accent bg-soft-accent font-semibold text-accent'
                  : 'border-border bg-bg text-muted hover:border-accent hover:text-text'
              }`}
            >
              {tReport(`reasons.${option}`)}
            </button>
          );
        })}
      </div>

      <div className="space-y-1">
        <label
          htmlFor={`report-note-${targetType}-${targetId}`}
          className="block text-xs font-medium text-text"
        >
          {tReport('noteLabel')}
        </label>
        <textarea
          id={`report-note-${targetType}-${targetId}`}
          rows={2}
          value={note}
          onChange={(e) => {
            setNote(e.target.value);
            if (errorKey === 'noteTooLong') setErrorKey(null);
          }}
          placeholder={tReport('notePlaceholder')}
          className="block w-full rounded-md border border-border bg-bg px-3 py-2 text-base leading-relaxed text-text placeholder:text-muted/70 focus:border-accent focus:outline-none sm:text-xs"
        />
        {note.length >= 400 && (
          <p
            className={`text-right text-xs ${
              note.length > MAX_REPORT_NOTE_LENGTH ? 'text-error' : 'text-muted'
            }`}
          >
            {note.length} / {MAX_REPORT_NOTE_LENGTH}
          </p>
        )}
      </div>

      {errorKey && (
        <div
          role="alert"
          className="space-y-1 border-l-2 border-error bg-error-soft px-3 py-2 text-xs text-error"
        >
          <p>{tReport(`errors.${errorKey}`)}</p>
          {debugMessage && (
            <p className="font-mono opacity-80">{debugMessage}</p>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="submit"
          disabled={isSubmitting}
          className="min-h-9 rounded-md bg-accent px-3.5 py-1.5 text-xs font-semibold text-on-accent transition-colors hover:bg-accent-hover disabled:opacity-60"
        >
          {isSubmitting ? tReport('submitting') : tReport('submit')}
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={isSubmitting}
          className="min-h-9 rounded-md border border-border bg-bg px-3 py-1.5 text-xs text-muted hover:text-text"
        >
          {tCommon('cancel')}
        </button>
      </div>
    </form>
  );
}
