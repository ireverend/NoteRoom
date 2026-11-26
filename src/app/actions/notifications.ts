'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import type { NotificationPreferences } from '@/lib/types';
import { isValidUuid } from '@/lib/validation';

export async function markNotificationReadAction(
  notificationId: string
): Promise<{ ok: boolean }> {
  if (!isSupabaseConfigured() || !isValidUuid(notificationId)) {
    return { ok: false };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { ok: false };

  const { error } = await supabase
    .from('notifications')
    .update({ is_read: true })
    .eq('id', notificationId)
    .eq('user_id', user.id);

  if (error) {
    console.error('[NoteRoom notifications:markRead]', error);
    return { ok: false };
  }

  revalidatePath('/notifications');
  return { ok: true };
}

export async function markAllNotificationsReadAction(): Promise<{
  ok: boolean;
}> {
  if (!isSupabaseConfigured()) {
    return { ok: false };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { ok: false };

  const { error } = await supabase
    .from('notifications')
    .update({ is_read: true })
    .eq('user_id', user.id)
    .eq('is_read', false);

  if (error) {
    console.error('[NoteRoom notifications:markAllRead]', error);
    return { ok: false };
  }

  revalidatePath('/notifications');
  return { ok: true };
}

export async function deleteNotificationAction(
  notificationId: string
): Promise<{ ok: boolean }> {
  if (!isSupabaseConfigured() || !isValidUuid(notificationId)) {
    return { ok: false };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { ok: false };

  const { error } = await supabase
    .from('notifications')
    .delete()
    .eq('id', notificationId)
    .eq('user_id', user.id);

  if (error) {
    console.error('[NoteRoom notifications:delete]', error);
    return { ok: false };
  }

  revalidatePath('/notifications');
  return { ok: true };
}

export async function updateNotificationPreferencesAction(
  prefs: NotificationPreferences
): Promise<{ ok: boolean }> {
  if (!isSupabaseConfigured()) {
    return { ok: false };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { ok: false };

  const { error } = await supabase
    .from('profiles')
    .update({
      notify_new_posts: Boolean(prefs.notify_new_posts),
      notify_comments: Boolean(prefs.notify_comments),
      notify_reports: Boolean(prefs.notify_reports),
    })
    .eq('id', user.id);

  if (error) {
    console.error('[NoteRoom notifications:updatePrefs]', error);
    return { ok: false };
  }

  revalidatePath('/profile');
  return { ok: true };
}
