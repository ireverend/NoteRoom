import { redirect } from 'next/navigation';
import { MyRoomsView } from '@/components/MyRoomsView';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { createClient } from '@/lib/supabase/server';
import { isValidUserRole, type JoinedRoom, type UserRole } from '@/lib/types';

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

  const [{ data: roomsData, error: roomsError }, { data: profile }] =
    await Promise.all([
      supabase.rpc('get_my_rooms'),
      supabase.from('profiles').select('role').eq('id', user.id).maybeSingle(),
    ]);

  if (roomsError) {
    console.error('[NoteRoom home:getMyRooms]', roomsError);
  }

  const role: UserRole = isValidUserRole(profile?.role)
    ? profile.role
    : 'member';

  const rooms: JoinedRoom[] = Array.isArray(roomsData)
    ? roomsData.map((row) => ({
        id: String(row.id),
        name: String(row.name ?? ''),
        professor_name: String(row.professor_name ?? ''),
        joined_at: String(row.joined_at),
        sort_order: Number(row.sort_order ?? 0),
        is_creator: Boolean(row.is_creator),
        code: typeof row.code === 'string' ? row.code : null,
        pending_delete_request: Boolean(row.pending_delete_request),
        pending_reset_request: Boolean(row.pending_reset_request),
      }))
    : [];

  return <MyRoomsView initialRooms={rooms} role={role} />;
}
