import { ArrowLeft, UserCircle } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { SiteFooter } from '@/components/layout/SiteFooter';
import { SiteHeader } from '@/components/layout/SiteHeader';
import {
  FriendsView,
  type FriendLedgerRow,
  type PendingFriendshipRow,
} from '@/components/social/FriendsView';
import {
  createServerSupabaseClient,
  resolveServerSession,
} from '@/lib/supabase/server';

export const metadata: Metadata = {
  title: 'Amis & Confrontations — Carte-52',
  description:
    'Recherchez vos amis, gérez vos invitations et consultez votre bilan en face-à-face sur Carte-52.',
  robots: {
    index: false,
    follow: false,
  },
};

export default async function FriendsPage() {
  const session = await resolveServerSession();
  if (!session) {
    redirect('/auth?next=/friends');
  }

  let friends: FriendLedgerRow[] = [];
  let pending: PendingFriendshipRow[] = [];

  if (!session.isTestAuth) {
    const supabase = await createServerSupabaseClient();
    if (supabase) {
      const [{ data: h2h }, { data: rawPending }] = await Promise.all([
        supabase.from('friend_head_to_head').select('*'),
        supabase
          .from('friendships')
          .select('id, requester_id, addressee_id, status')
          .eq('status', 'pending'),
      ]);

      if (Array.isArray(h2h)) {
        friends = h2h as FriendLedgerRow[];
      }

      if (Array.isArray(rawPending) && rawPending.length > 0) {
        const otherIds = rawPending.map((row) =>
          row.requester_id === session.userId
            ? (row.addressee_id as string)
            : (row.requester_id as string),
        );

        const { data: profiles } = await supabase
          .from('profiles')
          .select('id, username, friend_code')
          .in('id', otherIds);

        const profileMap = new Map(
          (profiles ?? []).map((p) => [
            p.id as string,
            {
              username: p.username as string,
              friend_code: p.friend_code as string,
            },
          ]),
        );

        pending = rawPending.map((row) => {
          const otherId =
            row.requester_id === session.userId
              ? (row.addressee_id as string)
              : (row.requester_id as string);
          const meta = profileMap.get(otherId);
          return {
            id: row.id as string,
            requester_id: row.requester_id as string,
            addressee_id: row.addressee_id as string,
            status: row.status as 'pending',
            other_username: meta?.username ?? 'Joueur',
            other_friend_code: meta?.friend_code ?? 'STP-??????',
          };
        });
      }
    }
  }

  return (
    <div className="min-h-dvh flex flex-col bg-[#0F3122] text-[#F2EFE8]">
      <SiteHeader isAuthenticated username={session.username} />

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
              href="/profile"
              className="inline-flex items-center gap-1.5 rounded-md bg-[#131E19] border border-[#F2EFE8]/15 px-3 py-1.5 font-semibold text-[#F2EFE8] hover:border-[#C7A243]"
            >
              <UserCircle className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
              Mon Profil
            </Link>
          </nav>

          <FriendsView
            currentUserId={session.userId}
            currentUsername={session.username}
            initialFriends={friends}
            initialPending={pending}
            isTestAuth={session.isTestAuth}
          />
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
