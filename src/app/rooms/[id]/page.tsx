import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { LeaveRoomButton } from '@/components/LeaveRoomButton';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { createClient } from '@/lib/supabase/server';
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

  // Only room members can open a room; non-members always receive 404 Not Found.
  const { data: membership, error: membershipError } = await supabase
    .from('memberships')
    .select('course_id')
    .eq('user_id', user.id)
    .eq('course_id', id)
    .maybeSingle();

  if (membershipError || !membership) {
    notFound();
  }

  const [{ data: course, error: courseError }, { data: memberCount }] =
    await Promise.all([
      supabase
        .from('courses')
        .select('id, name')
        .eq('id', id)
        .maybeSingle(),
      supabase.rpc('get_room_member_count', {
        target_course_id: id,
      }),
    ]);

  if (courseError || !course) {
    notFound();
  }

  const t = await getTranslations('room');
  const count = typeof memberCount === 'number' ? memberCount : 1;

  return (
    <section className="mx-auto w-full max-w-2xl">
      <div className="mb-6">
        <Link
          href="/"
          className="text-sm text-muted underline-offset-4 transition-colors hover:text-accent hover:underline"
        >
          {t('backToRooms')}
        </Link>
      </div>

      <div className="border-b border-border pb-6">
        <h1 className="text-3xl font-normal tracking-tight text-text sm:text-4xl">
          {course.name}
        </h1>
        <p className="mt-2 text-sm text-muted">
          {t('memberCount', { count })}
        </p>
      </div>

      <div className="mt-10 rounded-lg border border-border bg-card px-6 py-10 sm:px-10 sm:py-12">
        <h2 className="text-lg font-semibold text-text">
          {t('emptyTitle')}
        </h2>
        <p className="mt-2 max-w-md text-sm leading-relaxed text-muted">
          {t('emptyDescription')}
        </p>
      </div>

      <div className="mt-10 border-t border-border pt-6">
        <LeaveRoomButton courseId={course.id} courseName={course.name} />
      </div>
    </section>
  );
}
