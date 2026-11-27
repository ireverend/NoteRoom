'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { ArrowLeft } from 'lucide-react';
import { hasInAppHistory } from '@/lib/nav-history';

export function BackButton({
  fallbackHref,
  onBack,
  label,
  preferFallback = false,
  className = '',
}: {
  fallbackHref: string;
  onBack?: () => void;
  label?: string;
  preferFallback?: boolean;
  className?: string;
}) {
  const router = useRouter();
  const tCommon = useTranslations('common');

  function handleClick() {
    if (onBack) {
      onBack();
      return;
    }
    if (!preferFallback && hasInAppHistory()) {
      router.back();
      return;
    }
    router.push(fallbackHref);
  }

  const text = label ?? tCommon('back');

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-label={text}
      className={`inline-flex min-h-10 items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-sm font-medium text-muted transition-colors hover:border-accent hover:text-accent ${className}`}
    >
      <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span>{text}</span>
    </button>
  );
}
