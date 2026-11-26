'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import {
  isValidVoteTargetType,
  normalizeVoteValue,
  type VoteTargetType,
  type VoteValue,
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

export type VoteErrorKey = 'ownContent' | 'rateLimited' | 'notAllowed' | 'voteFailed';

export async function castVoteAction(input: {
  courseId: string;
  targetType: VoteTargetType;
  targetId: string;
  value: VoteValue;
}): Promise<{
  ok: boolean;
  netScore?: number;
  userVote?: VoteValue;
  errorKey?: VoteErrorKey;
  debugMessage?: string;
}> {
  if (
    !isSupabaseConfigured() ||
    !isValidUuid(input.courseId) ||
    !isValidUuid(input.targetId) ||
    !isValidVoteTargetType(input.targetType)
  ) {
    return { ok: false, errorKey: 'voteFailed' };
  }

  const normalizedValue: VoteValue = normalizeVoteValue(input.value);

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, errorKey: 'notAllowed' };
  }

  const { data, error } = await supabase.rpc('cast_vote', {
    target_type_in: input.targetType,
    target_id_in: input.targetId,
    vote_value: normalizedValue,
  });

  if (error) {
    console.error('[NoteRoom votes:cast]', error);
    const lower = error.message.toLowerCase();
    let errorKey: VoteErrorKey = 'voteFailed';
    if (lower.includes('rate limit')) {
      errorKey = 'rateLimited';
    } else if (lower.includes('own content')) {
      errorKey = 'ownContent';
    } else if (lower.includes('not allowed') || error.code === '42501') {
      errorKey = 'notAllowed';
    }
    return {
      ok: false,
      errorKey,
      debugMessage: formatDbError(error),
    };
  }

  const row = Array.isArray(data) ? data[0] : data;
  const netScore = typeof row?.net_score === 'number' ? row.net_score : 0;
  const userVote = normalizeVoteValue(row?.user_vote);

  revalidatePath(`/rooms/${input.courseId}`);
  return { ok: true, netScore, userVote };
}

export async function toggleBookmarkAction(input: {
  courseId: string;
  postId: string;
  bookmarked: boolean;
}): Promise<{
  ok: boolean;
  bookmarked?: boolean;
  debugMessage?: string;
}> {
  if (
    !isSupabaseConfigured() ||
    !isValidUuid(input.courseId) ||
    !isValidUuid(input.postId)
  ) {
    return { ok: false };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false };
  }

  if (input.bookmarked) {
    const { error } = await supabase
      .from('bookmarks')
      .upsert(
        {
          user_id: user.id,
          post_id: input.postId,
        },
        { onConflict: 'user_id,post_id', ignoreDuplicates: true }
      );

    if (error) {
      console.error('[NoteRoom bookmarks:add]', error);
      return { ok: false, debugMessage: formatDbError(error) };
    }
  } else {
    const { error } = await supabase
      .from('bookmarks')
      .delete()
      .eq('user_id', user.id)
      .eq('post_id', input.postId);

    if (error) {
      console.error('[NoteRoom bookmarks:remove]', error);
      return { ok: false, debugMessage: formatDbError(error) };
    }
  }

  revalidatePath(`/rooms/${input.courseId}`);
  return { ok: true, bookmarked: input.bookmarked };
}
