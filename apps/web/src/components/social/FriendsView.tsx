'use client';

import { Ban, Check, Search, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { createClient, getSupabasePublicEnv } from '@/lib/supabase/client';
import {
  HONEYPOT_FIELD_NAME,
  isHoneypotTriggered,
  validateFriendSearchQuery,
} from '@/lib/validation';

export interface FriendLedgerRow {
  friend_id: string;
  username: string;
  avatar_url: string | null;
  friend_code: string;
  matches_played: number;
  my_wins: number;
  friend_wins: number;
  last_played_at: string | null;
}

export interface PendingFriendshipRow {
  id: string;
  requester_id: string;
  addressee_id: string;
  status: 'pending' | 'accepted' | 'blocked';
  other_username: string;
  other_friend_code: string;
}

interface SearchResultProfile {
  id: string;
  username: string;
  friend_code: string;
}

interface FriendsViewProps {
  currentUserId: string;
  currentUsername: string;
  initialFriends: FriendLedgerRow[];
  initialPending: PendingFriendshipRow[];
  isTestAuth: boolean;
}

export function FriendsView({
  currentUserId,
  currentUsername,
  initialFriends,
  initialPending,
  isTestAuth,
}: FriendsViewProps) {
  const [friends, setFriends] = useState<FriendLedgerRow[]>(initialFriends);
  const [pending, setPending] =
    useState<PendingFriendshipRow[]>(initialPending);
  const [query, setQuery] = useState('');
  const [website, setWebsite] = useState('');
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<SearchResultProfile[]>([]);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSearch = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);

    if (isHoneypotTriggered(website)) {
      setErrorMsg('Requête rejetée.');
      return;
    }

    const queryCheck = validateFriendSearchQuery(query);
    if (!queryCheck.ok) {
      setResults([]);
      setErrorMsg(queryCheck.error);
      return;
    }

    if (isTestAuth || !getSupabasePublicEnv()) {
      setResults([]);
      setStatusMsg('Recherche désactivée en mode test local.');
      return;
    }

    const q = queryCheck.value;
    setSearching(true);

    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from('profiles')
        .select('id, username, friend_code')
        .neq('id', currentUserId)
        .or(`username.ilike.%${q}%,friend_code.ilike.%${q}%`)
        .limit(10);

      if (error) {
        setErrorMsg(error.message);
      } else {
        setResults((data ?? []) as SearchResultProfile[]);
        if (!data || data.length === 0) {
          setStatusMsg('Aucun joueur trouvé.');
        }
      }
    } finally {
      setSearching(false);
    }
  };

  const handleSendRequest = async (target: SearchResultProfile) => {
    if (isTestAuth || !getSupabasePublicEnv()) {
      return;
    }
    setErrorMsg(null);
    const supabase = createClient();
    const { data, error } = await supabase
      .from('friendships')
      .insert({
        requester_id: currentUserId,
        addressee_id: target.id,
        status: 'pending',
      })
      .select('id')
      .single();

    if (error) {
      setErrorMsg(
        error.code === '23505'
          ? 'Une relation existe déjà avec ce joueur.'
          : error.message,
      );
      return;
    }

    setPending((prev) => [
      ...prev,
      {
        id: data.id as string,
        requester_id: currentUserId,
        addressee_id: target.id,
        status: 'pending',
        other_username: target.username,
        other_friend_code: target.friend_code,
      },
    ]);
    setStatusMsg(`Demande envoyée à ${target.username}.`);

    void fetch('/api/push/notify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        recipientId: target.id,
        title: 'Demande d’ami Carte-52',
        body: `${currentUsername} souhaite vous ajouter en ami.`,
        url: '/friends',
      }),
    }).catch(() => {});
  };

  const handleAccept = async (row: PendingFriendshipRow) => {
    const supabase = createClient();
    const { error } = await supabase
      .from('friendships')
      .update({ status: 'accepted' })
      .eq('id', row.id);

    if (error) {
      setErrorMsg(error.message);
      return;
    }

    setPending((prev) => prev.filter((p) => p.id !== row.id));
    setFriends((prev) => [
      ...prev,
      {
        friend_id: row.requester_id,
        username: row.other_username,
        avatar_url: null,
        friend_code: row.other_friend_code,
        matches_played: 0,
        my_wins: 0,
        friend_wins: 0,
        last_played_at: null,
      },
    ]);
  };

  const handleDeclineOrRemove = async (friendshipId: string) => {
    const supabase = createClient();
    const { error } = await supabase
      .from('friendships')
      .delete()
      .eq('id', friendshipId);

    if (error) {
      setErrorMsg(error.message);
      return;
    }
    setPending((prev) => prev.filter((p) => p.id !== friendshipId));
  };

  const handleBlock = async (friendshipId: string) => {
    const supabase = createClient();
    const { error } = await supabase
      .from('friendships')
      .update({ status: 'blocked' })
      .eq('id', friendshipId);

    if (error) {
      setErrorMsg(error.message);
      return;
    }
    setPending((prev) => prev.filter((p) => p.id !== friendshipId));
  };

  const incoming = pending.filter((p) => p.addressee_id === currentUserId);
  const outgoing = pending.filter((p) => p.requester_id === currentUserId);

  return (
    <div className="space-y-6">
      <section className="rounded-xl bg-[#131E19] border border-[#C7A243]/40 p-5 space-y-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-[#D4AF37] font-semibold">
            Social &amp; Confrontations
          </p>
          <h1 className="font-serif text-2xl font-bold text-[#F2EFE8] mt-0.5">
            Mes Amis
          </h1>
        </div>

        <form onSubmit={(e) => void handleSearch(e)} noValidate className="flex gap-2">
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              left: '-9999px',
              width: '1px',
              height: '1px',
              overflow: 'hidden',
              opacity: 0,
              pointerEvents: 'none',
            }}
          >
            <label htmlFor="friends-website">Site web</label>
            <input
              id="friends-website"
              type="text"
              name={HONEYPOT_FIELD_NAME}
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
              tabIndex={-1}
              autoComplete="off"
            />
          </div>

          <div className="relative flex-1">
            <Search
              className="w-4 h-4 text-[#B7C4BC] absolute left-3.5 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              maxLength={32}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Pseudo ou code joueur..."
              aria-label="Rechercher un joueur"
              className="w-full rounded-md bg-[#0B1410] border border-[#F2EFE8]/15 pl-10 pr-3.5 py-2.5 text-sm text-[#F2EFE8] placeholder:text-[#B7C4BC] focus:border-[#D4AF37] focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={searching}
            className="rounded-md bg-[#D4AF37] hover:bg-[#C7A243] disabled:opacity-50 px-4 py-2.5 text-sm font-bold text-[#0B1410] cursor-pointer"
          >
            Chercher
          </button>
        </form>

        {errorMsg ? (
          <p
            role="alert"
            className="rounded-lg bg-[#B82D2D]/20 border border-[#F2B8B5]/45 px-3 py-2 text-xs font-medium text-[#F2B8B5]"
          >
            {errorMsg}
          </p>
        ) : null}
        {statusMsg ? (
          <p
            role="status"
            className="rounded-lg bg-[#143D2B] border border-[#C7A243]/45 px-3 py-2 text-xs font-medium text-[#F2EFE8]"
          >
            {statusMsg}
          </p>
        ) : null}

        {results.length > 0 ? (
          <ul className="space-y-2 pt-2 border-t border-[#F2EFE8]/12">
            {results.map((r) => (
              <li
                key={r.id}
                className="flex items-center justify-between rounded-lg bg-[#0B1410] border border-[#F2EFE8]/12 px-3.5 py-2.5"
              >
                <div>
                  <p className="text-sm font-semibold text-[#F2EFE8]">
                    {r.username}
                  </p>
                  <p className="text-xs font-mono text-[#B7C4BC]">
                    {r.friend_code}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleSendRequest(r)}
                  className="rounded-md bg-[#D4AF37] hover:bg-[#C7A243] px-3 py-1.5 text-xs font-bold text-[#0B1410] cursor-pointer"
                >
                  Ajouter
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      {incoming.length > 0 ? (
        <section className="rounded-xl bg-[#131E19] border border-[#F2EFE8]/12 p-5 space-y-3">
          <h2 className="font-serif text-base font-bold text-[#D4AF37]">
            Demandes reçues ({incoming.length})
          </h2>
          <ul className="space-y-2">
            {incoming.map((req) => (
              <li
                key={req.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#0B1410] border border-[#F2EFE8]/12 px-3.5 py-2.5"
              >
                <div>
                  <p className="text-sm font-semibold text-[#F2EFE8]">
                    {req.other_username}
                  </p>
                  <p className="text-xs font-mono text-[#B7C4BC]">
                    {req.other_friend_code}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleAccept(req)}
                    className="inline-flex items-center gap-1 rounded-md bg-[#D4AF37] hover:bg-[#C7A243] px-3 py-1.5 text-xs font-bold text-[#0B1410] cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    Accepter
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeclineOrRemove(req.id)}
                    className="inline-flex items-center gap-1 rounded-md bg-[#131E19] border border-[#F2EFE8]/15 hover:border-[#C7A243] px-2.5 py-1.5 text-xs font-medium text-[#F2EFE8] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                    Refuser
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleBlock(req.id)}
                    aria-label={`Bloquer ${req.other_username}`}
                    className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-md border border-[#F2B8B5]/35 bg-[#B82D2D]/20 hover:bg-[#B82D2D] text-[#F2B8B5] hover:text-[#FAF8F3] transition-colors cursor-pointer"
                  >
                    <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {outgoing.length > 0 ? (
        <section className="rounded-xl bg-[#131E19] border border-[#F2EFE8]/12 p-5 space-y-3">
          <h2 className="font-serif text-base font-bold text-[#F2EFE8]">
            Demandes envoyées ({outgoing.length})
          </h2>
          <ul className="space-y-2">
            {outgoing.map((req) => (
              <li
                key={req.id}
                className="flex items-center justify-between rounded-lg bg-[#0B1410] border border-[#F2EFE8]/12 px-3.5 py-2.5"
              >
                <span className="text-sm text-[#F2EFE8]">
                  {req.other_username}{' '}
                  <span className="text-xs font-mono text-[#B7C4BC]">
                    ({req.other_friend_code})
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => void handleDeclineOrRemove(req.id)}
                  className="text-xs font-semibold text-[#F2B8B5] hover:underline cursor-pointer"
                >
                  Annuler
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="rounded-xl bg-[#131E19] border border-[#F2EFE8]/12 p-5 space-y-3">
        <h2 className="font-serif text-lg font-bold text-[#F2EFE8] pb-2 border-b border-[#F2EFE8]/12">
          Amis &amp; Face-à-face
        </h2>

        {friends.length === 0 ? (
          <p
            role="status"
            className="text-sm text-[#B7C4BC] py-4 text-center"
          >
            Aucun ami enregistré pour l’instant.
          </p>
        ) : (
          <ul className="space-y-2.5">
            {friends.map((friend) => (
              <li
                key={friend.friend_id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-[#0B1410] border border-[#F2EFE8]/12 p-3.5"
              >
                <div>
                  <p className="font-semibold text-[#F2EFE8]">{friend.username}</p>
                  <p className="text-xs font-mono text-[#B7C4BC]">
                    {friend.friend_code}
                  </p>
                </div>

                <div className="flex items-center gap-3 text-xs tabular-nums font-mono">
                  <span className="inline-flex items-center gap-2 rounded-md bg-[#143D2B] border border-[#C7A243]/50 px-3 py-1.5 text-[#F2EFE8]">
                    <span>
                      <strong className="text-[#D4AF37]">
                        {friend.my_wins}
                      </strong>{' '}
                      –{' '}
                      <strong className="text-[#F2B8B5]">
                        {friend.friend_wins}
                      </strong>
                    </span>
                    <span className="text-[#B7C4BC]">
                      ({friend.matches_played})
                    </span>
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
