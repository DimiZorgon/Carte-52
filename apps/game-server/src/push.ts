import type { SupabaseClient } from '@supabase/supabase-js';
import webPush from 'web-push';
import type { ServerEnv } from './env.js';

export interface PushSubscriptionRow {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface SendInvitePushParams {
  supabaseAdmin: SupabaseClient | null;
  env: ServerEnv;
  recipientId: string;
  senderName: string;
  roomCode: string;
}

export function isVapidConfigured(env: ServerEnv): boolean {
  return Boolean(env.vapidPublicKey && env.vapidPrivateKey && env.vapidSubject);
}

export async function sendInvitePushNotification(
  params: SendInvitePushParams,
): Promise<{ sent: number; deletedStale: number }> {
  const { supabaseAdmin, env, recipientId, senderName, roomCode } = params;

  if (!supabaseAdmin) {
    return { sent: 0, deletedStale: 0 };
  }

  if (!isVapidConfigured(env)) {
    console.warn('[push] VAPID keys not configured; skipping Web Push notification.');
    return { sent: 0, deletedStale: 0 };
  }

  webPush.setVapidDetails(
    env.vapidSubject!,
    env.vapidPublicKey!,
    env.vapidPrivateKey!,
  );

  const { data: subscriptions, error } = await supabaseAdmin
    .from('push_subscriptions')
    .select('id, endpoint, p256dh, auth')
    .eq('user_id', recipientId);

  if (error || !subscriptions || subscriptions.length === 0) {
    return { sent: 0, deletedStale: 0 };
  }

  const payload = JSON.stringify({
    title: 'Invitation Marmotte',
    body: `${senderName} vous invite dans le salon ${roomCode}`,
    url: `/room/${roomCode}`,
    roomCode,
  });

  let sent = 0;
  let deletedStale = 0;

  for (const sub of subscriptions as PushSubscriptionRow[]) {
    try {
      await webPush.sendNotification(
        {
          endpoint: sub.endpoint,
          keys: {
            p256dh: sub.p256dh,
            auth: sub.auth,
          },
        },
        payload,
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
      } else {
        console.warn(
          `[push] Failed to send push notification to subscription ${sub.id}:`,
          statusCode ?? err,
        );
      }
    }
  }

  return { sent, deletedStale };
}
