import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';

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

  let body: { endpoint?: unknown } = {};
  try {
    const raw = await request.json();
    if (typeof raw === 'object' && raw !== null) {
      body = raw as { endpoint?: unknown };
    }
  } catch {
    body = {};
  }

  let endpoint: string | null = null;
  if (body.endpoint !== undefined && body.endpoint !== null) {
    if (typeof body.endpoint !== 'string' || body.endpoint.trim().length > 2048) {
      return NextResponse.json(
        { error: 'Endpoint Push invalide' },
        { status: 400 },
      );
    }
    endpoint = body.endpoint.trim() || null;
  }

  const query = supabase
    .from('push_subscriptions')
    .delete()
    .eq('user_id', user.id);

  const { error } = endpoint
    ? await query.eq('endpoint', endpoint)
    : await query;

  if (error) {
    return NextResponse.json(
      { error: 'Impossible de supprimer l’abonnement' },
      { status: 500 },
    );
  }

  return NextResponse.json({ ok: true });
}
