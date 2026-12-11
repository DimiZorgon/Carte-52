import { CARD_BACK_IDS, type CardBackId } from '@carte52/shared';
import { NextResponse } from 'next/server';
import {
  createServerSupabaseClient,
  resolveServerSession,
} from '@/lib/supabase/server';
import { isHoneypotTriggered, validateUsername } from '@/lib/validation';

interface ProfilePatchBody {
  username?: unknown;
  selected_card_back?: unknown;
  sound_enabled?: unknown;
  haptics_enabled?: unknown;
  website?: unknown;
}

const VALID_CARD_BACKS = new Set<string>(CARD_BACK_IDS);

export async function PATCH(request: Request) {
  const session = await resolveServerSession();
  if (!session) {
    return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });
  }

  let body: ProfilePatchBody;
  try {
    body = (await request.json()) as ProfilePatchBody;
  } catch {
    return NextResponse.json({ error: 'Requête JSON invalide.' }, { status: 400 });
  }

  if (typeof body !== 'object' || body === null) {
    return NextResponse.json({ error: 'Corps de requête invalide.' }, { status: 400 });
  }

  if (isHoneypotTriggered(body.website)) {
    return NextResponse.json({ error: 'Requête rejetée.' }, { status: 400 });
  }

  const updates: {
    username?: string;
    selected_card_back?: CardBackId;
    sound_enabled?: boolean;
    haptics_enabled?: boolean;
  } = {};

  if (body.username !== undefined) {
    const usernameRes = validateUsername(body.username);
    if (!usernameRes.ok) {
      return NextResponse.json({ error: usernameRes.error }, { status: 400 });
    }
    updates.username = usernameRes.value;
  }

  if (body.selected_card_back !== undefined) {
    if (
      typeof body.selected_card_back !== 'string' ||
      !VALID_CARD_BACKS.has(body.selected_card_back)
    ) {
      return NextResponse.json(
        { error: 'Dos de carte sélectionné invalide.' },
        { status: 400 },
      );
    }
    updates.selected_card_back = body.selected_card_back as CardBackId;
  }

  if (body.sound_enabled !== undefined) {
    if (typeof body.sound_enabled !== 'boolean') {
      return NextResponse.json(
        { error: 'Paramètre audio invalide.' },
        { status: 400 },
      );
    }
    updates.sound_enabled = body.sound_enabled;
  }

  if (body.haptics_enabled !== undefined) {
    if (typeof body.haptics_enabled !== 'boolean') {
      return NextResponse.json(
        { error: 'Paramètre haptique invalide.' },
        { status: 400 },
      );
    }
    updates.haptics_enabled = body.haptics_enabled;
  }

  if (Object.keys(updates).length === 0) {
    return NextResponse.json(
      { error: 'Aucun champ valide à mettre à jour.' },
      { status: 400 },
    );
  }

  if (session.isTestAuth) {
    return NextResponse.json({ ok: true, testAuth: true, profile: updates });
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json(
      { error: 'Supabase non configuré' },
      { status: 503 },
    );
  }

  const { error } = await supabase
    .from('profiles')
    .update(updates)
    .eq('id', session.userId);

  if (error) {
    if (error.code === '23505') {
      return NextResponse.json(
        { error: 'Ce pseudonyme est déjà utilisé.' },
        { status: 409 },
      );
    }
    return NextResponse.json(
      { error: 'Impossible de mettre à jour le profil.' },
      { status: 400 },
    );
  }

  return NextResponse.json({ ok: true, profile: updates });
}
