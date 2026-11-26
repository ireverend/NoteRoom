'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { normalizeVoteValue, type PostComment } from '@/lib/types';
import { isValidUuid, MAX_COMMENT_BODY_LENGTH } from '@/lib/validation';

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

export type CommentErrorKey =
  | 'bodyRequired'
  | 'bodyTooLong'
  | 'rateLimited'
  | 'createFailed'
  | 'updateFailed'
  | 'deleteFailed';

function validateCommentBody(rawBody: string): CommentErrorKey | null {
  const trimmed = rawBody.trim();
  if (!trimmed) return 'bodyRequired';
  if (rawBody.length > MAX_COMMENT_BODY_LENGTH || trimmed.length > MAX_COMMENT_BODY_LENGTH) {
    return 'bodyTooLong';
  }
  return null;
}

async function fetchPostComments(
  supabase: Awaited<ReturnType<typeof createClient>>,
  postId: string
): Promise<PostComment[]> {
  const { data } = await supabase.rpc('get_post_comments', {
    target_post_id: postId,
  });

  if (!Array.isArray(data)) return [];

  return data.map((row) => ({
    id: row.id,
    post_id: row.post_id,
    author_id: row.author_id ?? null,
    author_display_name: row.author_display_name ?? null,
    is_anonymous: Boolean(row.is_anonymous),
    is_own: Boolean(row.is_own),
    body: row.body ?? '',
    created_at: row.created_at,
    updated_at: row.updated_at,
    net_score: typeof row.net_score === 'number' ? row.net_score : 0,
    user_vote: normalizeVoteValue(row.user_vote),
  }));
}

export async function createCommentAction(input: {
  courseId: string;
  postId: string;
  body: string;
  isAnonymous?: boolean;
}): Promise<{
  ok: boolean;
  comments?: PostComment[];
  errorKey?: CommentErrorKey;
  debugMessage?: string;
}> {
  if (
    !isSupabaseConfigured() ||
    !isValidUuid(input.courseId) ||
    !isValidUuid(input.postId)
  ) {
    return { ok: false, errorKey: 'createFailed' };
  }

  const validationError = validateCommentBody(input.body);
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

  const { error } = await supabase.from('comments').insert({
    post_id: input.postId,
    author_id: user.id,
    is_anonymous: Boolean(input.isAnonymous),
    body: input.body.trim(),
  });

  if (error) {
    console.error('[NoteRoom comments:create]', error);
    const lower = error.message.toLowerCase();
    const errorKey: CommentErrorKey = lower.includes('rate limit')
      ? 'rateLimited'
      : 'createFailed';
    return {
      ok: false,
      errorKey,
      debugMessage: formatDbError(error),
    };
  }

  const comments = await fetchPostComments(supabase, input.postId);
  revalidatePath(`/rooms/${input.courseId}`);
  return { ok: true, comments };
}

export async function updateCommentAction(input: {
  courseId: string;
  postId: string;
  commentId: string;
  body: string;
}): Promise<{
  ok: boolean;
  comments?: PostComment[];
  errorKey?: CommentErrorKey;
  debugMessage?: string;
}> {
  if (
    !isSupabaseConfigured() ||
    !isValidUuid(input.courseId) ||
    !isValidUuid(input.postId) ||
    !isValidUuid(input.commentId)
  ) {
    return { ok: false, errorKey: 'updateFailed' };
  }

  const validationError = validateCommentBody(input.body);
  if (validationError) {
    return { ok: false, errorKey: validationError };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, errorKey: 'updateFailed' };
  }

  const { data: updated, error } = await supabase
    .from('comments')
    .update({ body: input.body.trim() })
    .eq('id', input.commentId)
    .eq('post_id', input.postId)
    .select('id')
    .maybeSingle();

  if (error || !updated) {
    console.error('[NoteRoom comments:update]', error);
    return {
      ok: false,
      errorKey: 'updateFailed',
      debugMessage: error ? formatDbError(error) : undefined,
    };
  }

  const comments = await fetchPostComments(supabase, input.postId);
  revalidatePath(`/rooms/${input.courseId}`);
  return { ok: true, comments };
}

export async function deleteCommentAction(input: {
  courseId: string;
  postId: string;
  commentId: string;
}): Promise<{
  ok: boolean;
  comments?: PostComment[];
  errorKey?: CommentErrorKey;
  debugMessage?: string;
}> {
  if (
    !isSupabaseConfigured() ||
    !isValidUuid(input.courseId) ||
    !isValidUuid(input.postId) ||
    !isValidUuid(input.commentId)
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

  const { data: deleted, error } = await supabase
    .from('comments')
    .delete()
    .eq('id', input.commentId)
    .eq('post_id', input.postId)
    .select('id')
    .maybeSingle();

  if (error || !deleted) {
    console.error('[NoteRoom comments:delete]', error);
    return {
      ok: false,
      errorKey: 'deleteFailed',
      debugMessage: error ? formatDbError(error) : undefined,
    };
  }

  const comments = await fetchPostComments(supabase, input.postId);
  revalidatePath(`/rooms/${input.courseId}`);
  return { ok: true, comments };
}
