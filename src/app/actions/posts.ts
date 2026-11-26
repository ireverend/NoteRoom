'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import {
  categorySupportsWeek,
  COURSE_FILES_BUCKET,
  isAllowedUploadMimeType,
  isValidPostCategory,
  MAX_FILE_SIZE_BYTES,
  MAX_FILES_PER_POST,
  type AllowedUploadMimeType,
  type PostCategory,
} from '@/lib/types';
import {
  isValidOptionalWeek,
  isValidUuid,
  MAX_POST_BODY_LENGTH,
  MAX_POST_TITLE_LENGTH,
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

export type PostErrorKey =
  | 'titleRequired'
  | 'titleTooLong'
  | 'bodyTooLong'
  | 'weekInvalid'
  | 'categoryInvalid'
  | 'tooManyFiles'
  | 'invalidFileType'
  | 'fileTooLarge'
  | 'rateLimited'
  | 'uploadFailed'
  | 'createFailed'
  | 'updateFailed'
  | 'deleteFailed';

export interface UploadedFilePayload {
  storagePath: string;
  fileType: AllowedUploadMimeType;
  size: number;
}

function validatePostFields(input: {
  title: string;
  body: string;
  week: number | null;
  category: string;
}): PostErrorKey | null {
  const title = input.title.trim();

  if (!title) return 'titleRequired';
  if (title.length > MAX_POST_TITLE_LENGTH) return 'titleTooLong';
  if (input.body.length > MAX_POST_BODY_LENGTH) return 'bodyTooLong';
  if (!isValidPostCategory(input.category)) return 'categoryInvalid';
  if (!isValidOptionalWeek(input.week)) return 'weekInvalid';

  return null;
}

function validateFilePayloads(files: UploadedFilePayload[]): PostErrorKey | null {
  if (files.length > MAX_FILES_PER_POST) return 'tooManyFiles';
  for (const file of files) {
    if (!isAllowedUploadMimeType(file.fileType)) return 'invalidFileType';
    if (
      !Number.isFinite(file.size) ||
      file.size <= 0 ||
      file.size > MAX_FILE_SIZE_BYTES
    ) {
      return 'fileTooLarge';
    }
    if (!file.storagePath || file.storagePath.includes('..')) {
      return 'uploadFailed';
    }
  }
  return null;
}

export async function createPostAction(input: {
  courseId: string;
  title: string;
  body: string;
  week: number | null;
  category: PostCategory;
  isAnonymous?: boolean;
}): Promise<{
  ok: boolean;
  postId?: string;
  errorKey?: PostErrorKey;
  debugMessage?: string;
}> {
  if (!isSupabaseConfigured() || !isValidUuid(input.courseId)) {
    return { ok: false, errorKey: 'createFailed' };
  }

  const normalizedWeek =
    isValidPostCategory(input.category) && categorySupportsWeek(input.category)
      ? input.week
      : null;

  const validationError = validatePostFields({
    ...input,
    week: normalizedWeek,
  });
  if (validationError) {
    return { ok: false, errorKey: validationError };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, errorKey: 'createFailed' };
  }

  const { data, error } = await supabase
    .from('posts')
    .insert({
      course_id: input.courseId,
      author_id: user.id,
      is_anonymous: Boolean(input.isAnonymous),
      title: input.title.trim(),
      body: input.body,
      week: normalizedWeek,
      category: input.category,
    })
    .select('id')
    .single();

  if (error || !data) {
    console.error('[NoteRoom posts:create]', error);
    const lower = (error?.message ?? '').toLowerCase();
    const errorKey: PostErrorKey = lower.includes('rate limit')
      ? 'rateLimited'
      : 'createFailed';
    return {
      ok: false,
      errorKey,
      debugMessage: error ? formatDbError(error) : undefined,
    };
  }

  revalidatePath(`/rooms/${input.courseId}`);
  return { ok: true, postId: data.id };
}

export async function attachPostFilesAction(input: {
  courseId: string;
  postId: string;
  files: UploadedFilePayload[];
}): Promise<{
  ok: boolean;
  errorKey?: PostErrorKey;
  debugMessage?: string;
}> {
  if (
    !isSupabaseConfigured() ||
    !isValidUuid(input.courseId) ||
    !isValidUuid(input.postId)
  ) {
    return { ok: false, errorKey: 'uploadFailed' };
  }

  if (input.files.length === 0) {
    return { ok: true };
  }

  const filesError = validateFilePayloads(input.files);
  if (filesError) {
    return { ok: false, errorKey: filesError };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, errorKey: 'uploadFailed' };
  }

  const rows = input.files.map((file) => ({
    post_id: input.postId,
    storage_path: file.storagePath,
    file_type: file.fileType,
    size: Math.round(file.size),
  }));

  const { error } = await supabase.from('post_files').insert(rows);

  if (error) {
    console.error('[NoteRoom posts:attachFiles]', error);
    const lower = error.message.toLowerCase();
    const errorKey: PostErrorKey = lower.includes('maximum 5 files')
      ? 'tooManyFiles'
      : 'uploadFailed';
    return {
      ok: false,
      errorKey,
      debugMessage: formatDbError(error),
    };
  }

  revalidatePath(`/rooms/${input.courseId}`);
  return { ok: true };
}

export async function updatePostAction(input: {
  courseId: string;
  postId: string;
  title: string;
  body: string;
  week: number | null;
  category: PostCategory;
  removedFileIds: string[];
  addedFiles: UploadedFilePayload[];
}): Promise<{
  ok: boolean;
  errorKey?: PostErrorKey;
  debugMessage?: string;
}> {
  if (
    !isSupabaseConfigured() ||
    !isValidUuid(input.courseId) ||
    !isValidUuid(input.postId)
  ) {
    return { ok: false, errorKey: 'updateFailed' };
  }

  const normalizedWeek =
    isValidPostCategory(input.category) && categorySupportsWeek(input.category)
      ? input.week
      : null;

  const validationError = validatePostFields({
    ...input,
    week: normalizedWeek,
  });
  if (validationError) {
    return { ok: false, errorKey: validationError };
  }

  const filesError = validateFilePayloads(input.addedFiles);
  if (filesError) {
    return { ok: false, errorKey: filesError };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, errorKey: 'updateFailed' };
  }

  const { data: updatedPost, error: updateError } = await supabase
    .from('posts')
    .update({
      title: input.title.trim(),
      body: input.body,
      week: normalizedWeek,
      category: input.category,
    })
    .eq('id', input.postId)
    .eq('course_id', input.courseId)
    .select('id')
    .maybeSingle();

  if (updateError || !updatedPost) {
    console.error('[NoteRoom posts:update]', updateError);
    return {
      ok: false,
      errorKey: 'updateFailed',
      debugMessage: updateError ? formatDbError(updateError) : undefined,
    };
  }

  // Delete removed files from both post_files and Storage
  const validRemovedIds = input.removedFileIds.filter((id) => isValidUuid(id));
  if (validRemovedIds.length > 0) {
    const { data: filesToDelete } = await supabase
      .from('post_files')
      .select('id, storage_path')
      .eq('post_id', input.postId)
      .in('id', validRemovedIds);

    if (filesToDelete && filesToDelete.length > 0) {
      const { error: deleteRowsError } = await supabase
        .from('post_files')
        .delete()
        .eq('post_id', input.postId)
        .in(
          'id',
          filesToDelete.map((f) => f.id)
        );

      if (deleteRowsError) {
        console.error('[NoteRoom posts:removeFilesDb]', deleteRowsError);
        return {
          ok: false,
          errorKey: 'updateFailed',
          debugMessage: formatDbError(deleteRowsError),
        };
      }

      const paths = filesToDelete.map((f) => f.storage_path);
      const { error: storageRemoveError } = await supabase.storage
        .from(COURSE_FILES_BUCKET)
        .remove(paths);

      if (storageRemoveError) {
        console.error('[NoteRoom posts:removeFilesStorage]', storageRemoveError);
      }
    }
  }

  // Attach any newly uploaded files
  if (input.addedFiles.length > 0) {
    const rows = input.addedFiles.map((file) => ({
      post_id: input.postId,
      storage_path: file.storagePath,
      file_type: file.fileType,
      size: Math.round(file.size),
    }));

    const { error: insertFilesError } = await supabase
      .from('post_files')
      .insert(rows);

    if (insertFilesError) {
      console.error('[NoteRoom posts:addFilesOnEdit]', insertFilesError);
      const lower = insertFilesError.message.toLowerCase();
      return {
        ok: false,
        errorKey: lower.includes('maximum 5 files')
          ? 'tooManyFiles'
          : 'uploadFailed',
        debugMessage: formatDbError(insertFilesError),
      };
    }
  }

  revalidatePath(`/rooms/${input.courseId}`);
  return { ok: true };
}

export async function deletePostAction(input: {
  courseId: string;
  postId: string;
}): Promise<{
  ok: boolean;
  errorKey?: PostErrorKey;
  debugMessage?: string;
}> {
  if (
    !isSupabaseConfigured() ||
    !isValidUuid(input.courseId) ||
    !isValidUuid(input.postId)
  ) {
    return { ok: false, errorKey: 'deleteFailed' };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, errorKey: 'deleteFailed' };
  }

  // Collect storage paths before deleting the post (cascade removes post_files rows)
  const { data: attachedFiles } = await supabase
    .from('post_files')
    .select('storage_path')
    .eq('post_id', input.postId);

  const storagePaths = (attachedFiles ?? []).map((f) => f.storage_path);

  const { data: deletedPost, error: deleteError } = await supabase
    .from('posts')
    .delete()
    .eq('id', input.postId)
    .eq('course_id', input.courseId)
    .select('id')
    .maybeSingle();

  if (deleteError || !deletedPost) {
    console.error('[NoteRoom posts:delete]', deleteError);
    return {
      ok: false,
      errorKey: 'deleteFailed',
      debugMessage: deleteError ? formatDbError(deleteError) : undefined,
    };
  }

  if (storagePaths.length > 0) {
    const { error: storageError } = await supabase.storage
      .from(COURSE_FILES_BUCKET)
      .remove(storagePaths);

    if (storageError) {
      console.error('[NoteRoom posts:deleteStorage]', storageError);
    }
  }

  revalidatePath(`/rooms/${input.courseId}`);
  return { ok: true };
}
