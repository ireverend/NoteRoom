'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { ArrowRight } from 'lucide-react';
import { joinCourseAction } from '@/app/actions/rooms';
import type { JoinedRoom } from '@/lib/types';

export function MyRoomsView({ rooms }: { rooms: JoinedRoom[] }) {
  const tRooms = useTranslations('rooms');
  const tCommon = useTranslations('common');
  const router = useRouter();

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [code, setCode] = useState('');
  const [errorKey, setErrorKey] = useState<
    'invalidCode' | 'alreadyJoined' | 'rateLimited' | 'generic' | null
  >(null);
  const [debugMessage, setDebugMessage] = useState<string | null>(null);
  const [joinedCourseName, setJoinedCourseName] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleOpenForm() {
    setIsFormOpen(true);
    setErrorKey(null);
    setDebugMessage(null);
    setJoinedCourseName(null);
  }

  function handleCloseForm() {
    setIsFormOpen(false);
    setCode('');
    setErrorKey(null);
    setDebugMessage(null);
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorKey(null);
    setDebugMessage(null);
    setJoinedCourseName(null);

    if (!code.trim()) {
      setErrorKey('invalidCode');
      return;
    }

    startTransition(async () => {
      const result = await joinCourseAction(code);

      if (result.status === 'joined') {
        setCode('');
        setIsFormOpen(false);
        setJoinedCourseName(result.courseName ?? null);
        router.refresh();
        return;
      }

      if (result.status === 'invalid_code') {
        setErrorKey('invalidCode');
        return;
      }

      if (result.status === 'already_joined') {
        setErrorKey('alreadyJoined');
        return;
      }

      if (result.status === 'rate_limited') {
        setErrorKey('rateLimited');
        return;
      }

      setErrorKey('generic');
      setDebugMessage(result.debugMessage ?? null);
    });
  }

  const joinForm = isFormOpen ? (
    <form
      onSubmit={handleSubmit}
      className="mt-6 rounded-lg border border-border bg-card p-5"
      noValidate
    >
      <label
        htmlFor="join-course-code"
        className="block text-sm font-medium text-text"
      >
        {tRooms('joinFormLabel')}
      </label>

      <div className="mt-2.5 flex flex-col gap-2.5 sm:flex-row">
        <input
          id="join-course-code"
          name="code"
          type="text"
          autoFocus
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          maxLength={12}
          value={code}
          onChange={(e) => {
            setCode(e.target.value.toUpperCase());
            if (errorKey) setErrorKey(null);
          }}
          placeholder={tRooms('joinCodePlaceholder')}
          className="block min-h-11 w-full rounded-md border border-border bg-bg px-3.5 py-2 font-mono text-base tracking-[0.2em] text-text placeholder:font-sans placeholder:tracking-normal placeholder:text-muted/70 focus:border-accent focus:outline-none sm:max-w-xs sm:text-sm"
        />

        <div className="flex items-center gap-2">
          <button
            type="submit"
            disabled={isPending}
            className="min-h-11 rounded-md bg-accent px-5 py-2 text-sm font-semibold text-on-accent transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isPending ? tRooms('joining') : tRooms('joinSubmit')}
          </button>
          <button
            type="button"
            onClick={handleCloseForm}
            disabled={isPending}
            className="min-h-11 rounded-md border border-border bg-card px-4 py-2 text-sm text-muted transition-colors hover:text-text"
          >
            {tCommon('cancel')}
          </button>
        </div>
      </div>

      {errorKey && (
        <div
          role="alert"
          className="mt-4 space-y-1 border-l-2 border-error bg-error-soft px-3.5 py-2.5 text-sm text-error"
        >
          <p>{tRooms(`errors.${errorKey}`)}</p>
          {debugMessage && (
            <p className="font-mono text-xs opacity-80">{debugMessage}</p>
          )}
        </div>
      )}
    </form>
  ) : null;

  return (
    <section className="mx-auto w-full max-w-2xl">
      <div className="flex flex-col gap-4 border-b border-border pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-normal tracking-tight text-text sm:text-4xl">
            {tRooms('title')}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-muted sm:text-base">
            {tRooms('subtitle')}
          </p>
        </div>

        {!isFormOpen && (
          <button
            type="button"
            onClick={handleOpenForm}
            className="min-h-11 w-fit shrink-0 rounded-md bg-accent px-4 py-2 text-sm font-semibold text-on-accent transition-colors hover:bg-accent-hover"
          >
            {tRooms('joinWithCode')}
          </button>
        )}
      </div>

      {joinedCourseName && (
        <div
          role="status"
          className="mt-6 border-l-2 border-accent bg-soft-accent px-4 py-3 text-sm text-text"
        >
          {tRooms('joinedSuccess', { name: joinedCourseName })}
        </div>
      )}

      {joinForm}

      {rooms.length === 0 ? (
        <div className="mt-10 rounded-lg border border-border bg-card px-6 py-10 sm:px-10 sm:py-12">
          <h2 className="text-lg font-semibold text-text">
            {tRooms('emptyTitle')}
          </h2>
          <p className="mt-2 max-w-md text-sm leading-relaxed text-muted">
            {tRooms('emptyDescription')}
          </p>

          {!isFormOpen && (
            <div className="mt-6">
              <button
                type="button"
                onClick={handleOpenForm}
                className="min-h-11 rounded-md border border-border bg-soft-accent px-5 py-2.5 text-sm font-semibold text-accent transition-colors hover:border-accent"
              >
                {tRooms('joinWithCode')}
              </button>
            </div>
          )}
        </div>
      ) : (
        <ul className="mt-6 divide-y divide-border border-b border-border">
          {rooms.map((room) => (
            <li key={room.id}>
              <Link
                href={`/rooms/${room.id}`}
                aria-label={`${room.name} — ${tRooms('openRoom')}`}
                className="group flex min-h-16 items-center justify-between gap-4 py-4 transition-colors hover:text-accent"
              >
                <span className="min-w-0 truncate text-lg text-text transition-colors group-hover:text-accent">
                  {room.name}
                </span>
                <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-medium text-muted transition-colors group-hover:text-accent">
                  <span className="hidden sm:inline">{tRooms('openRoom')}</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
