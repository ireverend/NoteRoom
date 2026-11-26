import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/supabase/config';

const MAX_FEEDBACK_LENGTH = 2000;
const FEEDBACK_FROM_EMAIL = 'NoteRoom <noreply@noteroom.dev>';
const DEFAULT_CONTACT_EMAIL = 'noteroomverified@gmail.com';

function stripHtmlTags(input: string): string {
  return input
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?>[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]*>/g, '')
    .replace(/\r\n/g, '\n')
    .trim();
}

function isValidHalfStarRating(value: unknown): value is number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return false;
  if (value < 0.5 || value > 5) return false;
  return Math.round(value * 2) === value * 2;
}

export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { ok: false, errorKey: 'submitFailed' },
      { status: 503 }
    );
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json(
      { ok: false, errorKey: 'unauthorized' },
      { status: 401 }
    );
  }

  let body: { rating?: unknown; message?: unknown };
  try {
    body = (await request.json()) as { rating?: unknown; message?: unknown };
  } catch {
    return NextResponse.json(
      { ok: false, errorKey: 'invalidInput' },
      { status: 400 }
    );
  }

  const rating = Number(body.rating);
  if (!isValidHalfStarRating(rating)) {
    return NextResponse.json(
      { ok: false, errorKey: 'ratingRequired' },
      { status: 400 }
    );
  }

  const rawMessage = typeof body.message === 'string' ? body.message : '';
  const cleanedMessage = stripHtmlTags(rawMessage);

  if (!cleanedMessage) {
    return NextResponse.json(
      { ok: false, errorKey: 'messageRequired' },
      { status: 400 }
    );
  }

  if (cleanedMessage.length > MAX_FEEDBACK_LENGTH) {
    return NextResponse.json(
      { ok: false, errorKey: 'messageTooLong' },
      { status: 400 }
    );
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('display_name')
    .eq('id', user.id)
    .maybeSingle();

  const senderDisplayName =
    profile?.display_name?.trim() || 'Student';

  // Save in public.feedback (DB trigger enforces 5 per user per hour)
  const { error: insertError } = await supabase.from('feedback').insert({
    user_id: user.id,
    sender_display_name: senderDisplayName,
    rating,
    message: cleanedMessage,
  });

  if (insertError) {
    console.error('[NoteRoom feedback:insert]', insertError);
    const lower = insertError.message.toLowerCase();
    if (lower.includes('rate limit')) {
      return NextResponse.json(
        { ok: false, errorKey: 'rateLimited' },
        { status: 429 }
      );
    }
    return NextResponse.json(
      { ok: false, errorKey: 'submitFailed' },
      { status: 500 }
    );
  }

  // Send email through Resend API (server-only key; never includes sender email)
  const resendApiKey = process.env.RESEND_API_KEY?.trim();
  const contactEmail =
    process.env.FEEDBACK_CONTACT_EMAIL?.trim() || DEFAULT_CONTACT_EMAIL;

  if (resendApiKey) {
    try {
      const emailText = [
        `Rating: ${rating} / 5`,
        `From: ${senderDisplayName}`,
        '',
        cleanedMessage,
      ].join('\n');

      const resendResponse = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: FEEDBACK_FROM_EMAIL,
          to: [contactEmail],
          subject: `NoteRoom feedback (${rating}/5) — ${senderDisplayName}`,
          text: emailText,
        }),
      });

      if (!resendResponse.ok) {
        const errBody = await resendResponse.text();
        console.error(
          '[NoteRoom feedback:resend]',
          resendResponse.status,
          errBody
        );
      }
    } catch (err) {
      console.error('[NoteRoom feedback:resendFetch]', err);
    }
  } else {
    console.warn(
      '[NoteRoom feedback] RESEND_API_KEY is not set; feedback saved to database only.'
    );
  }

  return NextResponse.json({ ok: true });
}
