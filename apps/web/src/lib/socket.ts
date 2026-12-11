'use client';

import type {
  BotDifficulty,
  ClientGameState,
  GameFxEvent,
  RoomConfig,
} from '@carte52/shared';
import { io, type Socket } from 'socket.io-client';

export interface SocketAckResponse<T = unknown> {
  ok: boolean;
  roomCode?: string;
  state?: ClientGameState;
  config?: RoomConfig;
  playerId?: string;
  error?: {
    code: string;
    message: string;
  };
  data?: T;
}

export interface GameErrorPayload {
  code: string;
  message: string;
}

export type GameClientSocket = Socket;

export function getGameServerUrl(): string {
  const configured = process.env.NEXT_PUBLIC_GAME_SERVER_URL?.trim();
  if (configured && configured.length > 0) {
    return configured;
  }
  if (typeof window !== 'undefined') {
    return `${window.location.protocol}//${window.location.hostname}:4000`;
  }
  return 'http://localhost:4000';
}

export function createGameSocket(token: string): GameClientSocket {
  return io(getGameServerUrl(), {
    auth: { token },
    transports: ['websocket', 'polling'],
    autoConnect: true,
    reconnection: true,
    reconnectionAttempts: 12,
    reconnectionDelay: 800,
  });
}

export function emitWithAck<TPayload = undefined>(
  socket: GameClientSocket,
  event: string,
  payload?: TPayload,
): Promise<SocketAckResponse> {
  return new Promise((resolve) => {
    const timeout = window.setTimeout(() => {
      resolve({
        ok: false,
        error: { code: 'ACK_TIMEOUT', message: 'Délai serveur dépassé' },
      });
    }, 8000);

    const onAck = (res: SocketAckResponse) => {
      window.clearTimeout(timeout);
      resolve(res ?? { ok: true });
    };

    if (payload === undefined) {
      socket.emit(event, onAck);
    } else {
      socket.emit(event, payload, onAck);
    }
  });
}

export const gameSocketActions = {
  createRoom: (socket: GameClientSocket, config?: Partial<RoomConfig>) =>
    emitWithAck(socket, 'room:create', config ?? {}),
  joinRoom: (socket: GameClientSocket, roomCode: string) =>
    emitWithAck(socket, 'room:join', { roomCode }),
  updateConfig: (socket: GameClientSocket, config: Partial<RoomConfig>) =>
    emitWithAck(socket, 'room:update_config', config),
  addBot: (socket: GameClientSocket, difficulty: BotDifficulty) =>
    emitWithAck(socket, 'room:add_bot', { difficulty }),
  removePlayer: (socket: GameClientSocket, playerId: string) =>
    emitWithAck(socket, 'room:remove_player', { playerId }),
  inviteFriend: (socket: GameClientSocket, friendId: string) =>
    emitWithAck(socket, 'room:invite_friend', { friendId }),
  startGame: (socket: GameClientSocket) => emitWithAck(socket, 'game:start'),
  initialPeek: (socket: GameClientSocket, cardInstanceIds: string[]) =>
    emitWithAck(socket, 'game:initial_peek', { cardInstanceIds }),
  peekReady: (socket: GameClientSocket) =>
    emitWithAck(socket, 'game:peek_ready'),
  callStop: (socket: GameClientSocket) => emitWithAck(socket, 'game:call_stop'),
  draw: (
    socket: GameClientSocket,
    source: 'DECK' | 'DISCARD',
    targetCardInstanceId?: string,
  ) =>
    emitWithAck(
      socket,
      'game:draw',
      targetCardInstanceId
        ? { source, targetCardInstanceId }
        : { source },
    ),
  discardDrawn: (socket: GameClientSocket) =>
    emitWithAck(socket, 'game:discard_drawn'),
  swapDrawn: (socket: GameClientSocket, targetCardInstanceId: string) =>
    emitWithAck(socket, 'game:swap_drawn', { targetCardInstanceId }),
  coupe: (socket: GameClientSocket, cardInstanceIds: string[]) =>
    emitWithAck(socket, 'game:coupe', { cardInstanceIds }),
  kingSelect: (
    socket: GameClientSocket,
    targetPlayerId: string,
    cardInstanceId: string,
  ) =>
    emitWithAck(socket, 'game:king_select', {
      targetPlayerId,
      cardInstanceId,
    }),
  kingConfirm: (socket: GameClientSocket) =>
    emitWithAck(socket, 'game:king_confirm'),
  queenSwap: (
    socket: GameClientSocket,
    first: { playerId: string; cardInstanceId: string },
    second: { playerId: string; cardInstanceId: string },
  ) => emitWithAck(socket, 'game:queen_swap', { first, second }),
  sendReaction: (socket: GameClientSocket, emoji: string) =>
    emitWithAck(socket, 'social:reaction', { emoji }),
  nextRound: (socket: GameClientSocket) =>
    emitWithAck(socket, 'game:next_round'),
};

export type { ClientGameState, GameFxEvent };
