import { redirect } from 'next/navigation';
import { ActivityView } from '@/components/ActivityView';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { createClient } from '@/lib/supabase/server';
import {
  isValidPostCategory,
  type ActivityBookmarkItem,
  type ActivityCommentItem,
  type ActivityPostItem,
  type ActivityVoteItem,
  type PostCategory,
} from '@/lib/types';

export default async function ActivityPage() {
  if (!isSupabaseConfigured()) {
    redirect('/login');
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  const [
    { data: postsData, error: postsError },
    { data: commentsData, error: commentsError },
    { data: votesData, error: votesError },
    { data: bookmarksData, error: bookmarksError },
  ] = await Promise.all([
    supabase.rpc('get_my_activity_posts'),
    supabase.rpc('get_my_activity_comments'),
    supabase.rpc('get_my_activity_votes'),
    supabase.rpc('get_my_activity_bookmarks'),
  ]);

  if (postsError) {
    console.error('[NoteRoom activity:posts]', postsError);
  }
  if (commentsError) {
    console.error('[NoteRoom activity:comments]', commentsError);
  }
  if (votesError) {
    console.error('[NoteRoom activity:votes]', votesError);
  }
  if (bookmarksError) {
    console.error('[NoteRoom activity:bookmarks]', bookmarksError);
  }

  const posts: ActivityPostItem[] = Array.isArray(postsData)
    ? postsData.map((row) => ({
        id: row.id,
        course_id: row.course_id,
        course_name: row.course_name ?? '',
        title: row.title ?? '',
        category: isValidPostCategory(row.category)
          ? (row.category as PostCategory)
          : 'other',
        week:
          row.week === null || row.week === undefined ? null : Number(row.week),
        is_anonymous: Boolean(row.is_anonymous),
        net_score: typeof row.net_score === 'number' ? row.net_score : 0,
        created_at: row.created_at,
        can_open: Boolean(row.can_open),
      }))
    : [];

  const comments: ActivityCommentItem[] = Array.isArray(commentsData)
    ? commentsData.map((row) => ({
        id: row.id,
        post_id: row.post_id,
        post_title: row.post_title ?? '',
        course_id: row.course_id,
        course_name: row.course_name ?? '',
        body: row.body ?? '',
        is_anonymous: Boolean(row.is_anonymous),
        net_score: typeof row.net_score === 'number' ? row.net_score : 0,
        created_at: row.created_at,
        can_open: Boolean(row.can_open),
      }))
    : [];

  const votes: ActivityVoteItem[] = Array.isArray(votesData)
    ? votesData.map((row) => ({
        id: row.id,
        target_type: row.target_type === 'comment' ? 'comment' : 'post',
        target_id: row.target_id,
        vote_value: Number(row.vote_value) === -1 ? -1 : 1,
        course_id: row.course_id ?? null,
        course_name: row.course_name ?? '',
        post_id: row.post_id ?? null,
        post_title: row.post_title ?? '',
        preview_text: row.preview_text ?? '',
        voted_at: row.voted_at,
        can_open: Boolean(row.can_open),
      }))
    : [];

  const bookmarks: ActivityBookmarkItem[] = Array.isArray(bookmarksData)
    ? bookmarksData.map((row) => ({
        post_id: row.post_id,
        course_id: row.course_id,
        course_name: row.course_name ?? '',
        title: row.title ?? '',
        body: row.body ?? '',
        category: isValidPostCategory(row.category)
          ? (row.category as PostCategory)
          : 'other',
        week:
          row.week === null || row.week === undefined ? null : Number(row.week),
        is_anonymous: Boolean(row.is_anonymous),
        is_own: Boolean(row.is_own),
        author_display_name: row.author_display_name ?? null,
        net_score: typeof row.net_score === 'number' ? row.net_score : 0,
        post_created_at: row.post_created_at,
        bookmarked_at: row.bookmarked_at,
        can_open: Boolean(row.can_open),
      }))
    : [];

  return (
    <ActivityView
      posts={posts}
      comments={comments}
      votes={votes}
      initialBookmarks={bookmarks}
    />
  );
}
