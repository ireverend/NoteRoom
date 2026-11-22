import { redirect } from 'next/navigation';
import { MyRoomsView } from '@/components/MyRoomsView';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { createClient } from '@/lib/supabase/server';
import type { JoinedRoom } from '@/lib/types';

export default async function HomePage() {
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

  const { data: memberships, error } = await supabase
    .from('memberships')
    .select('joined_at, courses(id, name)')
    .eq('user_id', user.id)
    .order('joined_at', { ascending: false });

  const rooms: JoinedRoom[] = [];

  if (!error && memberships) {
    for (const row of memberships) {
      const courseField = row.courses as
        | { id: string; name: string }
        | { id: string; name: string }[]
        | null;
      const course = Array.isArray(courseField) ? courseField[0] : courseField;

      if (course?.id && course?.name) {
        rooms.push({
          id: course.id,
          name: course.name,
          joined_at: row.joined_at,
        });
      }
    }
  }

  return <MyRoomsView rooms={rooms} />;
}
