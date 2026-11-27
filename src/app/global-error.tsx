'use client';

import { useEffect } from 'react';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('[NoteRoom global error boundary]', error);
  }, [error]);

  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: '100dvh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: '#FAF7F2',
          color: '#1F1D1A',
          fontFamily:
            'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
          padding: '24px',
        }}
      >
        <main style={{ width: '100%', maxWidth: '440px' }}>
          <h1
            style={{
              fontSize: '28px',
              fontWeight: 400,
              margin: '0 0 12px',
              letterSpacing: '-0.02em',
            }}
          >
            Something went wrong
          </h1>
          <p
            style={{
              fontSize: '14px',
              lineHeight: 1.6,
              color: '#6E665C',
              margin: '0 0 24px',
            }}
          >
            NoteRoom ran into an unexpected error. Please try again or return to
            My rooms. / Beklenmeyen bir hata oluştu. Lütfen tekrar deneyin.
          </p>
          <div style={{ display: 'flex', gap: '16px', alignItems: 'center' }}>
            <button
              type="button"
              onClick={() => reset()}
              style={{
                minHeight: '44px',
                padding: '10px 20px',
                borderRadius: '6px',
                border: 'none',
                backgroundColor: '#3D6B59',
                color: '#FAF7F2',
                fontSize: '14px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Try again
            </button>
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a
              href="/"
              style={{
                fontSize: '14px',
                fontWeight: 600,
                color: '#3D6B59',
                textDecoration: 'none',
              }}
            >
              Go to My rooms
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}
