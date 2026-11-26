'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Star, X } from 'lucide-react';

const MAX_FEEDBACK_LENGTH = 2000;
const STAR_VALUES = [1, 2, 3, 4, 5] as const;

type FeedbackErrorKey =
  | 'ratingRequired'
  | 'messageRequired'
  | 'messageTooLong'
  | 'rateLimited'
  | 'submitFailed';

export function FeedbackModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const t = useTranslations('feedback');
  const tCommon = useTranslations('common');

  const [rating, setRating] = useState<number>(0);
  const [hoverRating, setHoverRating] = useState<number | null>(null);
  const [message, setMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [errorKey, setErrorKey] = useState<FeedbackErrorKey | null>(null);

  useEffect(() => {
    if (!open) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onClose();
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) {
      setRating(0);
      setHoverRating(null);
      setMessage('');
      setSubmitted(false);
      setErrorKey(null);
      setIsSubmitting(false);
    }
  }, [open]);

  if (!open) return null;

  const displayedRating = hoverRating ?? rating;

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorKey(null);

    if (rating < 0.5 || rating > 5) {
      setErrorKey('ratingRequired');
      return;
    }

    const trimmed = message.trim();
    if (!trimmed) {
      setErrorKey('messageRequired');
      return;
    }

    if (trimmed.length > MAX_FEEDBACK_LENGTH) {
      setErrorKey('messageTooLong');
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rating, message }),
      });

      const data = (await response.json().catch(() => null)) as {
        ok?: boolean;
        errorKey?: FeedbackErrorKey;
      } | null;

      if (!response.ok || !data?.ok) {
        setErrorKey(data?.errorKey ?? 'submitFailed');
        setIsSubmitting(false);
        return;
      }

      setSubmitted(true);
      setIsSubmitting(false);
    } catch {
      setErrorKey('submitFailed');
      setIsSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-text/30 p-4 backdrop-blur-[1px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="feedback-modal-title"
        className="w-full max-w-md rounded-lg border border-border bg-bg p-6 shadow-md"
      >
        <div className="flex items-start justify-between gap-4 border-b border-border pb-4">
          <div>
            <h2
              id="feedback-modal-title"
              className="text-xl font-semibold text-text"
            >
              {t('title')}
            </h2>
            <p className="mt-1 text-xs text-muted">{t('subtitle')}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={tCommon('close')}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-card hover:text-text"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {submitted ? (
          <div className="space-y-5 pt-5">
            <p
              role="status"
              className="border-l-2 border-accent bg-soft-accent px-4 py-3 text-sm text-text"
            >
              {t('sentConfirmation')}
            </p>
            <button
              type="button"
              onClick={onClose}
              className="flex min-h-11 w-full items-center justify-center rounded-md bg-accent px-4 py-2.5 text-sm font-semibold text-on-accent transition-colors hover:bg-accent-hover"
            >
              {tCommon('close')}
            </button>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5 pt-5" noValidate>
            {errorKey && (
              <div
                role="alert"
                className="border-l-2 border-error bg-error-soft px-3.5 py-2.5 text-sm text-error"
              >
                {t(`errors.${errorKey}`)}
              </div>
            )}

            {/* Half-star rating selector (0.5 to 5 in 0.5 steps) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium text-text">
                  {t('ratingLabel')}
                </span>
                <span className="text-xs font-medium tabular-nums text-muted">
                  {displayedRating > 0
                    ? t('ratingValue', { value: displayedRating.toFixed(1) })
                    : t('ratingUnselected')}
                </span>
              </div>

              <div
                role="radiogroup"
                aria-label={t('ratingLabel')}
                onMouseLeave={() => setHoverRating(null)}
                className="flex items-center gap-1"
              >
                {STAR_VALUES.map((star) => {
                  const halfVal = star - 0.5;
                  const fullVal = star;
                  const isFull = displayedRating >= fullVal;
                  const isHalf = !isFull && displayedRating >= halfVal;

                  return (
                    <div
                      key={star}
                      className="relative inline-flex h-10 w-10 items-center justify-center"
                    >
                      {/* Background empty star */}
                      <Star
                        className="h-7 w-7 text-border"
                        aria-hidden="true"
                      />

                      {/* Filled star overlay (half or full) */}
                      {(isFull || isHalf) && (
                        <span
                          aria-hidden="true"
                          className={`pointer-events-none absolute inset-0 flex items-center justify-center ${
                            isHalf ? 'overflow-hidden' : ''
                          }`}
                          style={
                            isHalf
                              ? { clipPath: 'inset(0 50% 0 0)' }
                              : undefined
                          }
                        >
                          <Star className="h-7 w-7 fill-accent text-accent" />
                        </span>
                      )}

                      {/* Left half button (star - 0.5) */}
                      <button
                        type="button"
                        role="radio"
                        aria-checked={rating === halfVal}
                        aria-label={t('starAria', { value: halfVal })}
                        onMouseEnter={() => setHoverRating(halfVal)}
                        onClick={() => {
                          setRating(halfVal);
                          if (errorKey === 'ratingRequired') setErrorKey(null);
                        }}
                        className="absolute inset-y-0 left-0 w-1/2 cursor-pointer focus:outline-none"
                      />

                      {/* Right half button (star) */}
                      <button
                        type="button"
                        role="radio"
                        aria-checked={rating === fullVal}
                        aria-label={t('starAria', { value: fullVal })}
                        onMouseEnter={() => setHoverRating(fullVal)}
                        onClick={() => {
                          setRating(fullVal);
                          if (errorKey === 'ratingRequired') setErrorKey(null);
                        }}
                        className="absolute inset-y-0 right-0 w-1/2 cursor-pointer focus:outline-none"
                      />
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Feedback message */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="feedback-message"
                  className="block text-sm font-medium text-text"
                >
                  {t('messageLabel')}
                </label>
                <span
                  className={`text-xs tabular-nums ${
                    message.length > MAX_FEEDBACK_LENGTH
                      ? 'text-error'
                      : 'text-muted'
                  }`}
                >
                  {message.length} / {MAX_FEEDBACK_LENGTH}
                </span>
              </div>
              <textarea
                id="feedback-message"
                rows={4}
                maxLength={MAX_FEEDBACK_LENGTH}
                value={message}
                onChange={(e) => {
                  setMessage(e.target.value);
                  if (errorKey === 'messageRequired' || errorKey === 'messageTooLong') {
                    setErrorKey(null);
                  }
                }}
                placeholder={t('messagePlaceholder')}
                className="block w-full rounded-md border border-border bg-card px-3.5 py-2.5 text-base leading-relaxed text-text placeholder:text-muted/70 focus:border-accent focus:outline-none sm:text-sm"
              />
            </div>

            <p className="text-xs text-muted">{t('displayNameNotice')}</p>

            <div className="flex items-center justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={onClose}
                disabled={isSubmitting}
                className="min-h-10 rounded-md border border-border bg-card px-4 py-2 text-sm text-muted transition-colors hover:text-text disabled:opacity-50"
              >
                {tCommon('cancel')}
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="min-h-10 rounded-md bg-accent px-5 py-2 text-sm font-semibold text-on-accent transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isSubmitting ? t('sending') : t('send')}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
