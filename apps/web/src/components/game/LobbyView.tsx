'use client';

import {
  ALLOWED_TARGET_SCORES,
  ALLOWED_TURN_TIMEOUTS,
  MAX_HAND_SIZE,
  MAX_PLAYERS,
  MIN_HAND_SIZE,
  MIN_PLAYERS,
  type BotDifficulty,
  type ClientGameState,
  type RoomConfig,
} from '@carte52/shared';
import { Check, Copy, Play, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { SiteFooter } from '@/components/layout/SiteFooter';
import { SiteHeader } from '@/components/layout/SiteHeader';
import { createClient, getSupabasePublicEnv } from '@/lib/supabase/client';

interface FriendOption {
  id: string;
  username: string;
  friend_code: string;
}

interface LobbyViewProps {
  state: ClientGameState;
  localUserId: string;
  username?: string | null;
  onUpdateConfig: (partial: Partial<RoomConfig>) => void;
  onAddBot: (difficulty: BotDifficulty) => void;
  onRemovePlayer: (playerId: string) => void;
  onInviteFriend: (friendId: string) => Promise<boolean>;
  onStartGame: () => void;
}

export function LobbyView({
  state,
  localUserId,
  username = null,
  onUpdateConfig,
  onAddBot,
  onRemovePlayer,
  onInviteFriend,
  onStartGame,
}: LobbyViewProps) {
  const [copied, setCopied] = useState(false);
  const [friends, setFriends] = useState<FriendOption[]>([]);
  const [invitedIds, setInvitedIds] = useState<Record<string, boolean>>({});
  const isHost = state.hostId === localUserId;
  const canStart =
    isHost &&
    state.players.length >= MIN_PLAYERS &&
    state.players.length <= state.config.maxPlayers;

  useEffect(() => {
    const env = getSupabasePublicEnv();
    if (!env) {
      return;
    }
    let cancelled = false;
    const supabase = createClient();

    void (async () => {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!user || cancelled) {
          return;
        }
        const { data } = await supabase
          .from('friend_head_to_head')
          .select('friend_id, username, friend_code');

        if (!cancelled && Array.isArray(data)) {
          setFriends(
            data.map((row) => ({
              id: row.friend_id as string,
              username: row.username as string,
              friend_code: row.friend_code as string,
            })),
          );
        }
      } catch {
        // Test auth or unconfigured Supabase session
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(state.roomCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleInvite = async (friendId: string) => {
    const ok = await onInviteFriend(friendId);
    if (ok) {
      setInvitedIds((prev) => ({ ...prev, [friendId]: true }));
    }
  };

  return (
    <div className="min-h-dvh flex flex-col bg-[#0F3122] text-[#F2EFE8]">
      <SiteHeader isAuthenticated username={username} />

      <main className="flex-1 px-4 py-8">
        <div className="mx-auto max-w-4xl space-y-6">
          <section
            aria-label="Informations du salon"
            className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-[#131E19] border border-[#C7A243]/40 p-5"
          >
            <div>
              <p className="text-xs uppercase tracking-widest text-[#D4AF37] font-semibold">
                Salon Privé — Marmotte
              </p>
              <div className="flex items-center gap-3 mt-1">
                <h1
                  className="text-2xl md:text-3xl font-bold tracking-widest text-[#F2EFE8] font-mono"
                  data-testid="room-code-display"
                >
                  {state.roomCode}
                </h1>
                <button
                  type="button"
                  onClick={() => void handleCopyCode()}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#F2EFE8]/15 bg-[#0B1410] hover:border-[#C7A243] px-3 py-1.5 text-xs font-semibold text-[#F2EFE8] cursor-pointer"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
                      Copié
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
                      Copier
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <span className="rounded-md bg-[#0B1410] border border-[#F2EFE8]/15 px-3 py-2 text-xs font-semibold text-[#F2EFE8] tabular-nums">
                {state.players.length} / {state.config.maxPlayers} joueurs
              </span>

              {isHost ? (
                <button
                  type="button"
                  disabled={!canStart}
                  onClick={onStartGame}
                  data-testid="start-game-btn"
                  className="inline-flex items-center gap-2 rounded-md bg-[#D4AF37] hover:bg-[#C7A243] disabled:opacity-45 disabled:cursor-not-allowed px-5 py-2.5 text-sm font-bold text-[#0B1410] cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                  Démarrer
                </button>
              ) : (
                <span className="text-xs text-[#B7C4BC] italic">
                  En attente de l’hôte...
                </span>
              )}
            </div>
          </section>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Players & Bots */}
            <section className="rounded-xl bg-[#131E19] border border-[#F2EFE8]/12 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#F2EFE8]/12">
                <h2 className="font-serif text-lg font-bold text-[#F2EFE8]">
                  Joueurs à table
                </h2>
                {isHost && state.players.length < state.config.maxPlayers ? (
                  <div className="flex items-center gap-1.5">
                    {(['EASY', 'MEDIUM', 'HARD'] as const).map((diff) => (
                      <button
                        key={diff}
                        type="button"
                        onClick={() => onAddBot(diff)}
                        data-testid={`add-bot-${diff.toLowerCase()}`}
                        className="rounded-md bg-[#143D2B] hover:border-[#D4AF37] border border-[#C7A243]/50 px-2.5 py-1.5 text-xs font-semibold text-[#F2EFE8] cursor-pointer"
                      >
                        {diff === 'EASY'
                          ? '+ Bot Facile'
                          : diff === 'MEDIUM'
                            ? '+ Moyen'
                            : '+ Difficile'}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>

              <ul className="space-y-2">
                {state.players.map((p) => (
                  <li
                    key={p.id}
                    className="flex items-center justify-between rounded-lg bg-[#0B1410] border border-[#F2EFE8]/12 px-3.5 py-2.5"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="w-7 h-7 rounded-full bg-[#143D2B] border border-[#C7A243]/50 flex items-center justify-center text-[11px] font-bold text-[#D4AF37]">
                        {p.isBot ? 'BOT' : p.name.slice(0, 2).toUpperCase()}
                      </span>
                      <div>
                        <div className="flex items-center gap-1.5 text-sm font-semibold text-[#F2EFE8]">
                          <span>{p.name}</span>
                          {p.id === state.hostId ? (
                            <span className="rounded bg-[#D4AF37]/20 border border-[#C7A243]/50 px-1.5 py-0.5 text-[10px] font-medium text-[#D4AF37]">
                              Hôte
                            </span>
                          ) : null}
                          {p.id === localUserId ? (
                            <span className="text-[11px] font-medium text-[#B7C4BC]">
                              (Vous)
                            </span>
                          ) : null}
                        </div>
                        <p className="text-[11px] text-[#B7C4BC]">
                          Siège #{p.seatIndex + 1}
                          {p.isBot && p.botDifficulty ? ` · ${p.botDifficulty}` : ''}
                        </p>
                      </div>
                    </div>

                    {isHost && p.id !== localUserId ? (
                      <button
                        type="button"
                        onClick={() => onRemovePlayer(p.id)}
                        aria-label={`Retirer ${p.name}`}
                        className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-md border border-[#F2B8B5]/35 bg-[#B82D2D]/20 hover:bg-[#B82D2D] text-[#F2B8B5] hover:text-[#FAF8F3] transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    ) : null}
                  </li>
                ))}
              </ul>

              {friends.length > 0 && isHost ? (
                <div className="pt-3 border-t border-[#F2EFE8]/12 space-y-2">
                  <h3 className="text-xs uppercase tracking-wider text-[#D4AF37] font-semibold">
                    Inviter un ami
                  </h3>
                  <div className="space-y-1.5 max-h-40 overflow-y-auto">
                    {friends.map((friend) => (
                      <div
                        key={friend.id}
                        className="flex items-center justify-between rounded-lg bg-[#0B1410] border border-[#F2EFE8]/12 px-3 py-2 text-xs"
                      >
                        <span>
                          <strong className="text-[#F2EFE8]">{friend.username}</strong>{' '}
                          <span className="font-mono text-[#B7C4BC]">
                            {friend.friend_code}
                          </span>
                        </span>
                        <button
                          type="button"
                          disabled={Boolean(invitedIds[friend.id])}
                          onClick={() => void handleInvite(friend.id)}
                          className="rounded-md bg-[#143D2B] hover:border-[#D4AF37] border border-[#C7A243]/50 px-2.5 py-1 font-semibold text-[#F2EFE8] disabled:opacity-50 cursor-pointer"
                        >
                          {invitedIds[friend.id] ? 'Invité' : 'Inviter'}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </section>

            {/* Room Configuration */}
            <section className="rounded-xl bg-[#131E19] border border-[#F2EFE8]/12 p-5 space-y-4">
              <h2 className="font-serif text-lg font-bold text-[#F2EFE8] pb-3 border-b border-[#F2EFE8]/12">
                Paramètres de table
              </h2>

              <div className="space-y-3.5 text-sm">
                <fieldset>
                  <legend className="block text-xs font-medium text-[#B7C4BC] mb-1.5">
                    Mode
                  </legend>
                  <div className="grid grid-cols-2 gap-2">
                    {(['TARGET_SCORE', 'SINGLE_ROUND'] as const).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        disabled={!isHost}
                        onClick={() => onUpdateConfig({ mode })}
                        className={`rounded-lg px-3 py-2 text-xs font-semibold border transition-colors cursor-pointer ${
                          state.config.mode === mode
                            ? 'bg-[#D4AF37] text-[#0B1410] border-[#D4AF37]'
                            : 'bg-[#0B1410] text-[#F2EFE8] border-[#F2EFE8]/15 hover:border-[#C7A243]'
                        } disabled:opacity-60 disabled:cursor-not-allowed`}
                      >
                        {mode === 'TARGET_SCORE' ? 'Score cible' : 'Manche unique'}
                      </button>
                    ))}
                  </div>
                </fieldset>

                {state.config.mode === 'TARGET_SCORE' ? (
                  <fieldset>
                    <legend className="block text-xs font-medium text-[#B7C4BC] mb-1.5">
                      Score limite
                    </legend>
                    <div className="grid grid-cols-3 gap-2">
                      {ALLOWED_TARGET_SCORES.map((score) => (
                        <button
                          key={score}
                          type="button"
                          disabled={!isHost}
                          onClick={() => onUpdateConfig({ targetScore: score })}
                          className={`rounded-lg px-3 py-2 text-xs font-semibold border transition-colors cursor-pointer ${
                            state.config.targetScore === score
                              ? 'bg-[#D4AF37] text-[#0B1410] border-[#D4AF37]'
                              : 'bg-[#0B1410] text-[#F2EFE8] border-[#F2EFE8]/15 hover:border-[#C7A243]'
                          } disabled:opacity-60 disabled:cursor-not-allowed`}
                        >
                          {score} pts
                        </button>
                      ))}
                    </div>
                  </fieldset>
                ) : null}

                <fieldset>
                  <legend className="block text-xs font-medium text-[#B7C4BC] mb-1.5">
                    Cartes par joueur ({state.config.initialHandSize})
                  </legend>
                  <div className="grid grid-cols-4 gap-2">
                    {Array.from(
                      { length: MAX_HAND_SIZE - MIN_HAND_SIZE + 1 },
                      (_, i) => MIN_HAND_SIZE + i,
                    ).map((count) => (
                      <button
                        key={count}
                        type="button"
                        disabled={!isHost}
                        onClick={() => onUpdateConfig({ initialHandSize: count })}
                        className={`rounded-lg px-3 py-2 text-xs font-semibold border transition-colors cursor-pointer ${
                          state.config.initialHandSize === count
                            ? 'bg-[#D4AF37] text-[#0B1410] border-[#D4AF37]'
                            : 'bg-[#0B1410] text-[#F2EFE8] border-[#F2EFE8]/15 hover:border-[#C7A243]'
                        } disabled:opacity-60 disabled:cursor-not-allowed`}
                      >
                        {count} cartes
                      </button>
                    ))}
                  </div>
                </fieldset>

                <fieldset>
                  <legend className="block text-xs font-medium text-[#B7C4BC] mb-1.5">
                    Joueurs maximum ({state.config.maxPlayers})
                  </legend>
                  <div className="grid grid-cols-7 gap-1.5">
                    {Array.from(
                      { length: MAX_PLAYERS - MIN_PLAYERS + 1 },
                      (_, i) => MIN_PLAYERS + i,
                    ).map((maxP) => (
                      <button
                        key={maxP}
                        type="button"
                        disabled={!isHost || maxP < state.players.length}
                        onClick={() => onUpdateConfig({ maxPlayers: maxP })}
                        className={`rounded-md py-1.5 text-xs font-mono font-semibold border transition-colors cursor-pointer ${
                          state.config.maxPlayers === maxP
                            ? 'bg-[#D4AF37] text-[#0B1410] border-[#D4AF37]'
                            : 'bg-[#0B1410] text-[#F2EFE8] border-[#F2EFE8]/15 hover:border-[#C7A243]'
                        } disabled:opacity-40 disabled:cursor-not-allowed`}
                      >
                        {maxP}
                      </button>
                    ))}
                  </div>
                </fieldset>

                <fieldset>
                  <legend className="block text-xs font-medium text-[#B7C4BC] mb-1.5">
                    Timer par tour
                  </legend>
                  <div className="grid grid-cols-5 gap-1.5">
                    {ALLOWED_TURN_TIMEOUTS.map((sec) => (
                      <button
                        key={String(sec)}
                        type="button"
                        disabled={!isHost}
                        onClick={() => onUpdateConfig({ turnTimeoutSec: sec })}
                        className={`rounded-md py-1.5 text-xs font-mono font-semibold border transition-colors cursor-pointer ${
                          state.config.turnTimeoutSec === sec
                            ? 'bg-[#D4AF37] text-[#0B1410] border-[#D4AF37]'
                            : 'bg-[#0B1410] text-[#F2EFE8] border-[#F2EFE8]/15 hover:border-[#C7A243]'
                        } disabled:opacity-60 disabled:cursor-not-allowed`}
                      >
                        {sec === null ? '∞' : `${sec}s`}
                      </button>
                    ))}
                  </div>
                </fieldset>
              </div>
            </section>
          </div>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
