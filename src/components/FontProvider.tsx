'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  useTransition,
} from 'react';
import { setFontAction } from '@/app/actions/preferences';
import { isValidFont, type FontPreference } from '@/lib/types';

const STORAGE_KEY = 'noteroom-font';

interface FontContextValue {
  font: FontPreference;
  setFont: (nextFont: FontPreference) => Promise<{ ok: boolean; debugMessage?: string }>;
  isSaving: boolean;
}

const FontContext = createContext<FontContextValue | undefined>(undefined);

function applyFontToDocument(font: FontPreference) {
  document.documentElement.dataset.font = font;
}

export function FontProvider({
  initialFont,
  syncFromServer = false,
  children,
}: {
  initialFont: FontPreference;
  syncFromServer?: boolean;
  children: React.ReactNode;
}) {
  const [font, setFontState] = useState<FontPreference>(initialFont);
  const [isSaving, startTransition] = useTransition();

  useEffect(() => {
    if (syncFromServer) {
      setFontState(initialFont);
      try {
        window.localStorage.setItem(STORAGE_KEY, initialFont);
      } catch {
        // Ignore storage errors in restricted browsing modes.
      }
      applyFontToDocument(initialFont);
      return;
    }

    try {
      const stored = window.localStorage.getItem(STORAGE_KEY);
      if (isValidFont(stored) && stored !== initialFont) {
        setFontState(stored);
        applyFontToDocument(stored);
        return;
      }
    } catch {
      // Ignore storage errors.
    }

    applyFontToDocument(initialFont);
  }, [initialFont, syncFromServer]);

  const setFont = useCallback(async (nextFont: FontPreference) => {
    setFontState(nextFont);
    applyFontToDocument(nextFont);

    try {
      window.localStorage.setItem(STORAGE_KEY, nextFont);
    } catch {
      // Ignore storage errors.
    }

    return new Promise<{ ok: boolean; debugMessage?: string }>((resolve) => {
      startTransition(async () => {
        const result = await setFontAction(nextFont);
        resolve(result);
      });
    });
  }, []);

  return (
    <FontContext.Provider value={{ font, setFont, isSaving }}>
      {children}
    </FontContext.Provider>
  );
}

export function useFont() {
  const ctx = useContext(FontContext);
  if (!ctx) {
    throw new Error('useFont must be used inside FontProvider.');
  }
  return ctx;
}
