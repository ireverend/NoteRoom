'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  useTransition,
} from 'react';
import { setThemeAction } from '@/app/actions/preferences';
import { isValidTheme, type ThemePreference } from '@/lib/types';

const STORAGE_KEY = 'noteroom-theme';

interface ThemeContextValue {
  theme: ThemePreference;
  setTheme: (
    nextTheme: ThemePreference
  ) => Promise<{ ok: boolean; debugMessage?: string }>;
  isSaving: boolean;
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

function applyThemeToDocument(theme: ThemePreference) {
  const root = document.documentElement;
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  const shouldUseDark = theme === 'dark' || (theme === 'system' && prefersDark);

  root.classList.toggle('dark', shouldUseDark);
  root.style.colorScheme = shouldUseDark ? 'dark' : 'light';
}

export function ThemeProvider({
  initialTheme,
  syncFromServer = false,
  children,
}: {
  initialTheme: ThemePreference;
  syncFromServer?: boolean;
  children: React.ReactNode;
}) {
  const [theme, setThemeState] = useState<ThemePreference>(initialTheme);
  const [isSaving, startTransition] = useTransition();

  useEffect(() => {
    if (syncFromServer) {
      setThemeState(initialTheme);
      try {
        window.localStorage.setItem(STORAGE_KEY, initialTheme);
      } catch {
        // Ignore storage errors in restricted browsing modes.
      }
      applyThemeToDocument(initialTheme);
      return;
    }

    try {
      const stored = window.localStorage.getItem(STORAGE_KEY);
      if (isValidTheme(stored) && stored !== initialTheme) {
        setThemeState(stored);
        applyThemeToDocument(stored);
        return;
      }
    } catch {
      // Ignore storage errors.
    }

    applyThemeToDocument(initialTheme);
  }, [initialTheme, syncFromServer]);

  useEffect(() => {
    applyThemeToDocument(theme);

    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const handleMediaChange = () => {
      if (theme === 'system') {
        applyThemeToDocument('system');
      }
    };

    mediaQuery.addEventListener('change', handleMediaChange);
    return () => mediaQuery.removeEventListener('change', handleMediaChange);
  }, [theme]);

  const setTheme = useCallback(async (nextTheme: ThemePreference) => {
    setThemeState(nextTheme);
    applyThemeToDocument(nextTheme);

    try {
      window.localStorage.setItem(STORAGE_KEY, nextTheme);
    } catch {
      // Ignore storage errors.
    }

    return new Promise<{ ok: boolean; debugMessage?: string }>((resolve) => {
      startTransition(async () => {
        const result = await setThemeAction(nextTheme);
        resolve(result);
      });
    });
  }, []);

  return (
    <ThemeContext.Provider value={{ theme, setTheme, isSaving }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used inside ThemeProvider.');
  }
  return ctx;
}
