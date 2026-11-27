'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import {
  COURSE_FILES_BUCKET,
  isOwnerRole,
  isStaffRole,
  isValidUserRole,
  type UserRole,
} from '@/lib/types';
import {
  isValidEmailFormat,
  isValidUuid,
  MAX_COURSE_NAME_LENGTH,
  MAX_PROFESSOR_NAME_LENGTH,
  normalizeEmail,
} from '@/lib/validation';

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

async function requireStaffClient(): Promise<{
  supabase: Awaited<ReturnType<typeof createClient>>;
  userId: string;
  role: UserRole;
  isOwner: boolean;
} | null> {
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

  return {
    supabase,
    userId: user.id,
    role: profile.role,
    isOwner: isOwnerRole(profile.role),
  };
}

async function requireOwnerClient() {
  const ctx = await requireStaffClient();
  if (!ctx || !ctx.isOwner) {
    return null;
  }
  return ctx;
}

export async function createCourseAction(
  nameInput: string,
  professorNameInput: string
): Promise<{
  ok: boolean;
  course?: {
    id: string;
    name: string;
    professor_name: string;
    code: string;
    created_at: string;
  };
  errorKey?:
    | 'emptyName'
    | 'nameTooLong'
    | 'emptyProfessor'
    | 'professorTooLong'
    | 'createFailed';
  debugMessage?: string;
}> {
  const name = nameInput.trim();
  const professorName = professorNameInput.trim();

  if (!name) {
    return { ok: false, errorKey: 'emptyName' };
  }
  if (name.length > MAX_COURSE_NAME_LENGTH) {
    return { ok: false, errorKey: 'nameTooLong' };
  }
  if (!professorName) {
    return { ok: false, errorKey: 'emptyProfessor' };
  }
  if (professorName.length > MAX_PROFESSOR_NAME_LENGTH) {
    return { ok: false, errorKey: 'professorTooLong' };
  }

  const ctx = await requireStaffClient();
  if (!ctx) {
    return { ok: false, errorKey: 'createFailed' };
  }

  const { data, error } = await ctx.supabase.rpc('staff_create_course', {
    course_name: name,
    course_professor_name: professorName,
  });

  const row = Array.isArray(data) ? data[0] : data;

  if (error || !row) {
    console.error('[NoteRoom admin:createCourse]', error);
    return {
      ok: false,
      errorKey: 'createFailed',
      debugMessage: error ? formatDbError(error) : undefined,
    };
  }

  revalidatePath('/admin');
  revalidatePath('/');
  return {
    ok: true,
    course: {
      id: String(row.id),
      name: String(row.name),
      professor_name: String(row.professor_name ?? ''),
      code: String(row.code),
      created_at: String(row.created_at),
    },
  };
}

export async function renameCourseAction(
  courseId: string,
  nameInput: string,
  professorNameInput: string
): Promise<{
  ok: boolean;
  name?: string;
  professor_name?: string;
  errorKey?: 'emptyName' | 'nameTooLong' | 'professorTooLong' | 'renameFailed';
  debugMessage?: string;
}> {
  if (!isValidUuid(courseId)) {
    return { ok: false, errorKey: 'renameFailed' };
  }

  const name = nameInput.trim();
  const professorName = professorNameInput.trim();

  if (!name) {
    return { ok: false, errorKey: 'emptyName' };
  }
  if (name.length > MAX_COURSE_NAME_LENGTH) {
    return { ok: false, errorKey: 'nameTooLong' };
  }
  if (professorName.length > MAX_PROFESSOR_NAME_LENGTH) {
    return { ok: false, errorKey: 'professorTooLong' };
  }

  const ctx = await requireStaffClient();
  if (!ctx) {
    return { ok: false, errorKey: 'renameFailed' };
  }

  // Update ONLY name and professor_name in-place on the exact existing course row
  // (never delete/recreate/upsert). RLS restricts admins to courses they created.
  const { data: updatedCourse, error } = await ctx.supabase
    .from('courses')
    .update({ name, professor_name: professorName })
    .eq('id', courseId)
    .select('id, name, professor_name')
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
  return {
    ok: true,
    name: updatedCourse.name,
    professor_name: updatedCourse.professor_name ?? '',
  };
}

export async function resetCourseCodeAction(courseId: string): Promise<{
  ok: boolean;
  code?: string;
  debugMessage?: string;
}> {
  if (!isValidUuid(courseId)) {
    return { ok: false };
  }

  const ctx = await requireOwnerClient();
  if (!ctx) {
    return { ok: false };
  }

  const { data, error } = await ctx.supabase.rpc('admin_reset_course_code', {
    target_course_id: courseId,
  });

  if (error || typeof data !== 'string') {
    console.error('[NoteRoom owner:resetCourseCode]', error);
    return {
      ok: false,
      debugMessage: error ? formatDbError(error) : undefined,
    };
  }

  revalidatePath('/admin');
  revalidatePath('/');
  return { ok: true, code: data };
}

export async function deleteCourseAction(
  courseId: string,
  confirmName: string
): Promise<{
  ok: boolean;
  errorKey?: 'confirmMismatch' | 'storageCleanupFailed' | 'deleteFailed';
  debugMessage?: string;
}> {
  if (!isValidUuid(courseId)) {
    return { ok: false, errorKey: 'deleteFailed' };
  }

  const ctx = await requireOwnerClient();
  if (!ctx) {
    return { ok: false, errorKey: 'deleteFailed' };
  }

  // Verify course exists and typed confirmation matches BEFORE deleting storage files
  const { data: courseRow, error: courseError } = await ctx.supabase
    .from('courses')
    .select('id, name')
    .eq('id', courseId)
    .maybeSingle();

  if (courseError || !courseRow) {
    return {
      ok: false,
      errorKey: 'deleteFailed',
      debugMessage: courseError ? formatDbError(courseError) : undefined,
    };
  }

  if (confirmName.trim() !== courseRow.name.trim()) {
    return { ok: false, errorKey: 'confirmMismatch' };
  }

  // Collect and delete all storage files inside this course in batches of 100
  const { data: storagePaths, error: pathsError } = await ctx.supabase.rpc(
    'owner_get_course_storage_paths',
    { target_course_id: courseId }
  );

  if (pathsError) {
    console.error('[NoteRoom owner:getCourseStoragePaths]', pathsError);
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
    const { error: removeError } = await ctx.supabase.storage
      .from(COURSE_FILES_BUCKET)
      .remove(batch);

    if (removeError) {
      console.error('[NoteRoom owner:removeCourseStorage]', removeError);
      return {
        ok: false,
        errorKey: 'storageCleanupFailed',
        debugMessage: formatDbError(removeError),
      };
    }
  }

  // Delete course row + reports + cascading posts/comments/memberships
  const { error: deleteError } = await ctx.supabase.rpc('owner_delete_course', {
    target_course_id: courseId,
    confirm_name: confirmName.trim(),
  });

  if (deleteError) {
    console.error('[NoteRoom owner:deleteCourse]', deleteError);
    return {
      ok: false,
      errorKey: 'deleteFailed',
      debugMessage: formatDbError(deleteError),
    };
  }

  revalidatePath('/');
  revalidatePath('/admin');
  revalidatePath('/admin/reports');
  revalidatePath('/admin/requests');
  revalidatePath('/', 'layout');
  return { ok: true };
}

export async function removeMemberAction(
  courseId: string,
  userId: string
): Promise<{ ok: boolean; debugMessage?: string }> {
  if (!isValidUuid(courseId) || !isValidUuid(userId)) {
    return { ok: false };
  }

  const ctx = await requireOwnerClient();
  if (!ctx) {
    return { ok: false };
  }

  const { error } = await ctx.supabase
    .from('memberships')
    .delete()
    .eq('course_id', courseId)
    .eq('user_id', userId);

  if (error) {
    console.error('[NoteRoom owner:removeMember]', error);
    return { ok: false, debugMessage: formatDbError(error) };
  }

  revalidatePath('/admin');
  revalidatePath('/');
  revalidatePath(`/rooms/${courseId}`);
  return { ok: true };
}

export type SetRoleErrorKey =
  | 'invalidEmail'
  | 'userNotFound'
  | 'cannotChangeSelf'
  | 'cannotChangeOwner'
  | 'roleFailed';

export async function setUserRoleAction(
  emailInput: string,
  newRole: 'admin' | 'member'
): Promise<{
  ok: boolean;
  member?: {
    user_id: string;
    display_name: string;
    email: string;
    role: UserRole;
  };
  errorKey?: SetRoleErrorKey;
  debugMessage?: string;
}> {
  const email = normalizeEmail(emailInput);
  if (!email || !isValidEmailFormat(email)) {
    return { ok: false, errorKey: 'invalidEmail' };
  }

  if (newRole !== 'admin' && newRole !== 'member') {
    return { ok: false, errorKey: 'roleFailed' };
  }

  const ctx = await requireOwnerClient();
  if (!ctx) {
    return { ok: false, errorKey: 'roleFailed' };
  }

  const { data, error } = await ctx.supabase.rpc('owner_set_user_role', {
    target_email: email,
    new_role: newRole,
  });

  if (error) {
    console.error('[NoteRoom owner:setUserRole]', error);
    const lower = (error.message ?? '').toLowerCase();
    if (lower.includes('not found')) {
      return {
        ok: false,
        errorKey: 'userNotFound',
        debugMessage: formatDbError(error),
      };
    }
    if (lower.includes('own role')) {
      return {
        ok: false,
        errorKey: 'cannotChangeSelf',
        debugMessage: formatDbError(error),
      };
    }
    if (lower.includes('owner role')) {
      return {
        ok: false,
        errorKey: 'cannotChangeOwner',
        debugMessage: formatDbError(error),
      };
    }
    return {
      ok: false,
      errorKey: 'roleFailed',
      debugMessage: formatDbError(error),
    };
  }

  const row = Array.isArray(data) ? data[0] : data;

  revalidatePath('/admin');
  revalidatePath('/', 'layout');

  return {
    ok: true,
    member: row
      ? {
          user_id: String(row.user_id),
          display_name: String(row.display_name ?? ''),
          email: String(row.email ?? email),
          role: isValidUserRole(row.role) ? row.role : newRole,
        }
      : undefined,
  };
}
