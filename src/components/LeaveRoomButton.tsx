'use client';

import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { leaveRoomAction } from '@/app/actions/rooms';

export function LeaveRoomButton({
  courseId,
  courseName,
}: {
  courseId: string;
  courseName: string;
}) {
  const tRoom = useTranslations('room');
  const tCommon = useTranslations('common');

  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState(false);
  const [debugMessage, setDebugMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleConfirmLeave() {
    setError(false);
    setDebugMessage(null);

    startTransition(async () => {
      const result = await leaveRoomAction(courseId);
      if (result && !result.ok) {
        setError(true);
        setDebugMessage(result.debugMessage ?? null);
      }
    });
  }

  if (!confirming) {
    return (
      <button
        type="button"
        onClick={() => setConfirming(true)}
        className="min-h-10 rounded-md border border-border bg-card px-4 py-2 text-sm text-muted transition-colors hover:border-error hover:text-error"
      >
        {tRoom('leaveRoom')}
      </button>
    );
  }

  return (
    <div className="space-y-4 rounded-lg border border-border bg-card p-5">
      <p className="text-sm leading-relaxed text-text">
        {tRoom('leaveConfirmMessage', { name: courseName })}
      </p>

      {error && (
        <div
          role="alert"
          className="space-y-1 border-l-2 border-error bg-error-soft px-3.5 py-2.5 text-sm text-error"
        >
          <p>{tRoom('leaveError')}</p>
          {debugMessage && (
            <p className="font-mono text-xs opacity-80">{debugMessage}</p>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={handleConfirmLeave}
          disabled={isPending}
          className="min-h-10 rounded-md border border-error bg-error-soft px-4 py-2 text-sm font-semibold text-error transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isPending ? tRoom('leaving') : tRoom('leaveConfirmButton')}
        </button>
        <button
          type="button"
          onClick={() => {
            setConfirming(false);
            setError(false);
            setDebugMessage(null);
          }}
          disabled={isPending}
          className="min-h-10 rounded-md border border-border bg-bg px-4 py-2 text-sm text-muted transition-colors hover:text-text"
        >
          {tCommon('cancel')}
        </button>
      </div>
    </div>
  );
}
