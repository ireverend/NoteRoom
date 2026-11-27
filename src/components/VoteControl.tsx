'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { ThumbsDown, ThumbsUp } from 'lucide-react';
import { castVoteAction, type VoteErrorKey } from '@/app/actions/votes';
import type { VoteTargetType, VoteValue } from '@/lib/types';

export function VoteControl({
  courseId,
  targetType,
  targetId,
  initialScore,
  initialUserVote,
  canVote,
  isOwn,
  compact = false,
  onVoteChange,
}: {
  courseId: string;
  targetType: VoteTargetType;
  targetId: string;
  initialScore: number;
  initialUserVote: VoteValue;
  canVote: boolean;
  isOwn: boolean;
  compact?: boolean;
  onVoteChange?: (netScore: number, userVote: VoteValue) => void;
}) {
  const t = useTranslations('votes');

  const [score, setScore] = useState(initialScore);
  const [userVote, setUserVote] = useState<VoteValue>(initialUserVote);
  const [isPending, setIsPending] = useState(false);
  const [errorKey, setErrorKey] = useState<VoteErrorKey | null>(null);

  useEffect(() => {
    setScore(initialScore);
    setUserVote(initialUserVote);
  }, [initialScore, initialUserVote]);

  async function handleVote(direction: -1 | 1) {
    if (!canVote || isPending) return;

    const nextVote: VoteValue = userVote === direction ? 0 : direction;
    const prevScore = score;
    const prevVote = userVote;
    const optimisticScore = prevScore - prevVote + nextVote;

    setErrorKey(null);
    setScore(optimisticScore);
    setUserVote(nextVote);
    onVoteChange?.(optimisticScore, nextVote);
    setIsPending(true);

    const result = await castVoteAction({
      courseId,
      targetType,
      targetId,
      value: nextVote,
    });

    setIsPending(false);

    if (!result.ok) {
      setScore(prevScore);
      setUserVote(prevVote);
      onVoteChange?.(prevScore, prevVote);
      setErrorKey(result.errorKey ?? 'voteFailed');
      return;
    }

    const finalScore = result.netScore ?? optimisticScore;
    const finalVote = result.userVote ?? nextVote;
    setScore(finalScore);
    setUserVote(finalVote);
    onVoteChange?.(finalScore, finalVote);
  }

  const disabledReason = isOwn
    ? t('cannotVoteOwn')
    : !canVote
      ? t('membersOnly')
      : undefined;

  const buttonSize = compact ? 'h-7 w-7' : 'h-8 w-8';
  const iconSize = compact ? 'h-3.5 w-3.5' : 'h-4 w-4';
  const scoreClass =
    score > 0
      ? 'text-accent'
      : score < 0
        ? 'text-error'
        : 'text-muted';

  return (
    <div className="inline-flex flex-wrap items-center gap-2">
      <div
        role="group"
        aria-label={t('groupAria')}
        title={disabledReason}
        className={`inline-flex items-center rounded-md border border-border bg-card ${
          compact ? 'gap-0.5 p-0.5' : 'gap-1 p-0.5'
        }`}
      >
        <button
          type="button"
          onClick={() => void handleVote(1)}
          disabled={!canVote || isPending}
          aria-label={
            userVote === 1 ? t('removeUpvoteAria') : t('upvoteAria')
          }
          aria-pressed={userVote === 1}
          title={disabledReason ?? t('upvoteAria')}
          className={`inline-flex ${buttonSize} items-center justify-center rounded-sm transition-colors ${
            userVote === 1
              ? 'bg-soft-accent text-accent'
              : canVote
                ? 'text-muted hover:bg-bg hover:text-accent'
                : 'cursor-not-allowed text-muted/45'
          } disabled:opacity-70`}
        >
          <ThumbsUp
            className={`${iconSize} ${userVote === 1 ? 'fill-current' : ''}`}
            aria-hidden="true"
          />
        </button>

        <span
          aria-label={t('scoreAria', { score })}
          className={`min-w-6 px-1 text-center font-medium tabular-nums ${
            compact ? 'text-xs' : 'text-xs sm:text-sm'
          } ${scoreClass}`}
        >
          {score}
        </span>

        <button
          type="button"
          onClick={() => void handleVote(-1)}
          disabled={!canVote || isPending}
          aria-label={
            userVote === -1 ? t('removeDownvoteAria') : t('downvoteAria')
          }
          aria-pressed={userVote === -1}
          title={disabledReason ?? t('downvoteAria')}
          className={`inline-flex ${buttonSize} items-center justify-center rounded-sm transition-colors ${
            userVote === -1
              ? 'bg-error-soft text-error'
              : canVote
                ? 'text-muted hover:bg-bg hover:text-error'
                : 'cursor-not-allowed text-muted/45'
          } disabled:opacity-70`}
        >
          <ThumbsDown
            className={`${iconSize} ${userVote === -1 ? 'fill-current' : ''}`}
            aria-hidden="true"
          />
        </button>
      </div>

      {errorKey && (
        <span role="alert" className="text-xs text-error">
          {t(`errors.${errorKey}`)}
        </span>
      )}
    </div>
  );
}
