'use server';

import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { COURSE_FILES_BUCKET } from '@/lib/types';
import { MIN_PASSWORD_LENGTH } from '@/lib/validation';

const IS_DEV = process.env.NODE_ENV === 'development';

function formatError(error: {
  code?: string;
  message?: string;
}): string | undefined {
  if (!IS_DEV) return undefined;
  return [error.code ? `[${error.code}]` : null, error.message ?? null]
    .filter(Boolean)
    .join(' ');
}

export type ChangePasswordErrorKey =
  | 'currentPasswordRequired'
  | 'passwordTooShort'
  | 'passwordsDoNotMatch'
  | 'wrongCurrentPassword'
  | 'samePassword'
  | 'updateFailed';

export async function changePasswordAction(input: {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}): Promise<{
  ok: boolean;
  errorKey?: ChangePasswordErrorKey;
  debugMessage?: string;
}> {
  if (!isSupabaseConfigured()) {
    return { ok: false, errorKey: 'updateFailed' };
  }

  if (!input.currentPassword) {
    return { ok: false, errorKey: 'currentPasswordRequired' };
  }

  if (input.newPassword.length < MIN_PASSWORD_LENGTH) {
    return { ok: false, errorKey: 'passwordTooShort' };
  }

  if (input.newPassword !== input.confirmPassword) {
    return { ok: false, errorKey: 'passwordsDoNotMatch' };
  }

  if (input.newPassword === input.currentPassword) {
    return { ok: false, errorKey: 'samePassword' };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user || !user.email) {
    return { ok: false, errorKey: 'updateFailed' };
  }

  // Verify the current password before allowing a password change
  const { error: signInError } = await supabase.auth.signInWithPassword({
    email: user.email,
    password: input.currentPassword,
  });

  if (signInError) {
    console.error('[NoteRoom account:changePasswordReauth]', signInError);
    return { ok: false, errorKey: 'wrongCurrentPassword' };
  }

  const { error: updateError } = await supabase.auth.updateUser({
    password: input.newPassword,
  });

  if (updateError) {
    console.error('[NoteRoom account:changePasswordUpdate]', updateError);
    const lower = (updateError.message ?? '').toLowerCase();
    if (lower.includes('different from the old password') || lower.includes('same password')) {
      return { ok: false, errorKey: 'samePassword' };
    }
    return {
      ok: false,
      errorKey: 'updateFailed',
      debugMessage: formatError(updateError),
    };
  }

  return { ok: true };
}

export type DeleteAccountErrorKey =
  | 'confirmRequired'
  | 'passwordRequired'
  | 'adminAckRequired'
  | 'wrongPassword'
  | 'storageCleanupFailed'
  | 'deleteFailed';

export async function deleteAccountAction(input: {
  confirmText: string;
  password: string;
  adminAcknowledged: boolean;
}): Promise<{
  ok: boolean;
  errorKey?: DeleteAccountErrorKey;
  debugMessage?: string;
}> {
  if (!isSupabaseConfigured()) {
    return { ok: false, errorKey: 'deleteFailed' };
  }

  if (input.confirmText.trim() !== 'DELETE') {
    return { ok: false, errorKey: 'confirmRequired' };
  }

  if (!input.password) {
    return { ok: false, errorKey: 'passwordRequired' };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user || !user.email) {
    return { ok: false, errorKey: 'deleteFailed' };
  }

  // Check if the caller is owner or admin and require explicit acknowledgment
  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .maybeSingle();

  if (
    (profile?.role === 'owner' || profile?.role === 'admin') &&
    !input.adminAcknowledged
  ) {
    return { ok: false, errorKey: 'adminAckRequired' };
  }

  // Re-verify password before performing irreversible deletion
  const { error: signInError } = await supabase.auth.signInWithPassword({
    email: user.email,
    password: input.password,
  });

  if (signInError) {
    console.error('[NoteRoom account:reauth]', signInError);
    return { ok: false, errorKey: 'wrongPassword' };
  }

  // 1. Collect all storage paths for this user's posts (including anonymous) and uploads
  const { data: storagePaths, error: pathsError } = await supabase.rpc(
    'get_own_storage_paths'
  );

  if (pathsError) {
    console.error('[NoteRoom account:getStoragePaths]', pathsError);
    return {
      ok: false,
      errorKey: 'storageCleanupFailed',
      debugMessage: formatError(pathsError),
    };
  }

  const paths = Array.isArray(storagePaths)
    ? storagePaths.filter((p): p is string => typeof p === 'string' && p.length > 0)
    : [];

  // 2. Remove all storage files in batches of 100 via Storage API (deletes actual blobs)
  const BATCH_SIZE = 100;
  for (let i = 0; i < paths.length; i += BATCH_SIZE) {
    const batch = paths.slice(i, i + BATCH_SIZE);
    const { error: removeError } = await supabase.storage
      .from(COURSE_FILES_BUCKET)
      .remove(batch);

    if (removeError) {
      console.error('[NoteRoom account:removeStorage]', removeError);
      return {
        ok: false,
        errorKey: 'storageCleanupFailed',
        debugMessage: formatError(removeError),
      };
    }
  }

  // 3. Delete all DB rows and auth.users via SECURITY DEFINER RPC (caller's own account only)
  const { error: deleteError } = await supabase.rpc('delete_own_account');

  if (deleteError) {
    console.error('[NoteRoom account:deleteOwnAccount]', deleteError);
    return {
      ok: false,
      errorKey: 'deleteFailed',
      debugMessage: formatError(deleteError),
    };
  }

  // 4. Sign out to clear browser/server session cookies cleanly
  await supabase.auth.signOut();
  redirect('/login?deleted=1');
}
