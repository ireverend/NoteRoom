'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import {
  ChevronLeft,
  ChevronRight,
  DoorOpen,
  EyeOff,
  FileText,
  Flag,
  KeyRound,
  MessageSquare,
  PlusSquare,
  Settings,
  ShieldCheck,
} from 'lucide-react';
import { completeWalkthroughAction } from '@/app/actions/preferences';
import { BackButton } from '@/components/BackButton';

type WalkthroughStepKey =
  | 'joinRoom'
  | 'postNotes'
  | 'comments'
  | 'anonymous'
  | 'reporting'
  | 'settings'
  | 'createCourse'
  | 'shareCode'
  | 'ownerApproval';

const MEMBER_STEPS: {
  key: WalkthroughStepKey;
  Icon: typeof DoorOpen;
}[] = [
  { key: 'joinRoom', Icon: DoorOpen },
  { key: 'postNotes', Icon: FileText },
  { key: 'comments', Icon: MessageSquare },
  { key: 'anonymous', Icon: EyeOff },
  { key: 'reporting', Icon: Flag },
  { key: 'settings', Icon: Settings },
];

const STAFF_EXTRA_STEPS: {
  key: WalkthroughStepKey;
  Icon: typeof DoorOpen;
}[] = [
  { key: 'createCourse', Icon: PlusSquare },
  { key: 'shareCode', Icon: KeyRound },
  { key: 'ownerApproval', Icon: ShieldCheck },
];

export function HowToUseView({
  isStaff,
  isFirstTime,
}: {
  isStaff: boolean;
  isFirstTime: boolean;
}) {
  const t = useTranslations('howToUse');
  const router = useRouter();

  const steps = isStaff
    ? [...MEMBER_STEPS, ...STAFF_EXTRA_STEPS]
    : MEMBER_STEPS;

  const [currentIndex, setCurrentIndex] = useState(0);
  const [isCompleting, startCompleteTransition] = useTransition();
  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);

  const isFirst = currentIndex === 0;
  const isLast = currentIndex === steps.length - 1;
  const currentStep = steps[currentIndex];
  const CurrentIcon = currentStep.Icon;

  function goPrev() {
    setCurrentIndex((prev) => Math.max(0, prev - 1));
  }

  function goNext() {
    setCurrentIndex((prev) => Math.min(steps.length - 1, prev + 1));
  }

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'ArrowRight') {
        setCurrentIndex((prev) => Math.min(steps.length - 1, prev + 1));
      } else if (event.key === 'ArrowLeft') {
        setCurrentIndex((prev) => Math.max(0, prev - 1));
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [steps.length]);

  function handleFinishOrSkip() {
    if (!isFirstTime) {
      router.push('/');
      return;
    }

    startCompleteTransition(async () => {
      await completeWalkthroughAction();
      router.push('/');
      router.refresh();
    });
  }

  function handleTouchStart(event: React.TouchEvent<HTMLDivElement>) {
    const touch = event.touches[0];
    if (!touch) return;
    touchStartX.current = touch.clientX;
    touchStartY.current = touch.clientY;
  }

  function handleTouchEnd(event: React.TouchEvent<HTMLDivElement>) {
    if (touchStartX.current === null || touchStartY.current === null) return;
    const touch = event.changedTouches[0];
    if (!touch) return;

    const dx = touch.clientX - touchStartX.current;
    const dy = touch.clientY - touchStartY.current;
    touchStartX.current = null;
    touchStartY.current = null;

    if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy)) return;
    if (dx < 0) {
      goNext();
    } else {
      goPrev();
    }
  }

  const isStaffStep =
    currentStep.key === 'createCourse' ||
    currentStep.key === 'shareCode' ||
    currentStep.key === 'ownerApproval';

  return (
    <section className="mx-auto my-auto w-full max-w-xl py-2">
      <div className="mb-5 flex items-center justify-between gap-3">
        {!isFirstTime ? <BackButton fallbackHref="/" /> : <span />}

        <button
          type="button"
          onClick={handleFinishOrSkip}
          disabled={isCompleting}
          className="min-h-10 rounded-md px-3 py-1.5 text-sm font-medium text-muted transition-colors hover:text-accent disabled:opacity-50"
        >
          {isFirstTime ? t('skip') : t('done')}
        </button>
      </div>

      <div className="mb-6 border-b border-border pb-5">
        <h1 className="text-3xl font-normal tracking-tight text-text">
          {t('title')}
        </h1>
        <p className="mt-1.5 text-sm leading-relaxed text-muted">
          {t('subtitle')}
        </p>
      </div>

      {/* Swipeable card */}
      <div
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className="rounded-lg border border-border bg-card p-6 sm:p-8"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="inline-flex h-11 w-11 items-center justify-center rounded-md bg-soft-accent text-accent">
            <CurrentIcon className="h-5 w-5" aria-hidden="true" />
          </div>

          <div className="flex items-center gap-2">
            {isStaffStep && (
              <span className="rounded-sm bg-soft-accent px-2 py-0.5 text-xs font-semibold text-accent">
                {t('staffBadge')}
              </span>
            )}
            <span className="text-xs font-medium tabular-nums text-muted">
              {t('stepCounter', {
                current: currentIndex + 1,
                total: steps.length,
              })}
            </span>
          </div>
        </div>

        <div className="mt-6 min-h-32 space-y-2.5">
          <h2 className="text-xl font-semibold leading-snug text-text">
            {t(`steps.${currentStep.key}.title`)}
          </h2>
          <p className="text-sm leading-relaxed text-muted sm:text-base">
            {t(`steps.${currentStep.key}.body`)}
          </p>
        </div>

        {/* Step dots */}
        <div
          role="tablist"
          aria-label={t('stepsNavAria')}
          className="mt-6 flex items-center justify-center gap-2"
        >
          {steps.map((step, index) => {
            const active = index === currentIndex;
            return (
              <button
                key={step.key}
                type="button"
                role="tab"
                aria-selected={active}
                aria-label={t('goToStepAria', { step: index + 1 })}
                onClick={() => setCurrentIndex(index)}
                className={`h-2.5 rounded-full transition-all ${
                  active
                    ? 'w-7 bg-accent'
                    : 'w-2.5 bg-border hover:bg-muted/60'
                }`}
              />
            );
          })}
        </div>

        {/* Navigation buttons */}
        <div className="mt-6 flex items-center justify-between gap-3 border-t border-border pt-5">
          <button
            type="button"
            onClick={goPrev}
            disabled={isFirst || isCompleting}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-border bg-bg px-4 py-2 text-sm font-medium text-text transition-colors hover:border-accent hover:text-accent disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            <span>{t('previous')}</span>
          </button>

          {isLast ? (
            <button
              type="button"
              onClick={handleFinishOrSkip}
              disabled={isCompleting}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-md bg-accent px-5 py-2 text-sm font-semibold text-on-accent transition-colors hover:bg-accent-hover disabled:opacity-60"
            >
              <span>
                {isCompleting
                  ? t('finishing')
                  : isFirstTime
                    ? t('startUsing')
                    : t('done')}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={goNext}
              disabled={isCompleting}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-md bg-accent px-5 py-2 text-sm font-semibold text-on-accent transition-colors hover:bg-accent-hover disabled:opacity-60"
            >
              <span>{t('next')}</span>
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      <p className="mt-4 text-center text-xs text-muted">{t('swipeHint')}</p>
    </section>
  );
}
