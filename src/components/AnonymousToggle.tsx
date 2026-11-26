'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { Info } from 'lucide-react';

export function AnonymousToggle({
  checked,
  disabled,
  onChange,
  label,
  infoMessage,
  infoAriaLabel,
  compact = false,
}: {
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  infoMessage: string;
  infoAriaLabel: string;
  compact?: boolean;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const popoverId = useId();
  const checkboxId = useId();

  useEffect(() => {
    if (!isOpen) return;

    function handlePointerDown(event: PointerEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    }

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  return (
    <div ref={containerRef} className="relative inline-flex max-w-full flex-col">
      <div className="inline-flex items-center gap-1.5">
        <label
          htmlFor={checkboxId}
          className={`inline-flex cursor-pointer items-center gap-2 ${
            compact ? 'text-xs' : 'text-sm'
          }`}
        >
          <input
            id={checkboxId}
            type="checkbox"
            checked={checked}
            disabled={disabled}
            onChange={(e) => onChange(e.target.checked)}
            className={`${
              compact ? 'h-3.5 w-3.5' : 'h-4 w-4'
            } shrink-0 accent-accent`}
          />
          <span className="font-medium text-text">{label}</span>
        </label>

        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          aria-label={infoAriaLabel}
          aria-expanded={isOpen}
          aria-controls={popoverId}
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-soft-accent hover:text-accent focus:outline-none focus:ring-1 focus:ring-accent"
        >
          <Info className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      {isOpen && (
        <div
          id={popoverId}
          role="note"
          className="mt-1.5 w-max max-w-[min(18rem,calc(100vw-4rem))] rounded-md border border-border bg-card px-3 py-2 text-xs leading-relaxed text-muted shadow-xs"
        >
          {infoMessage}
        </div>
      )}
    </div>
  );
}
