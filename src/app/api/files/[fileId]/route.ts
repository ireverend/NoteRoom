import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { COURSE_FILES_BUCKET } from '@/lib/types';
import { isValidUuid } from '@/lib/validation';

export async function GET(
  _request: Request,
  context: { params: Promise<{ fileId: string }> }
) {
  if (!isSupabaseConfigured()) {
    return new NextResponse(null, { status: 404 });
  }

  const { fileId } = await context.params;
  if (!isValidUuid(fileId)) {
    return new NextResponse(null, { status: 404 });
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return new NextResponse(null, { status: 404 });
  }

  // RLS on post_files allows reading ONLY if the caller is a member of that course or an admin.
  const { data: postFile, error: fileError } = await supabase
    .from('post_files')
    .select('storage_path')
    .eq('id', fileId)
    .maybeSingle();

  if (fileError || !postFile?.storage_path) {
    return new NextResponse(null, { status: 404 });
  }

  // Generate a short-lived signed URL (60 seconds), also verified by storage.objects RLS.
  const { data: signed, error: signedError } = await supabase.storage
    .from(COURSE_FILES_BUCKET)
    .createSignedUrl(postFile.storage_path, 60);

  if (signedError || !signed?.signedUrl) {
    return new NextResponse(null, { status: 404 });
  }

  return NextResponse.redirect(signed.signedUrl, {
    status: 302,
    headers: {
      'Cache-Control': 'private, no-store, max-age=0',
    },
  });
}
