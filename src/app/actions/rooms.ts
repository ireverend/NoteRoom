'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { isValidUuid, normalizeJoinCode } from '@/lib/validation';

const IS_DEV = process.env.NODE_ENV === 'development';

function formatDbError(error: {
  code?: string;
  message?: string;
}): string | undefined {
  if (!IS_DEV) return undefined;
  return [error.code ? `[${error.code}]` : null, error.message ?? null]
    .filter(Boolean)
    .join(' ');
}

export type JoinCourseStatus =
  | 'joined'
  | 'invalid_code'
  | 'already_joined'
  | 'rate_limited'
  | 'error';

export interface JoinCourseResult {
  status: JoinCourseStatus;
  courseId?: string;
  courseName?: string;
  debugMessage?: string;
}

export async function joinCourseAction(
  rawCode: string
): Promise<JoinCourseResult> {
  if (!isSupabaseConfigured()) {
    return { status: 'error' };
  }

  const normalized = normalizeJoinCode(rawCode);
  if (!normalized) {
    return { status: 'invalid_code' };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { status: 'error' };
  }

  const { data, error } = await supabase.rpc('join_course', {
    code: normalized,
  });

  if (error) {
    console.error('[NoteRoom rooms:joinCourse]', error);
    return { status: 'error', debugMessage: formatDbError(error) };
  }

  const payload = data as {
    status?: string;
    course_id?: string;
    course_name?: string;
  } | null;

  if (payload?.status === 'joined') {
    revalidatePath('/');
    return {
      status: 'joined',
      courseId: payload.course_id,
      courseName: payload.course_name,
    };
  }

  if (payload?.status === 'already_joined') {
    return {
      status: 'already_joined',
      courseId: payload.course_id,
      courseName: payload.course_name,
    };
  }

  if (payload?.status === 'rate_limited') {
    return { status: 'rate_limited' };
  }

  if (payload?.status === 'invalid_code') {
    return { status: 'invalid_code' };
  }

  return { status: 'error' };
}

export async function leaveRoomAction(
  courseId: string
): Promise<{ ok: boolean; debugMessage?: string }> {
  if (!isSupabaseConfigured() || !isValidUuid(courseId)) {
    return { ok: false };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false };
  }

  const { error } = await supabase
    .from('memberships')
    .delete()
    .eq('user_id', user.id)
    .eq('course_id', courseId);

  if (error) {
    console.error('[NoteRoom rooms:leaveRoom]', error);
    return { ok: false, debugMessage: formatDbError(error) };
  }

  revalidatePath('/');
  revalidatePath(`/rooms/${courseId}`);
  redirect('/');
}

export async function leaveRoomFromListAction(
  courseId: string
): Promise<{ ok: boolean; debugMessage?: string }> {
  if (!isSupabaseConfigured() || !isValidUuid(courseId)) {
    return { ok: false };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false };
  }

  const { error } = await supabase
    .from('memberships')
    .delete()
    .eq('user_id', user.id)
    .eq('course_id', courseId);

  if (error) {
    console.error('[NoteRoom rooms:leaveRoomFromList]', error);
    return { ok: false, debugMessage: formatDbError(error) };
  }

  revalidatePath('/');
  revalidatePath('/admin');
  revalidatePath(`/rooms/${courseId}`);
  return { ok: true };
}

export async function reorderMyRoomsAction(
  orderedCourseIds: string[]
): Promise<{ ok: boolean; debugMessage?: string }> {
  if (!isSupabaseConfigured() || !Array.isArray(orderedCourseIds)) {
    return { ok: false };
  }

  const validIds = orderedCourseIds.filter((id) => isValidUuid(id));
  if (validIds.length === 0) {
    return { ok: true };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false };
  }

  const { error } = await supabase.rpc('reorder_my_rooms', {
    ordered_course_ids: validIds,
  });

  if (error) {
    console.error('[NoteRoom rooms:reorder]', error);
    return { ok: false, debugMessage: formatDbError(error) };
  }

  revalidatePath('/');
  return { ok: true };
}
