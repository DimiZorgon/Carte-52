import { ArrowLeft, Users } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { SiteFooter } from '@/components/layout/SiteFooter';
import { SiteHeader } from '@/components/layout/SiteHeader';
import {
  ProfileView,
  type ProfileData,
} from '@/components/social/ProfileView';
import {
  createServerSupabaseClient,
  resolveServerSession,
} from '@/lib/supabase/server';

export const metadata: Metadata = {
  title: 'Profil joueur & Préférences — Carte-52',
  description:
    'Consultez vos statistiques de jeu, votre code ami et personnalisez votre dos de carte sur Carte-52.',
  robots: {
    index: false,
    follow: false,
  },
};

export default async function ProfilePage() {
  const session = await resolveServerSession();
  if (!session) {
    redirect('/auth?next=/profile');
  }

  let profile: ProfileData = {
    id: session.userId,
    username: session.username,
    friend_code: 'STP-TEST01',
    selected_card_back: 'classic_red',
    sound_enabled: true,
    haptics_enabled: true,
    games_played: 0,
    games_won: 0,
    stops_called: 0,
    stops_succeeded: 0,
  };

  if (!session.isTestAuth) {
    const supabase = await createServerSupabaseClient();
    if (supabase) {
      const { data } = await supabase
        .from('profiles')
        .select(
          'id, username, friend_code, selected_card_back, sound_enabled, haptics_enabled, games_played, games_won, stops_called, stops_succeeded',
        )
        .eq('id', session.userId)
        .maybeSingle();

      if (data) {
        profile = data as ProfileData;
      }
    }
  }

  return (
    <div className="min-h-dvh flex flex-col bg-[#0F3122] text-[#F2EFE8]">
      <SiteHeader isAuthenticated username={profile.username} />

      <main className="flex-1 px-4 py-8">
        <div className="mx-auto max-w-3xl space-y-5">
          <nav
            aria-label="Fil d’Ariane"
            className="flex items-center justify-between text-xs"
          >
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 font-semibold text-[#D4AF37] hover:underline underline-offset-2"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              Accueil
            </Link>
            <Link
              href="/friends"
              className="inline-flex items-center gap-1.5 rounded-md bg-[#131E19] border border-[#F2EFE8]/15 px-3 py-1.5 font-semibold text-[#F2EFE8] hover:border-[#C7A243]"
            >
              <Users className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
              Mes Amis
            </Link>
          </nav>

          <ProfileView
            initialProfile={profile}
            isTestAuth={session.isTestAuth}
          />
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
