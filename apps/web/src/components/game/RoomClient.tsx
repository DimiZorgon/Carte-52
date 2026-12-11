'use client';

import type {
  BotDifficulty,
  ClientGameState,
  GameFxEvent,
  RoomConfig,
} from '@carte52/shared';
import { Loader2, TriangleAlert } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { SiteFooter } from '@/components/layout/SiteFooter';
import { SiteHeader } from '@/components/layout/SiteHeader';
import { gameAudio } from '@/lib/audio';
import {
  createGameSocket,
  gameSocketActions,
  type GameClientSocket,
  type GameErrorPayload,
} from '@/lib/socket';
import { GameTable } from './GameTable';
import { LobbyView } from './LobbyView';
import type { ActiveReactionBurst } from './ReactionOverlay';

interface RoomClientProps {
  roomCode: string;
  userId: string;
  username?: string | null;
  socketToken: string;
  initialSoundEnabled: boolean;
  initialHapticsEnabled: boolean;
  shouldCreate?: boolean;
}

export function RoomClient({
  roomCode,
  userId,
  username = null,
  socketToken,
  initialSoundEnabled,
  initialHapticsEnabled,
  shouldCreate = false,
}: RoomClientProps) {
  const router = useRouter();
  const socketRef = useRef<GameClientSocket | null>(null);
  const [connected, setConnected] = useState(false);
  const [gameState, setGameState] = useState<ClientGameState | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(initialSoundEnabled);
  const [lastDrawSource, setLastDrawSource] = useState<
    'DECK' | 'DISCARD' | null
  >(null);
  const [reactionBursts, setReactionBursts] = useState<ActiveReactionBurst[]>(
    [],
  );
  const [fxBanner, setFxBanner] = useState<string | null>(null);
  const [queenHighlightIds, setQueenHighlightIds] = useState<string[]>([]);

  const stateRef = useRef<ClientGameState | null>(null);
  stateRef.current = gameState;

  useEffect(() => {
    gameAudio.setPreferences({
      soundEnabled: initialSoundEnabled,
      hapticsEnabled: initialHapticsEnabled,
    });
  }, [initialSoundEnabled, initialHapticsEnabled]);

  const showTransientBanner = useCallback((msg: string, ms = 2200) => {
    setFxBanner(msg);
    window.setTimeout(() => {
      setFxBanner((prev) => (prev === msg ? null : prev));
    }, ms);
  }, []);

  useEffect(() => {
    const socket = createGameSocket(socketToken);
    socketRef.current = socket;

    const handleConnect = async () => {
      setConnected(true);
      setErrorMsg(null);

      if (shouldCreate && roomCode === 'NEW') {
        const res = await gameSocketActions.createRoom(socket);
        if (res.ok && res.roomCode) {
          if (res.state) {
            setGameState(res.state);
          }
          router.replace(`/room/${res.roomCode}`);
        } else if (res.error) {
          setErrorMsg(res.error.message);
        }
        return;
      }

      const joinRes = await gameSocketActions.joinRoom(socket, roomCode);
      if (joinRes.ok && joinRes.state) {
        setGameState(joinRes.state);
      } else if (joinRes.error) {
        setErrorMsg(joinRes.error.message);
      }
    };

    socket.on('connect', () => {
      void handleConnect();
    });

    socket.on('disconnect', () => {
      setConnected(false);
    });

    socket.on('connect_error', (err) => {
      setConnected(false);
      setErrorMsg(err.message || 'Connexion au serveur impossible');
    });

    socket.on('game:state', (nextState: ClientGameState) => {
      setGameState(nextState);
      if (nextState.phase !== 'TURN_DISCARD_DECISION') {
        setLastDrawSource(null);
      }
      if (nextState.phase === 'MATCH_END') {
        gameAudio.play('win');
      }
    });

    socket.on('game:error', (err: GameErrorPayload) => {
      setErrorMsg(err.message);
      window.setTimeout(() => {
        setErrorMsg((prev) => (prev === err.message ? null : prev));
      }, 3500);
    });

    socket.on('game:fx', (fx: GameFxEvent) => {
      const players = stateRef.current?.players ?? [];
      const findName = (id: string) =>
        players.find((p) => p.id === id)?.name ?? 'Joueur';

      switch (fx.type) {
        case 'DEAL_CARDS':
          gameAudio.play('deal');
          break;
        case 'CARD_DRAWN':
          gameAudio.play('draw');
          if (fx.playerId === userId) {
            setLastDrawSource(fx.source);
          }
          break;
        case 'CARD_SWAPPED_HAND':
          gameAudio.play('swap');
          break;
        case 'CARD_DISCARDED':
          gameAudio.play('draw');
          break;
        case 'COUPE_SUCCESS':
          gameAudio.play('coupe-ok');
          showTransientBanner(`Coupe réussie par ${findName(fx.playerId)}`);
          break;
        case 'COUPE_FAIL':
          gameAudio.play('coupe-fail');
          showTransientBanner(
            `Coupe ratée (${findName(fx.playerId)}) : +1 carte`,
          );
          break;
        case 'KING_THINKING':
          gameAudio.play('power');
          break;
        case 'QUEEN_SWAP': {
          gameAudio.play('power');
          const ids = [fx.first.cardInstanceId, fx.second.cardInstanceId];
          setQueenHighlightIds(ids);
          showTransientBanner(
            `${findName(fx.playerId)} échange 2 cartes`,
          );
          window.setTimeout(() => {
            setQueenHighlightIds([]);
          }, 1500);
          break;
        }
        case 'JACK_EXTRA_TURN':
          gameAudio.play('power');
          showTransientBanner(
            `Valet : +1 tour pour ${findName(fx.playerId)}`,
          );
          break;
        case 'STOP_ANNOUNCED':
          gameAudio.play('stop');
          showTransientBanner(`${findName(fx.stopperId)} a annoncé Marmotte !`, 3200);
          break;
        case 'DECK_RESHUFFLED':
          gameAudio.play('deal');
          showTransientBanner('Défausse remélangée dans la pioche');
          break;
        case 'REACTION_BURST': {
          const burst: ActiveReactionBurst = {
            id: `${fx.playerId}-${fx.timestamp}-${Math.random()}`,
            playerId: fx.playerId,
            playerName: findName(fx.playerId),
            emoji: fx.emoji,
            timestamp: fx.timestamp,
          };
          setReactionBursts((prev) => [...prev.slice(-4), burst]);
          window.setTimeout(() => {
            setReactionBursts((prev) => prev.filter((b) => b.id !== burst.id));
          }, 2400);
          break;
        }
      }
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [roomCode, shouldCreate, socketToken, userId, router, showTransientBanner]);

  const handleToggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    gameAudio.setPreferences({ soundEnabled: next });
  };

  const withSocket = async (
    fn: (socket: GameClientSocket) => Promise<{ ok: boolean; error?: GameErrorPayload }>,
  ) => {
    const sock = socketRef.current;
    if (!sock) {
      return false;
    }
    const res = await fn(sock);
    if (!res.ok && res.error) {
      setErrorMsg(res.error.message);
    }
    return res.ok;
  };

  if (!gameState) {
    return (
      <div className="min-h-dvh flex flex-col bg-[#0F3122] text-[#F2EFE8]">
        <SiteHeader isAuthenticated username={username} />

        <main className="flex-1 flex flex-col items-center justify-center p-6">
          <div className="max-w-sm w-full rounded-xl bg-[#131E19] border border-[#C7A243]/40 p-6 text-center space-y-4">
            {errorMsg ? (
              <>
                <TriangleAlert
                  className="w-10 h-10 text-[#F2B8B5] mx-auto"
                  aria-hidden="true"
                />
                <h1 className="font-serif text-xl font-bold text-[#F2EFE8]">
                  Salon indisponible
                </h1>
                <p className="text-sm text-[#B7C4BC]" role="alert">
                  {errorMsg}
                </p>
                <button
                  type="button"
                  onClick={() => router.push('/')}
                  className="w-full rounded-md bg-[#D4AF37] hover:bg-[#C7A243] px-4 py-2.5 text-sm font-bold text-[#0B1410] cursor-pointer"
                >
                  Retour à l’accueil
                </button>
              </>
            ) : (
              <>
                <Loader2
                  className="w-9 h-9 text-[#D4AF37] animate-spin mx-auto"
                  aria-hidden="true"
                />
                <p className="text-sm font-medium text-[#F2EFE8]" role="status">
                  Connexion au salon <span className="font-mono text-[#D4AF37]">{roomCode}</span>...
                </p>
              </>
            )}
          </div>
        </main>

        <SiteFooter />
      </div>
    );
  }

  return (
    <>
      {errorMsg ? (
        <div
          role="alert"
          className="fixed top-3 left-1/2 -translate-x-1/2 z-[60] rounded-lg bg-[#B82D2D] border border-[#F2B8B5]/40 px-4 py-2 text-xs font-semibold text-[#FAF8F3]"
        >
          {errorMsg}
        </div>
      ) : null}

      {gameState.phase === 'LOBBY' ? (
        <LobbyView
          state={gameState}
          localUserId={userId}
          username={username}
          onUpdateConfig={(cfg: Partial<RoomConfig>) =>
            void withSocket((s) => gameSocketActions.updateConfig(s, cfg))
          }
          onAddBot={(diff: BotDifficulty) =>
            void withSocket((s) => gameSocketActions.addBot(s, diff))
          }
          onRemovePlayer={(playerId: string) =>
            void withSocket((s) => gameSocketActions.removePlayer(s, playerId))
          }
          onInviteFriend={(friendId: string) =>
            withSocket((s) => gameSocketActions.inviteFriend(s, friendId))
          }
          onStartGame={() =>
            void withSocket((s) => gameSocketActions.startGame(s))
          }
        />
      ) : (
        <GameTable
          state={gameState}
          localUserId={userId}
          connected={connected}
          soundEnabled={soundEnabled}
          lastDrawSource={lastDrawSource}
          reactionBursts={reactionBursts}
          fxBanner={fxBanner}
          queenHighlightIds={queenHighlightIds}
          onToggleSound={handleToggleSound}
          onInitialPeek={(ids) =>
            void withSocket((s) => gameSocketActions.initialPeek(s, ids))
          }
          onPeekReady={() =>
            void withSocket((s) => gameSocketActions.peekReady(s))
          }
          onCallStop={() =>
            void withSocket((s) => gameSocketActions.callStop(s))
          }
          onDraw={(source, targetId) =>
            void withSocket((s) => gameSocketActions.draw(s, source, targetId))
          }
          onDiscardDrawn={() =>
            void withSocket((s) => gameSocketActions.discardDrawn(s))
          }
          onSwapDrawn={(targetId) =>
            void withSocket((s) => gameSocketActions.swapDrawn(s, targetId))
          }
          onCoupe={(ids) =>
            void withSocket((s) => gameSocketActions.coupe(s, ids))
          }
          onKingSelect={(targetPlayerId, cardInstanceId) =>
            void withSocket((s) =>
              gameSocketActions.kingSelect(s, targetPlayerId, cardInstanceId),
            )
          }
          onKingConfirm={() =>
            void withSocket((s) => gameSocketActions.kingConfirm(s))
          }
          onQueenSwap={(first, second) =>
            void withSocket((s) => gameSocketActions.queenSwap(s, first, second))
          }
          onSendReaction={(emoji) =>
            void withSocket((s) => gameSocketActions.sendReaction(s, emoji))
          }
          onNextRound={() =>
            void withSocket((s) => gameSocketActions.nextRound(s))
          }
          onReturnLobby={() => router.push('/')}
        />
      )}
    </>
  );
}
