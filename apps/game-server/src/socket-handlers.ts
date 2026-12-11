import {
  ALLOWED_REACTION_EMOJIS,
  FEATURE_FLAGS,
  REACTION_RATE_LIMIT_MS,
  type BotDifficulty,
  type GameFxEvent,
  type RoomConfig,
  type ServerGameState,
} from '@carte52/shared';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Server, Socket } from 'socket.io';
import type { ServerEnv } from './env.js';
import { GameEngineError } from './game-engine.js';
import { sendInvitePushNotification } from './push.js';
import type { RoomManager, RoomRecord } from './room-manager.js';
import { sanitizeStateForPlayer } from './sanitizer.js';
import type { AuthenticatedUser, UserProfile } from './supabase.js';

export interface SocketData {
  userId: string;
  profile: UserProfile;
}

export type GameSocket = Socket<
  Record<string, (...args: unknown[]) => void>,
  Record<string, (...args: unknown[]) => void>,
  Record<string, never>,
  SocketData
>;

export type GameIoServer = Server<
  Record<string, (...args: unknown[]) => void>,
  Record<string, (...args: unknown[]) => void>,
  Record<string, never>,
  SocketData
>;

type AckFn = (response: unknown) => void;

function extractAck(arg1: unknown, arg2?: unknown): AckFn | undefined {
  if (typeof arg1 === 'function') {
    return arg1 as AckFn;
  }
  if (typeof arg2 === 'function') {
    return arg2 as AckFn;
  }
  return undefined;
}

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

export function broadcastSanitizedState(
  io: GameIoServer,
  roomCode: string,
  state: ServerGameState,
): void {
  const socketIds = io.sockets.adapter.rooms.get(roomCode);
  if (!socketIds) {
    return;
  }
  const now = Date.now();
  for (const sid of socketIds) {
    const sock = io.sockets.sockets.get(sid);
    if (sock && sock.data?.userId) {
      sock.emit('game:state', sanitizeStateForPlayer(state, sock.data.userId, now));
    }
  }
}

export function broadcastFx(
  io: GameIoServer,
  roomCode: string,
  fx: GameFxEvent,
): void {
  io.to(roomCode).emit('game:fx', fx);
}

function emitError(
  socket: GameSocket,
  ack: AckFn | undefined,
  code: string,
  message: string,
): void {
  const errorPayload = { code, message };
  socket.emit('game:error', errorPayload);
  ack?.({ ok: false, error: errorPayload });
}

function handleActionError(
  socket: GameSocket,
  ack: AckFn | undefined,
  err: unknown,
): void {
  if (err instanceof GameEngineError) {
    emitError(socket, ack, err.code, err.message);
    return;
  }
  console.error('[socket] Unexpected handler error:', err);
  emitError(socket, ack, 'INTERNAL_ERROR', 'Erreur interne du serveur');
}

function requireUserRoom(roomManager: RoomManager, userId: string): RoomRecord {
  const room = roomManager.getRoomForUser(userId);
  if (!room) {
    throw new GameEngineError(
      'NOT_IN_ROOM',
      'Vous n’êtes actuellement dans aucun salon',
    );
  }
  return room;
}

function countActiveSocketsForUser(io: GameIoServer, userId: string): number {
  let count = 0;
  for (const sock of io.sockets.sockets.values()) {
    if (sock.data?.userId === userId) {
      count += 1;
    }
  }
  return count;
}

export interface RegisterSocketHandlersDeps {
  roomManager: RoomManager;
  env: ServerEnv;
  supabaseAdmin: SupabaseClient | null;
}

export function registerSocketHandlers(
  io: GameIoServer,
  deps: RegisterSocketHandlersDeps,
): void {
  const { roomManager, env, supabaseAdmin } = deps;
  const lastReactionAt = new Map<string, number>();

  // V2 architectural hook: chat namespace is strictly disabled in V1
  if (FEATURE_FLAGS.CHAT_NAMESPACE_ENABLED) {
    const chatNs = io.of('/chat');
    chatNs.on('connection', (sock) => {
      sock.disconnect(true);
    });
  }

  io.on('connection', (socket: GameSocket) => {
    const userId = socket.data.userId;
    const profile = socket.data.profile;
    const authUser: AuthenticatedUser = { userId, profile };

    // Auto-rejoin socket to room on reconnect if user belongs to a room
    const existingRoom = roomManager.getRoomForUser(userId);
    if (existingRoom) {
      void socket.join(existingRoom.roomCode);
      const player = existingRoom.engine.state.players.find(
        (p) => p.id === userId || p.originalHumanId === userId,
      );
      if (player && (!player.isConnected || player.isBot)) {
        existingRoom.engine.reclaimPlayer(userId, {
          name: profile.username,
          avatarUrl: profile.avatarUrl,
          cardBack: profile.cardBack,
        });
      } else {
        socket.emit(
          'game:state',
          sanitizeStateForPlayer(existingRoom.engine.state, userId),
        );
      }
    }

    socket.on('room:create', (payload: unknown, ackArg?: unknown) => {
      const ack = extractAck(payload, ackArg);
      try {
        const configPartial = isObjectRecord(payload)
          ? (payload as Partial<RoomConfig>)
          : undefined;
        const prevRoom = roomManager.getRoomForUser(userId);
        const room = roomManager.createRoom(authUser, configPartial);
        if (prevRoom && prevRoom.roomCode !== room.roomCode) {
          void socket.leave(prevRoom.roomCode);
        }
        void socket.join(room.roomCode);
        const sanitized = sanitizeStateForPlayer(room.engine.state, userId);
        socket.emit('game:state', sanitized);
        ack?.({ ok: true, roomCode: room.roomCode, state: sanitized });
      } catch (err) {
        handleActionError(socket, ack, err);
      }
    });

    socket.on('room:join', (payload: unknown, ackArg?: unknown) => {
      const ack = extractAck(payload, ackArg);
      try {
        if (!isObjectRecord(payload) || typeof payload.roomCode !== 'string') {
          throw new GameEngineError('INVALID_PAYLOAD', 'Code de salon requis');
        }
        const prevRoom = roomManager.getRoomForUser(userId);
        const room = roomManager.joinRoom(payload.roomCode, authUser);
        if (prevRoom && prevRoom.roomCode !== room.roomCode) {
          void socket.leave(prevRoom.roomCode);
        }
        void socket.join(room.roomCode);
        broadcastSanitizedState(io, room.roomCode, room.engine.state);
        const sanitized = sanitizeStateForPlayer(room.engine.state, userId);
        ack?.({ ok: true, roomCode: room.roomCode, state: sanitized });
      } catch (err) {
        handleActionError(socket, ack, err);
      }
    });

    socket.on('room:update_config', (payload: unknown, ackArg?: unknown) => {
      const ack = extractAck(payload, ackArg);
      try {
        if (!isObjectRecord(payload)) {
          throw new GameEngineError('INVALID_PAYLOAD', 'Configuration invalide');
        }
        const room = requireUserRoom(roomManager, userId);
        const config = roomManager.updateConfig(
          room.roomCode,
          userId,
          payload as Partial<RoomConfig>,
        );
        ack?.({ ok: true, config });
      } catch (err) {
        handleActionError(socket, ack, err);
      }
    });

    socket.on('room:add_bot', (payload: unknown, ackArg?: unknown) => {
      const ack = extractAck(payload, ackArg);
      try {
        if (!isObjectRecord(payload) || typeof payload.difficulty !== 'string') {
          throw new GameEngineError('INVALID_PAYLOAD', 'Difficulté de bot requise');
        }
        const room = requireUserRoom(roomManager, userId);
        const bot = roomManager.addBot(
          room.roomCode,
          userId,
          payload.difficulty as BotDifficulty,
        );
        ack?.({ ok: true, playerId: bot.id });
      } catch (err) {
        handleActionError(socket, ack, err);
      }
    });

    socket.on('room:remove_player', (payload: unknown, ackArg?: unknown) => {
      const ack = extractAck(payload, ackArg);
      try {
        if (!isObjectRecord(payload) || typeof payload.playerId !== 'string') {
          throw new GameEngineError('INVALID_PAYLOAD', 'ID joueur requis');
        }
        const room = requireUserRoom(roomManager, userId);
        roomManager.removePlayer(room.roomCode, userId, payload.playerId);

        for (const sock of io.sockets.sockets.values()) {
          if (sock.data?.userId === payload.playerId) {
            void sock.leave(room.roomCode);
            sock.emit('game:error', {
              code: 'REMOVED_FROM_ROOM',
              message: 'Vous avez été retiré du salon par l’hôte',
            });
          }
        }

        ack?.({ ok: true });
      } catch (err) {
        handleActionError(socket, ack, err);
      }
    });

    socket.on('room:invite_friend', async (payload: unknown, ackArg?: unknown) => {
      const ack = extractAck(payload, ackArg);
      try {
        if (!isObjectRecord(payload) || typeof payload.friendId !== 'string') {
          throw new GameEngineError('INVALID_PAYLOAD', 'ID ami requis');
        }
        const room = requireUserRoom(roomManager, userId);
        const friendId = payload.friendId.trim();
        if (!friendId || friendId === userId) {
          throw new GameEngineError('INVALID_INVITE', 'Destinataire invalide');
        }

        if (supabaseAdmin) {
          const { error: inviteErr } = await supabaseAdmin
            .from('game_invites')
            .insert({
              room_code: room.roomCode,
              sender_id: userId,
              recipient_id: friendId,
              status: 'pending',
            });

          if (inviteErr) {
            throw new GameEngineError(
              'INVITE_FAILED',
              'Impossible d’enregistrer l’invitation',
            );
          }

          await sendInvitePushNotification({
            supabaseAdmin,
            env,
            recipientId: friendId,
            senderName: profile.username,
            roomCode: room.roomCode,
          });
        }

        ack?.({ ok: true });
      } catch (err) {
        handleActionError(socket, ack, err);
      }
    });

    socket.on('game:start', (arg1?: unknown, arg2?: unknown) => {
      const ack = extractAck(arg1, arg2);
      try {
        const room = requireUserRoom(roomManager, userId);
        room.engine.startGame(userId);
        ack?.({ ok: true });
      } catch (err) {
        handleActionError(socket, ack, err);
      }
    });

    socket.on('game:initial_peek', (payload: unknown, ackArg?: unknown) => {
      const ack = extractAck(payload, ackArg);
      try {
        if (!isObjectRecord(payload) || !isStringArray(payload.cardInstanceIds)) {
          throw new GameEngineError('INVALID_PAYLOAD', 'cardInstanceIds requis');
        }
        const room = requireUserRoom(roomManager, userId);
        room.engine.initialPeek(userId, payload.cardInstanceIds);
        ack?.({ ok: true });
      } catch (err) {
        handleActionError(socket, ack, err);
      }
    });

    socket.on('game:peek_ready', (arg1?: unknown, arg2?: unknown) => {
      const ack = extractAck(arg1, arg2);
      try {
        const room = requireUserRoom(roomManager, userId);
        room.engine.peekReady(userId);
        ack?.({ ok: true });
      } catch (err) {
        handleActionError(socket, ack, err);
      }
    });

    socket.on('game:call_stop', (arg1?: unknown, arg2?: unknown) => {
      const ack = extractAck(arg1, arg2);
      try {
        const room = requireUserRoom(roomManager, userId);
        room.engine.callStop(userId);
        ack?.({ ok: true });
      } catch (err) {
        handleActionError(socket, ack, err);
      }
    });

    socket.on('game:draw', (payload: unknown, ackArg?: unknown) => {
      const ack = extractAck(payload, ackArg);
      try {
        if (
          !isObjectRecord(payload) ||
          (payload.source !== 'DECK' && payload.source !== 'DISCARD')
        ) {
          throw new GameEngineError('INVALID_PAYLOAD', 'source DECK ou DISCARD requis');
        }
        const targetId =
          typeof payload.targetCardInstanceId === 'string'
            ? payload.targetCardInstanceId
            : undefined;
        const room = requireUserRoom(roomManager, userId);
        room.engine.draw(userId, payload.source, targetId);
        ack?.({ ok: true });
      } catch (err) {
        handleActionError(socket, ack, err);
      }
    });

    socket.on('game:discard_drawn', (arg1?: unknown, arg2?: unknown) => {
      const ack = extractAck(arg1, arg2);
      try {
        const room = requireUserRoom(roomManager, userId);
        room.engine.discardDrawn(userId);
        ack?.({ ok: true });
      } catch (err) {
        handleActionError(socket, ack, err);
      }
    });

    socket.on('game:swap_drawn', (payload: unknown, ackArg?: unknown) => {
      const ack = extractAck(payload, ackArg);
      try {
        if (
          !isObjectRecord(payload) ||
          typeof payload.targetCardInstanceId !== 'string'
        ) {
          throw new GameEngineError(
            'INVALID_PAYLOAD',
            'targetCardInstanceId requis',
          );
        }
        const room = requireUserRoom(roomManager, userId);
        room.engine.swapDrawn(userId, payload.targetCardInstanceId);
        ack?.({ ok: true });
      } catch (err) {
        handleActionError(socket, ack, err);
      }
    });

    socket.on('game:coupe', (payload: unknown, ackArg?: unknown) => {
      const ack = extractAck(payload, ackArg);
      try {
        if (!isObjectRecord(payload) || !isStringArray(payload.cardInstanceIds)) {
          throw new GameEngineError('INVALID_PAYLOAD', 'cardInstanceIds requis');
        }
        const room = requireUserRoom(roomManager, userId);
        room.engine.coupe(userId, payload.cardInstanceIds);
        ack?.({ ok: true });
      } catch (err) {
        handleActionError(socket, ack, err);
      }
    });

    socket.on('game:king_select', (payload: unknown, ackArg?: unknown) => {
      const ack = extractAck(payload, ackArg);
      try {
        if (
          !isObjectRecord(payload) ||
          typeof payload.targetPlayerId !== 'string' ||
          typeof payload.cardInstanceId !== 'string'
        ) {
          throw new GameEngineError(
            'INVALID_PAYLOAD',
            'targetPlayerId et cardInstanceId requis',
          );
        }
        const room = requireUserRoom(roomManager, userId);
        room.engine.kingSelect(
          userId,
          payload.targetPlayerId,
          payload.cardInstanceId,
        );
        ack?.({ ok: true });
      } catch (err) {
        handleActionError(socket, ack, err);
      }
    });

    socket.on('game:king_confirm', (arg1?: unknown, arg2?: unknown) => {
      const ack = extractAck(arg1, arg2);
      try {
        const room = requireUserRoom(roomManager, userId);
        room.engine.kingConfirm(userId);
        ack?.({ ok: true });
      } catch (err) {
        handleActionError(socket, ack, err);
      }
    });

    socket.on('game:queen_swap', (payload: unknown, ackArg?: unknown) => {
      const ack = extractAck(payload, ackArg);
      try {
        if (
          !isObjectRecord(payload) ||
          !isObjectRecord(payload.first) ||
          !isObjectRecord(payload.second) ||
          typeof payload.first.playerId !== 'string' ||
          typeof payload.first.cardInstanceId !== 'string' ||
          typeof payload.second.playerId !== 'string' ||
          typeof payload.second.cardInstanceId !== 'string'
        ) {
          throw new GameEngineError(
            'INVALID_PAYLOAD',
            'first et second invalides pour queen_swap',
          );
        }
        const room = requireUserRoom(roomManager, userId);
        room.engine.queenSwap(
          userId,
          {
            playerId: payload.first.playerId,
            cardInstanceId: payload.first.cardInstanceId,
          },
          {
            playerId: payload.second.playerId,
            cardInstanceId: payload.second.cardInstanceId,
          },
        );
        ack?.({ ok: true });
      } catch (err) {
        handleActionError(socket, ack, err);
      }
    });

    socket.on('social:reaction', (payload: unknown, ackArg?: unknown) => {
      const ack = extractAck(payload, ackArg);
      try {
        if (
          !isObjectRecord(payload) ||
          typeof payload.emoji !== 'string' ||
          !(ALLOWED_REACTION_EMOJIS as readonly string[]).includes(payload.emoji)
        ) {
          throw new GameEngineError('INVALID_EMOJI', 'Emoji non autorisé');
        }
        const room = requireUserRoom(roomManager, userId);
        const now = Date.now();
        const last = lastReactionAt.get(userId);
        if (last !== undefined && now - last < REACTION_RATE_LIMIT_MS) {
          throw new GameEngineError(
            'RATE_LIMITED',
            'Patientez avant d’envoyer une autre réaction',
          );
        }
        lastReactionAt.set(userId, now);
        roomManager.touchRoom(room.roomCode);

        broadcastFx(io, room.roomCode, {
          type: 'REACTION_BURST',
          playerId: userId,
          emoji: payload.emoji,
          timestamp: now,
        });
        ack?.({ ok: true });
      } catch (err) {
        handleActionError(socket, ack, err);
      }
    });

    socket.on('game:next_round', (arg1?: unknown, arg2?: unknown) => {
      const ack = extractAck(arg1, arg2);
      try {
        const room = requireUserRoom(roomManager, userId);
        room.engine.nextRound(userId);
        ack?.({ ok: true });
      } catch (err) {
        handleActionError(socket, ack, err);
      }
    });

    socket.on('disconnect', () => {
      if (countActiveSocketsForUser(io, userId) === 0) {
        lastReactionAt.delete(userId);
        roomManager.handleDisconnect(userId);
      }
    });
  });
}
