import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';

interface PushSubscriptionBody {
  endpoint?: unknown;
  keys?: {
    p256dh?: unknown;
    auth?: unknown;
  };
}

function isValidHttpsEndpoint(raw: string): boolean {
  if (raw.length === 0 || raw.length > 2048) {
    return false;
  }
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export async function POST(request: Request) {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json(
      { error: 'Supabase non configuré' },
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

  let body: PushSubscriptionBody;
  try {
    body = (await request.json()) as PushSubscriptionBody;
  } catch {
    return NextResponse.json({ error: 'JSON invalide' }, { status: 400 });
  }

  if (typeof body !== 'object' || body === null) {
    return NextResponse.json({ error: 'Requête invalide' }, { status: 400 });
  }

  const endpoint =
    typeof body.endpoint === 'string' ? body.endpoint.trim() : '';
  const p256dh =
    typeof body.keys?.p256dh === 'string' ? body.keys.p256dh.trim() : '';
  const auth = typeof body.keys?.auth === 'string' ? body.keys.auth.trim() : '';

  if (
    !isValidHttpsEndpoint(endpoint) ||
    !p256dh ||
    p256dh.length > 512 ||
    !auth ||
    auth.length > 512
  ) {
    return NextResponse.json(
      { error: 'Abonnement Push invalide ou incomplet' },
      { status: 400 },
    );
  }

  const rawUa = request.headers.get('user-agent');
  const userAgent = rawUa ? rawUa.slice(0, 256) : null;

  const { error } = await supabase.from('push_subscriptions').upsert(
    {
      user_id: user.id,
      endpoint,
      p256dh,
      auth,
      user_agent: userAgent,
    },
    { onConflict: 'endpoint' },
  );

  if (error) {
    return NextResponse.json(
      { error: 'Impossible d’enregistrer l’abonnement' },
      { status: 500 },
    );
  }

  return NextResponse.json({ ok: true });
}
