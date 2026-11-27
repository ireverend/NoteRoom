import { redirect } from 'next/navigation';
import { NotificationsView } from '@/components/NotificationsView';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { createClient } from '@/lib/supabase/server';
import type { NotificationItem, NotificationType } from '@/lib/types';

export default async function NotificationsPage() {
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

  const { data } = await supabase.rpc('get_my_notifications', {
    limit_in: 100,
  });

  const notifications: NotificationItem[] = Array.isArray(data)
    ? data.map((row) => ({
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
      }))
    : [];

  return <NotificationsView initialNotifications={notifications} />;
}
