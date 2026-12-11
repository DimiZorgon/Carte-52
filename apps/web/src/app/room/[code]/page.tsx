import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { RoomClient } from '@/components/game/RoomClient';
import { SiteFooter } from '@/components/layout/SiteFooter';
import { SiteHeader } from '@/components/layout/SiteHeader';
import {
  createServerSupabaseClient,
  resolveServerSession,
} from '@/lib/supabase/server';
import { validateRoomCode } from '@/lib/validation';

export const metadata: Metadata = {
  title: 'Table de jeu & Salon privé — Marmotte',
  description:
    'Salon privé et table de jeu en ligne pour vos parties de Marmotte sur Carte-52.',
  robots: {
    index: false,
    follow: false,
  },
};

export default async function RoomPage({
  params,
  searchParams,
}: {
  params: Promise<{ code: string }>;
  searchParams: Promise<{ create?: string }>;
}) {
  const [{ code }, query] = await Promise.all([params, searchParams]);
  const normalizedCode = decodeURIComponent(code).trim().toUpperCase();
  const isNewRoom = normalizedCode === 'NEW';
  const codeCheck = validateRoomCode(normalizedCode);
  const isValidCode = isNewRoom || codeCheck.ok;
  const shouldCreate = isNewRoom || query.create === '1';

  const session = await resolveServerSession();
  if (!session) {
    const nextUrl = `/room/${encodeURIComponent(normalizedCode)}${query.create ? `?create=${encodeURIComponent(query.create)}` : ''}`;
    redirect(`/auth?next=${encodeURIComponent(nextUrl)}`);
  }

  if (!isValidCode) {
    return (
      <div className="min-h-dvh flex flex-col bg-[#0F3122] text-[#F2EFE8]">
        <SiteHeader isAuthenticated username={session.username} />

        <main className="flex-1 flex items-center justify-center px-4 py-12">
          <div className="w-full max-w-md rounded-xl bg-[#131E19] border border-[#C7A243]/40 p-6 space-y-4">
            <p className="font-mono text-xs uppercase tracking-widest text-[#F2B8B5] font-semibold">
              Code salon invalide
            </p>
            <h1 className="font-serif text-2xl font-bold text-[#F2EFE8]">
              Salon introuvable
            </h1>
            <p className="text-sm text-[#B7C4BC]" role="alert">
              {!codeCheck.ok
                ? codeCheck.error
                : 'Le code du salon demandé n’est pas valide.'}
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <Link
                href="/"
                className="inline-flex items-center justify-center rounded-md bg-[#D4AF37] hover:bg-[#C7A243] px-4 py-2.5 text-sm font-bold text-[#0B1410]"
              >
                Retour à l’accueil
              </Link>
              <Link
                href="/rules"
                className="inline-flex items-center justify-center rounded-md border border-[#F2EFE8]/15 bg-[#0B1410] hover:border-[#C7A243] px-4 py-2.5 text-sm font-semibold text-[#F2EFE8]"
              >
                Règles de Marmotte
              </Link>
            </div>
          </div>
        </main>

        <SiteFooter />
      </div>
    );
  }

  let soundEnabled = true;
  let hapticsEnabled = true;

  if (!session.isTestAuth) {
    const supabase = await createServerSupabaseClient();
    if (supabase) {
      const { data } = await supabase
        .from('profiles')
        .select('sound_enabled, haptics_enabled')
        .eq('id', session.userId)
        .maybeSingle();

      if (data) {
        soundEnabled = Boolean(data.sound_enabled ?? true);
        hapticsEnabled = Boolean(data.haptics_enabled ?? true);
      }
    }
  }

  return (
    <RoomClient
      roomCode={normalizedCode}
      userId={session.userId}
      username={session.username}
      socketToken={session.socketToken}
      initialSoundEnabled={soundEnabled}
      initialHapticsEnabled={hapticsEnabled}
      shouldCreate={shouldCreate}
    />
  );
}
