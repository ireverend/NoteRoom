'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { isValidUuid, MAX_COURSE_NAME_LENGTH } from '@/lib/validation';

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

async function requireAdminClient() {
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

  if (error || profile?.role !== 'admin') {
    return null;
  }

  return supabase;
}

export async function createCourseAction(nameInput: string): Promise<{
  ok: boolean;
  course?: { id: string; name: string; code: string; created_at: string };
  errorKey?: 'emptyName' | 'nameTooLong' | 'createFailed';
  debugMessage?: string;
}> {
  const name = nameInput.trim();
  if (!name) {
    return { ok: false, errorKey: 'emptyName' };
  }
  if (name.length > MAX_COURSE_NAME_LENGTH) {
    return { ok: false, errorKey: 'nameTooLong' };
  }

  const supabase = await requireAdminClient();
  if (!supabase) {
    return { ok: false, errorKey: 'createFailed' };
  }

  const { data, error } = await supabase
    .from('courses')
    .insert({ name })
    .select('id, name, code, created_at')
    .single();

  if (error || !data) {
    console.error('[NoteRoom admin:createCourse]', error);
    return {
      ok: false,
      errorKey: 'createFailed',
      debugMessage: error ? formatDbError(error) : undefined,
    };
  }

  revalidatePath('/admin');
  return { ok: true, course: data };
}

export async function renameCourseAction(
  courseId: string,
  nameInput: string
): Promise<{
  ok: boolean;
  name?: string;
  errorKey?: 'emptyName' | 'nameTooLong' | 'renameFailed';
  debugMessage?: string;
}> {
  if (!isValidUuid(courseId)) {
    return { ok: false, errorKey: 'renameFailed' };
  }

  const name = nameInput.trim();
  if (!name) {
    return { ok: false, errorKey: 'emptyName' };
  }
  if (name.length > MAX_COURSE_NAME_LENGTH) {
    return { ok: false, errorKey: 'nameTooLong' };
  }

  const supabase = await requireAdminClient();
  if (!supabase) {
    return { ok: false, errorKey: 'renameFailed' };
  }

  // Update ONLY the name column in-place on the exact existing course row (never delete/recreate/upsert).
  const { data: updatedCourse, error } = await supabase
    .from('courses')
    .update({ name })
    .eq('id', courseId)
    .select('id, name')
    .single();

  if (error || !updatedCourse || updatedCourse.id !== courseId) {
    console.error('[NoteRoom admin:renameCourse]', error);
    return {
      ok: false,
      errorKey: 'renameFailed',
      debugMessage: error ? formatDbError(error) : undefined,
    };
  }

  revalidatePath('/admin');
  revalidatePath('/');
  revalidatePath(`/rooms/${courseId}`);
  return { ok: true, name: updatedCourse.name };
}

export async function resetCourseCodeAction(courseId: string): Promise<{
  ok: boolean;
  code?: string;
  debugMessage?: string;
}> {
  if (!isValidUuid(courseId)) {
    return { ok: false };
  }

  const supabase = await requireAdminClient();
  if (!supabase) {
    return { ok: false };
  }

  const { data, error } = await supabase.rpc('admin_reset_course_code', {
    target_course_id: courseId,
  });

  if (error || typeof data !== 'string') {
    console.error('[NoteRoom admin:resetCourseCode]', error);
    return {
      ok: false,
      debugMessage: error ? formatDbError(error) : undefined,
    };
  }

  revalidatePath('/admin');
  return { ok: true, code: data };
}

export async function removeMemberAction(
  courseId: string,
  userId: string
): Promise<{ ok: boolean; debugMessage?: string }> {
  if (!isValidUuid(courseId) || !isValidUuid(userId)) {
    return { ok: false };
  }

  const supabase = await requireAdminClient();
  if (!supabase) {
    return { ok: false };
  }

  const { error } = await supabase
    .from('memberships')
    .delete()
    .eq('course_id', courseId)
    .eq('user_id', userId);

  if (error) {
    console.error('[NoteRoom admin:removeMember]', error);
    return { ok: false, debugMessage: formatDbError(error) };
  }

  revalidatePath('/admin');
  revalidatePath('/');
  revalidatePath(`/rooms/${courseId}`);
  return { ok: true };
}
