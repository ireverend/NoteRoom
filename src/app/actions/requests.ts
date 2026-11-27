'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import {
  COURSE_FILES_BUCKET,
  isOwnerRole,
  isStaffRole,
  isValidChangeRequestType,
  isValidUserRole,
  type ChangeRequestType,
} from '@/lib/types';
import { isValidUuid } from '@/lib/validation';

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

export async function submitChangeRequestAction(
  courseId: string,
  requestType: ChangeRequestType
): Promise<{
  ok: boolean;
  errorKey?: 'alreadyPending' | 'notAllowed' | 'submitFailed';
  debugMessage?: string;
}> {
  if (
    !isSupabaseConfigured() ||
    !isValidUuid(courseId) ||
    !isValidChangeRequestType(requestType)
  ) {
    return { ok: false, errorKey: 'submitFailed' };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, errorKey: 'notAllowed' };
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .maybeSingle();

  if (
    !isValidUserRole(profile?.role) ||
    !isStaffRole(profile.role) ||
    isOwnerRole(profile.role)
  ) {
    return { ok: false, errorKey: 'notAllowed' };
  }

  const { error } = await supabase.from('change_requests').insert({
    course_id: courseId,
    request_type: requestType,
    requested_by: user.id,
  });

  if (error) {
    console.error('[NoteRoom requests:submit]', error);
    const lower = (error.message ?? '').toLowerCase();
    if (error.code === '23505' || lower.includes('unique')) {
      return { ok: false, errorKey: 'alreadyPending' };
    }
    if (error.code === '42501' || lower.includes('row-level security')) {
      return {
        ok: false,
        errorKey: 'notAllowed',
        debugMessage: formatDbError(error),
      };
    }
    return {
      ok: false,
      errorKey: 'submitFailed',
      debugMessage: formatDbError(error),
    };
  }

  revalidatePath('/');
  revalidatePath('/admin');
  revalidatePath('/admin/requests');
  revalidatePath('/', 'layout');
  return { ok: true };
}

export async function approveChangeRequestAction(input: {
  requestId: string;
  courseId: string | null;
  requestType: ChangeRequestType;
  confirmName?: string;
}): Promise<{
  ok: boolean;
  newCode?: string;
  errorKey?:
    | 'confirmMismatch'
    | 'storageCleanupFailed'
    | 'notFound'
    | 'approveFailed';
  debugMessage?: string;
}> {
  if (
    !isSupabaseConfigured() ||
    !isValidUuid(input.requestId) ||
    !isValidChangeRequestType(input.requestType)
  ) {
    return { ok: false, errorKey: 'approveFailed' };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, errorKey: 'approveFailed' };
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .maybeSingle();

  if (!isValidUserRole(profile?.role) || !isOwnerRole(profile.role)) {
    return { ok: false, errorKey: 'approveFailed' };
  }

  if (input.requestType === 'delete_course') {
    if (!input.courseId || !isValidUuid(input.courseId)) {
      return { ok: false, errorKey: 'notFound' };
    }

    const { data: courseRow } = await supabase
      .from('courses')
      .select('id, name')
      .eq('id', input.courseId)
      .maybeSingle();

    if (!courseRow) {
      return { ok: false, errorKey: 'notFound' };
    }

    const typed = (input.confirmName ?? '').trim();
    if (typed !== courseRow.name.trim()) {
      return { ok: false, errorKey: 'confirmMismatch' };
    }

    // Delete all storage blobs in this course BEFORE deleting DB rows
    const { data: storagePaths, error: pathsError } = await supabase.rpc(
      'owner_get_course_storage_paths',
      { target_course_id: input.courseId }
    );

    if (pathsError) {
      console.error('[NoteRoom requests:getStoragePaths]', pathsError);
      return {
        ok: false,
        errorKey: 'storageCleanupFailed',
        debugMessage: formatDbError(pathsError),
      };
    }

    const paths = Array.isArray(storagePaths)
      ? storagePaths.filter((p): p is string => typeof p === 'string' && p.length > 0)
      : [];

    const BATCH_SIZE = 100;
    for (let i = 0; i < paths.length; i += BATCH_SIZE) {
      const batch = paths.slice(i, i + BATCH_SIZE);
      const { error: removeError } = await supabase.storage
        .from(COURSE_FILES_BUCKET)
        .remove(batch);

      if (removeError) {
        console.error('[NoteRoom requests:removeStorage]', removeError);
        return {
          ok: false,
          errorKey: 'storageCleanupFailed',
          debugMessage: formatDbError(removeError),
        };
      }
    }
  }

  const { data, error } = await supabase.rpc('owner_approve_change_request', {
    target_request_id: input.requestId,
    confirm_name: input.confirmName?.trim() ?? null,
  });

  if (error) {
    console.error('[NoteRoom requests:approve]', error);
    const lower = (error.message ?? '').toLowerCase();
    if (lower.includes('confirmation')) {
      return { ok: false, errorKey: 'confirmMismatch' };
    }
    if (lower.includes('not found') || lower.includes('no longer exists')) {
      return { ok: false, errorKey: 'notFound' };
    }
    return {
      ok: false,
      errorKey: 'approveFailed',
      debugMessage: formatDbError(error),
    };
  }

  const payload = data as { status?: string; new_code?: string } | null;

  revalidatePath('/');
  revalidatePath('/admin');
  revalidatePath('/admin/reports');
  revalidatePath('/admin/requests');
  revalidatePath('/', 'layout');

  return {
    ok: true,
    newCode: typeof payload?.new_code === 'string' ? payload.new_code : undefined,
  };
}

export async function rejectChangeRequestAction(
  requestId: string
): Promise<{ ok: boolean; debugMessage?: string }> {
  if (!isSupabaseConfigured() || !isValidUuid(requestId)) {
    return { ok: false };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false };
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .maybeSingle();

  if (!isValidUserRole(profile?.role) || !isOwnerRole(profile.role)) {
    return { ok: false };
  }

  const { error } = await supabase.rpc('owner_reject_change_request', {
    target_request_id: requestId,
  });

  if (error) {
    console.error('[NoteRoom requests:reject]', error);
    return { ok: false, debugMessage: formatDbError(error) };
  }

  revalidatePath('/');
  revalidatePath('/admin');
  revalidatePath('/admin/requests');
  revalidatePath('/', 'layout');
  return { ok: true };
}
