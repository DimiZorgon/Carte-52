import { NextResponse } from 'next/server';
import webPush from 'web-push';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { sanitizeNextPath, validateRoomCode } from '@/lib/validation';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function firstNonEmpty(...values: Array<string | undefined>): string | undefined {
  for (const value of values) {
    const trimmed = value?.trim();
    if (trimmed && trimmed.length > 0) {
      return trimmed;
    }
  }
  return undefined;
}

interface NotifyRequestBody {
  recipientId?: unknown;
  title?: unknown;
  body?: unknown;
  url?: unknown;
  roomCode?: unknown;
}

export async function POST(request: Request) {
  const supabase = await createServerSupabaseClient();
  const supabaseAdmin = createAdminSupabaseClient();

  if (!supabase || !supabaseAdmin) {
    return NextResponse.json(
      { error: 'Service Push ou Supabase indisponible' },
      { status: 503 },
    );
  }

  const {
    data: { user },
    error: authErr,
  } = await supabase.auth.getUser();

  if (authErr || !user) {
    return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });
  }

  let payloadBody: NotifyRequestBody;
  try {
    payloadBody = (await request.json()) as NotifyRequestBody;
  } catch {
    return NextResponse.json({ error: 'JSON invalide' }, { status: 400 });
  }

  if (typeof payloadBody !== 'object' || payloadBody === null) {
    return NextResponse.json({ error: 'Requête invalide' }, { status: 400 });
  }

  const recipientId =
    typeof payloadBody.recipientId === 'string'
      ? payloadBody.recipientId.trim()
      : '';

  if (
    !recipientId ||
    !UUID_REGEX.test(recipientId) ||
    recipientId === user.id
  ) {
    return NextResponse.json(
      { error: 'Destinataire invalide' },
      { status: 400 },
    );
  }

  let roomCode: string | undefined;
  if (payloadBody.roomCode !== undefined && payloadBody.roomCode !== null && payloadBody.roomCode !== '') {
    const roomRes = validateRoomCode(payloadBody.roomCode);
    if (!roomRes.ok) {
      return NextResponse.json({ error: roomRes.error }, { status: 400 });
    }
    roomCode = roomRes.value;
  }

  if (typeof payloadBody.title === 'string' && payloadBody.title.trim().length > 120) {
    return NextResponse.json(
      { error: 'Le titre ne peut pas dépasser 120 caractères.' },
      { status: 400 },
    );
  }

  if (typeof payloadBody.body === 'string' && payloadBody.body.trim().length > 500) {
    return NextResponse.json(
      { error: 'Le message ne peut pas dépasser 500 caractères.' },
      { status: 400 },
    );
  }

  // Verify valid friendship (pending or accepted) or pending game_invites between sender and recipient
  const [{ data: friendship }, { data: invite }] = await Promise.all([
    supabaseAdmin
      .from('friendships')
      .select('id, status')
      .or(
        `and(requester_id.eq.${user.id},addressee_id.eq.${recipientId}),and(requester_id.eq.${recipientId},addressee_id.eq.${user.id})`,
      )
      .in('status', ['pending', 'accepted'])
      .limit(1)
      .maybeSingle(),
    supabaseAdmin
      .from('game_invites')
      .select('id')
      .eq('sender_id', user.id)
      .eq('recipient_id', recipientId)
      .eq('status', 'pending')
      .limit(1)
      .maybeSingle(),
  ]);

  if (!friendship && !invite) {
    return NextResponse.json(
      { error: 'Aucune relation d’amitié ou invitation valide' },
      { status: 403 },
    );
  }

  const vapidPublic = firstNonEmpty(
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY,
    process.env.VAPID_PUBLIC_KEY,
  );
  const vapidPrivate = firstNonEmpty(process.env.VAPID_PRIVATE_KEY);
  const vapidSubject = firstNonEmpty(process.env.VAPID_SUBJECT);

  if (!vapidPublic || !vapidPrivate || !vapidSubject) {
    return NextResponse.json({ ok: true, sent: 0, skipped: 'VAPID_UNSET' });
  }

  webPush.setVapidDetails(vapidSubject, vapidPublic, vapidPrivate);

  const { data: subscriptions, error: subErr } = await supabaseAdmin
    .from('push_subscriptions')
    .select('id, endpoint, p256dh, auth')
    .eq('user_id', recipientId);

  if (subErr || !subscriptions || subscriptions.length === 0) {
    return NextResponse.json({ ok: true, sent: 0, deletedStale: 0 });
  }

  const title =
    typeof payloadBody.title === 'string' && payloadBody.title.trim()
      ? payloadBody.title.trim().slice(0, 120)
      : 'Carte-52 — Nouvelle notification';
  const bodyText =
    typeof payloadBody.body === 'string' && payloadBody.body.trim()
      ? payloadBody.body.trim().slice(0, 500)
      : 'Vous avez reçu une invitation ou demande d’ami.';

  const fallbackUrl = roomCode ? `/room/${roomCode}` : '/friends';
  const safeUrl =
    typeof payloadBody.url === 'string' && payloadBody.url.trim().length <= 256
      ? sanitizeNextPath(payloadBody.url, fallbackUrl)
      : fallbackUrl;

  const notificationPayload = JSON.stringify({
    title,
    body: bodyText,
    url: safeUrl,
    roomCode,
  });

  let sent = 0;
  let deletedStale = 0;

  for (const sub of subscriptions) {
    try {
      await webPush.sendNotification(
        {
          endpoint: sub.endpoint,
          keys: {
            p256dh: sub.p256dh,
            auth: sub.auth,
          },
        },
        notificationPayload,
      );
      sent += 1;
    } catch (err: unknown) {
      const statusCode =
        typeof err === 'object' &&
        err !== null &&
        'statusCode' in err &&
        typeof (err as { statusCode?: unknown }).statusCode === 'number'
          ? (err as { statusCode: number }).statusCode
          : null;

      if (statusCode === 410 || statusCode === 404) {
        await supabaseAdmin
          .from('push_subscriptions')
          .delete()
          .eq('id', sub.id);
        deletedStale += 1;
      }
    }
  }

  return NextResponse.json({ ok: true, sent, deletedStale });
}
