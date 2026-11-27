import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import type { NotificationItem, NotificationType } from '@/lib/types';

export async function GET(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { unreadCount: 0, notifications: [] },
      { headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
    );
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json(
      { unreadCount: 0, notifications: [] },
      {
        status: 401,
        headers: { 'Cache-Control': 'private, no-store, max-age=0' },
      }
    );
  }

  const url = new URL(request.url);
  const limitParam = Number(url.searchParams.get('limit') ?? '20');
  const limit = Number.isFinite(limitParam)
    ? Math.min(Math.max(Math.floor(limitParam), 1), 100)
    : 20;

  const { data, error } = await supabase.rpc('get_my_notifications', {
    limit_in: limit,
  });

  if (error || !Array.isArray(data)) {
    console.error('[NoteRoom notifications:get]', error);
    return NextResponse.json(
      { unreadCount: 0, notifications: [] },
      { headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
    );
  }

  const notifications: NotificationItem[] = data.map((row) => ({
    id: row.id,
    type: row.type as NotificationType,
    course_id: row.course_id ?? null,
    post_id: row.post_id ?? null,
    comment_id: row.comment_id ?? null,
    is_anonymous_actor: Boolean(row.is_anonymous_actor),
    actor_display_name: row.is_anonymous_actor
      ? null
      : (row.actor_display_name ?? null),
    course_name: row.course_name ?? '',
    post_title: row.post_title ?? '',
    target_type:
      row.target_type === 'post' ||
      row.target_type === 'comment' ||
      row.target_type === 'delete_course' ||
      row.target_type === 'reset_code'
        ? row.target_type
        : null,
    is_read: Boolean(row.is_read),
    created_at: row.created_at,
    target_exists: Boolean(row.target_exists),
  }));

  const { count } = await supabase
    .from('notifications')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', user.id)
    .eq('is_read', false);

  return NextResponse.json(
    {
      unreadCount: count ?? 0,
      notifications,
    },
    { headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
  );
}
