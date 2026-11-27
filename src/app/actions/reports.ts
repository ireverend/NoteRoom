'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import {
  COURSE_FILES_BUCKET,
  isStaffRole,
  isValidReportReason,
  isValidReportStatus,
  isValidReportTargetType,
  isValidUserRole,
  type ReportReason,
  type ReportStatus,
  type ReportTargetType,
} from '@/lib/types';
import { isValidUuid, MAX_REPORT_NOTE_LENGTH } from '@/lib/validation';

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

export type ReportErrorKey =
  | 'reasonRequired'
  | 'noteTooLong'
  | 'alreadyReported'
  | 'rateLimited'
  | 'notAllowed'
  | 'submitFailed';

export async function submitReportAction(input: {
  courseId: string;
  targetType: ReportTargetType;
  targetId: string;
  reason: string;
  note: string;
}): Promise<{
  ok: boolean;
  alreadyReported?: boolean;
  errorKey?: ReportErrorKey;
  debugMessage?: string;
}> {
  if (
    !isSupabaseConfigured() ||
    !isValidUuid(input.courseId) ||
    !isValidUuid(input.targetId) ||
    !isValidReportTargetType(input.targetType)
  ) {
    return { ok: false, errorKey: 'submitFailed' };
  }

  if (!isValidReportReason(input.reason)) {
    return { ok: false, errorKey: 'reasonRequired' };
  }

  const trimmedNote = input.note.trim();
  if (
    input.note.length > MAX_REPORT_NOTE_LENGTH ||
    trimmedNote.length > MAX_REPORT_NOTE_LENGTH
  ) {
    return { ok: false, errorKey: 'noteTooLong' };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, errorKey: 'submitFailed' };
  }

  const { error } = await supabase.from('reports').insert({
    reporter_id: user.id,
    target_type: input.targetType,
    target_id: input.targetId,
    reason: input.reason as ReportReason,
    note: trimmedNote,
  });

  if (error) {
    console.error('[NoteRoom reports:submit]', error);
    const lower = error.message.toLowerCase();

    if (error.code === '23505' || lower.includes('unique')) {
      return {
        ok: false,
        alreadyReported: true,
        errorKey: 'alreadyReported',
      };
    }

    if (lower.includes('rate limit')) {
      return {
        ok: false,
        errorKey: 'rateLimited',
        debugMessage: formatDbError(error),
      };
    }

    if (
      error.code === '42501' ||
      lower.includes('cannot report') ||
      lower.includes('row-level security')
    ) {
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

  revalidatePath(`/rooms/${input.courseId}`);
  revalidatePath('/admin/reports');
  revalidatePath('/', 'layout');
  return { ok: true };
}

async function requireStaffClient() {
  if (!isSupabaseConfigured()) {
    return null;
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return null;
  }

  const { data: profile, error } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .maybeSingle();

  if (error || !isValidUserRole(profile?.role) || !isStaffRole(profile.role)) {
    return null;
  }

  return supabase;
}

export async function adminUpdateReportStatusAction(input: {
  reportId: string;
  status: ReportStatus;
}): Promise<{ ok: boolean; debugMessage?: string }> {
  if (!isValidUuid(input.reportId) || !isValidReportStatus(input.status)) {
    return { ok: false };
  }

  const supabase = await requireStaffClient();
  if (!supabase) {
    return { ok: false };
  }

  const { error } = await supabase
    .from('reports')
    .update({ status: input.status })
    .eq('id', input.reportId);

  if (error) {
    console.error('[NoteRoom admin:updateReportStatus]', error);
    return { ok: false, debugMessage: formatDbError(error) };
  }

  revalidatePath('/admin/reports');
  revalidatePath('/', 'layout');
  return { ok: true };
}

export async function adminDeleteReportedContentAction(input: {
  reportId: string;
  targetType: ReportTargetType;
  targetId: string;
  courseId: string | null;
}): Promise<{ ok: boolean; debugMessage?: string }> {
  if (
    !isValidUuid(input.reportId) ||
    !isValidUuid(input.targetId) ||
    !isValidReportTargetType(input.targetType)
  ) {
    return { ok: false };
  }

  const supabase = await requireStaffClient();
  if (!supabase) {
    return { ok: false };
  }

  if (input.targetType === 'post') {
    // Collect attached storage files before deleting the post (cascade deletes post_files & comments)
    const { data: attachedFiles } = await supabase
      .from('post_files')
      .select('storage_path')
      .eq('post_id', input.targetId);

    const storagePaths = (attachedFiles ?? []).map((f) => f.storage_path);

    const { error: deletePostError } = await supabase
      .from('posts')
      .delete()
      .eq('id', input.targetId);

    if (deletePostError) {
      console.error('[NoteRoom admin:deleteReportedPost]', deletePostError);
      return { ok: false, debugMessage: formatDbError(deletePostError) };
    }

    if (storagePaths.length > 0) {
      const { error: storageError } = await supabase.storage
        .from(COURSE_FILES_BUCKET)
        .remove(storagePaths);

      if (storageError) {
        console.error(
          '[NoteRoom admin:deleteReportedPostStorage]',
          storageError
        );
      }
    }
  } else {
    const { error: deleteCommentError } = await supabase
      .from('comments')
      .delete()
      .eq('id', input.targetId);

    if (deleteCommentError) {
      console.error(
        '[NoteRoom admin:deleteReportedComment]',
        deleteCommentError
      );
      return { ok: false, debugMessage: formatDbError(deleteCommentError) };
    }
  }

  // Mark all open reports for this deleted item as resolved
  const { error: resolveError } = await supabase
    .from('reports')
    .update({ status: 'resolved' })
    .eq('target_type', input.targetType)
    .eq('target_id', input.targetId)
    .eq('status', 'open');

  if (resolveError) {
    console.error('[NoteRoom admin:resolveReportsAfterDelete]', resolveError);
  }

  if (input.courseId && isValidUuid(input.courseId)) {
    revalidatePath(`/rooms/${input.courseId}`);
  }
  revalidatePath('/admin/reports');
  revalidatePath('/', 'layout');
  return { ok: true };
}
