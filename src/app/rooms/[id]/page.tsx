import { notFound, redirect } from 'next/navigation';
import { RoomFeedView } from '@/components/RoomFeedView';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { createClient } from '@/lib/supabase/server';
import {
  isOwnerRole,
  isStaffRole,
  isValidPostCategory,
  isValidUserRole,
  normalizeVoteValue,
  type PostCategory,
  type PostComment,
  type PostFile,
  type RoomPost,
} from '@/lib/types';
import { isValidUuid } from '@/lib/validation';

export default async function RoomPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  if (!isSupabaseConfigured()) {
    redirect('/login');
  }

  const { id } = await params;
  if (!isValidUuid(id)) {
    notFound();
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  const [{ data: membership }, { data: profile }] = await Promise.all([
    supabase
      .from('memberships')
      .select('course_id')
      .eq('user_id', user.id)
      .eq('course_id', id)
      .maybeSingle(),
    supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .maybeSingle(),
  ]);

  const isMember = Boolean(membership);
  const role = isValidUserRole(profile?.role) ? profile.role : 'member';
  const isOwner = isOwnerRole(role);
  const isStaff = isStaffRole(role);

  // Non-members (except owner) always receive 404 Not Found, never an access error.
  if (!isMember && !isOwner) {
    notFound();
  }

  const [
    { data: course, error: courseError },
    { data: memberCount },
    { data: postsData, error: postsError },
    { data: commentsData, error: commentsError },
    { data: ownReportsData },
    { data: ownBookmarksData },
  ] = await Promise.all([
    supabase
      .from('courses')
      .select('id, name, professor_name, created_by')
      .eq('id', id)
      .maybeSingle(),
    supabase.rpc('get_room_member_count', { target_course_id: id }),
    supabase.rpc('get_course_posts', { target_course_id: id }),
    supabase.rpc('get_course_comments', { target_course_id: id }),
    // RLS ensures a user can ONLY read their own reports — authors never see who reported them.
    supabase
      .from('reports')
      .select('target_type, target_id')
      .eq('reporter_id', user.id),
    // RLS ensures a user can ONLY read their own private bookmarks.
    supabase
      .from('bookmarks')
      .select('post_id')
      .eq('user_id', user.id),
  ]);

  if (postsError) {
    console.error('[NoteRoom room:getCoursePosts]', postsError);
  }
  if (commentsError) {
    console.error('[NoteRoom room:getCourseComments]', commentsError);
  }

  if (courseError || !course) {
    notFound();
  }

  const rawPosts = Array.isArray(postsData) ? postsData : [];
  const postIds = rawPosts.map((p) => p.id as string);

  const filesByPost = new Map<string, PostFile[]>();
  if (postIds.length > 0) {
    const { data: filesData } = await supabase
      .from('post_files')
      .select('id, post_id, storage_path, file_type, size, created_at')
      .in('post_id', postIds)
      .order('created_at', { ascending: true });

    for (const file of filesData ?? []) {
      const list = filesByPost.get(file.post_id) ?? [];
      list.push(file as PostFile);
      filesByPost.set(file.post_id, list);
    }
  }

  const commentsByPost = new Map<string, PostComment[]>();
  if (Array.isArray(commentsData)) {
    for (const row of commentsData) {
      const comment: PostComment = {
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
      };
      const list = commentsByPost.get(comment.post_id) ?? [];
      list.push(comment);
      commentsByPost.set(comment.post_id, list);
    }
  }

  const posts: RoomPost[] = rawPosts.map((row) => {
    const weekValue =
      row.week === null || row.week === undefined ? null : Number(row.week);
    const categoryValue: PostCategory = isValidPostCategory(row.category)
      ? row.category
      : weekValue !== null
        ? 'lecture_notes'
        : 'other';

    return {
      id: row.id,
      course_id: row.course_id,
      author_id: row.author_id ?? null,
      author_display_name: row.author_display_name ?? null,
      is_anonymous: Boolean(row.is_anonymous),
      is_own: Boolean(row.is_own),
      title: row.title,
      body: row.body ?? '',
      week: weekValue,
      category: categoryValue,
      created_at: row.created_at,
      updated_at: row.updated_at,
      net_score: typeof row.net_score === 'number' ? row.net_score : 0,
      user_vote: normalizeVoteValue(row.user_vote),
      files: filesByPost.get(row.id) ?? [],
      comments: commentsByPost.get(row.id) ?? [],
    };
  });

  const count = typeof memberCount === 'number' ? memberCount : 0;

  const reportedPostIds: string[] = [];
  const reportedCommentIds: string[] = [];
  for (const report of ownReportsData ?? []) {
    if (report.target_type === 'post') {
      reportedPostIds.push(report.target_id);
    } else if (report.target_type === 'comment') {
      reportedCommentIds.push(report.target_id);
    }
  }

  const postIdSet = new Set(postIds);
  const bookmarkedPostIds: string[] = [];
  for (const bookmark of ownBookmarksData ?? []) {
    if (postIdSet.has(bookmark.post_id)) {
      bookmarkedPostIds.push(bookmark.post_id);
    }
  }

  const isCreator = course.created_by === user.id;

  return (
    <RoomFeedView
      courseId={course.id}
      courseName={course.name}
      professorName={course.professor_name ?? ''}
      memberCount={count}
      initialPosts={posts}
      reportedPostIds={reportedPostIds}
      reportedCommentIds={reportedCommentIds}
      initialBookmarkedPostIds={bookmarkedPostIds}
      isMember={isMember}
      canModerate={isOwner || (isStaff && isCreator)}
      canSeeAnonymous={isOwner}
    />
  );
}
