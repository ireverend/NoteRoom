import type { NotificationItem } from '@/lib/types';

export function getNotificationHref(item: NotificationItem): string | null {
  if (!item.target_exists) return null;
  if (
    item.type === 'request_approved' ||
    item.type === 'request_rejected'
  ) {
    return '/admin';
  }
  if (item.course_id && item.post_id) {
    return `/rooms/${item.course_id}#post-${item.post_id}`;
  }
  if (item.course_id) {
    return `/rooms/${item.course_id}`;
  }
  return null;
}
