import { randomInt, randomUUID } from 'node:crypto';
import {
  ALLOWED_TARGET_SCORES,
  ALLOWED_TURN_TIMEOUTS,
  DEFAULT_ROOM_CONFIG,
  DISCONNECT_GRACE_MS,
  FEATURE_FLAGS,
  MAX_HAND_SIZE,
  MAX_PLAYERS,
  MIN_HAND_SIZE,
  MIN_PLAYERS,
  type BotDifficulty,
  type GameFxEvent,
  type PlayerState,
  type RoomConfig,
  type ServerGameState,
  type TargetScoreOption,
  type TurnTimeoutOption,
} from '@carte52/shared';
import {
  GameEngine,
  GameEngineError,
  type GameEngineCallbacks,
} from './game-engine.js';
import type { AuthenticatedUser } from './supabase.js';

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ROOM_CODE_LENGTH = 6;
const DEFAULT_MAX_IDLE_MS = 10 * 60 * 1000;
const CLEANUP_INTERVAL_MS = 60_000;

export interface RoomRecord {
  roomCode: string;
  engine: GameEngine;
  createdAt: number;
  lastActivityAt: number;
}

export interface RoomManagerOptions {
  botDelayScale?: number;
  disconnectGraceMs?: number;
  roundEndAutoAdvanceMs?: number;
  onStateChange?: (roomCode: string, state: ServerGameState) => void;
  onFx?: (roomCode: string, fx: GameFxEvent) => void;
  onMatchEnd?: (roomCode: string, state: ServerGameState, startedAt: Date) => Promise<void> | void;
}

function isBotDifficulty(value: unknown): value is BotDifficulty {
  return value === 'EASY' || value === 'MEDIUM' || value === 'HARD';
}

const BOT_LABEL: Record<BotDifficulty, string> = {
  EASY: 'Bot Facile',
  MEDIUM: 'Bot Moyen',
  HARD: 'Bot Difficile',
};

export class RoomManager {
  private readonly rooms = new Map<string, RoomRecord>();
  private readonly userRoomMap = new Map<string, string>();
  private readonly lobbyDisconnectTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly options: RoomManagerOptions;
  private cleanupTimer: ReturnType<typeof setInterval> | null = null;

  constructor(options: RoomManagerOptions = {}) {
    this.options = options;
  }

  startCleanupTimer(intervalMs: number = CLEANUP_INTERVAL_MS): void {
    if (this.cleanupTimer !== null) {
      return;
    }
    this.cleanupTimer = setInterval(() => {
      this.cleanupInactiveRooms();
    }, intervalMs);
    this.cleanupTimer.unref?.();
  }

  dispose(): void {
    if (this.cleanupTimer !== null) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = null;
    }
    for (const timer of this.lobbyDisconnectTimers.values()) {
      clearTimeout(timer);
    }
    this.lobbyDisconnectTimers.clear();
    for (const room of this.rooms.values()) {
      room.engine.dispose();
    }
    this.rooms.clear();
    this.userRoomMap.clear();
  }

  getRoomCount(): number {
    return this.rooms.size;
  }

  getRoom(roomCode: string): RoomRecord | undefined {
    return this.rooms.get(roomCode.trim().toUpperCase());
  }

  getRoomForUser(userId: string): RoomRecord | undefined {
    const code = this.userRoomMap.get(userId);
    return code ? this.rooms.get(code) : undefined;
  }

  touchRoom(roomCode: string): void {
    const room = this.rooms.get(roomCode);
    if (room) {
      room.lastActivityAt = Date.now();
    }
  }

  generateRoomCode(): string {
    for (let attempt = 0; attempt < 50; attempt++) {
      let code = '';
      for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
        code += ROOM_CODE_ALPHABET[randomInt(0, ROOM_CODE_ALPHABET.length)]!;
      }
      if (!this.rooms.has(code)) {
        return code;
      }
    }
    throw new GameEngineError(
      'ROOM_CODE_GENERATION_FAILED',
      'Impossible de générer un code de salon unique',
    );
  }

  createRoom(
    hostUser: AuthenticatedUser,
    configPartial?: Partial<RoomConfig>,
  ): RoomRecord {
    // If user is already in a lobby room, leave it cleanly first
    const existingRoom = this.getRoomForUser(hostUser.userId);
    if (existingRoom) {
      if (
        existingRoom.engine.state.phase === 'LOBBY' ||
        existingRoom.engine.state.phase === 'MATCH_END'
      ) {
        this.leaveRoom(existingRoom.roomCode, hostUser.userId);
      } else {
        throw new GameEngineError(
          'ALREADY_IN_ACTIVE_GAME',
          'Vous êtes déjà dans une partie en cours',
        );
      }
    }

    const roomCode = this.generateRoomCode();
    const config = this.sanitizeConfig(
      { ...DEFAULT_ROOM_CONFIG, ...configPartial },
      1,
    );

    const hostPlayer: PlayerState = {
      id: hostUser.userId,
      name: hostUser.profile.username,
      avatarUrl: hostUser.profile.avatarUrl,
      cardBack: hostUser.profile.cardBack,
      seatIndex: 0,
      isBot: false,
      originalHumanId: null,
      isConnected: true,
      disconnectedAt: null,
      hand: [],
      peekedCardIds: [],
      hasPeekedReady: false,
      extraTurns: 0,
      pendingStartPowers: [],
      pendingEndPowers: [],
      totalScore: 0,
      stopsCalledInMatch: 0,
      stopsSucceededInMatch: 0,
    };

    const initialState: ServerGameState = {
      roomCode,
      hostId: hostUser.userId,
      config,
      phase: 'LOBBY',
      roundNumber: 0,
      turnNumber: 0,
      players: [hostPlayer],
      deck: [],
      discardPile: [],
      activePlayerId: null,
      drawnCard: null,
      drawnFromDiscard: false,
      kingPeekTarget: null,
      kingPowerOrigin: null,
      stopperId: null,
      phaseDeadlineAt: null,
      coupeFailReveals: {},
      roundResults: null,
      winnerId: null,
      chatEnabled: FEATURE_FLAGS.CHAT_NAMESPACE_ENABLED,
    };

    const callbacks: GameEngineCallbacks = {
      onStateChange: (state) => {
        this.touchRoom(roomCode);
        this.options.onStateChange?.(roomCode, state);
      },
      onFx: (fx) => {
        this.touchRoom(roomCode);
        this.options.onFx?.(roomCode, fx);
      },
      onMatchEnd: (state) => {
        this.touchRoom(roomCode);
        const rec = this.rooms.get(roomCode);
        return this.options.onMatchEnd?.(
          roomCode,
          state,
          rec?.engine.startedAt ?? new Date(),
        );
      },
    };

    const engine = new GameEngine(initialState, callbacks, {
      botDelayScale: this.options.botDelayScale,
      disconnectGraceMs: this.options.disconnectGraceMs,
      roundEndAutoAdvanceMs: this.options.roundEndAutoAdvanceMs,
    });

    const now = Date.now();
    const record: RoomRecord = {
      roomCode,
      engine,
      createdAt: now,
      lastActivityAt: now,
    };

    this.rooms.set(roomCode, record);
    this.userRoomMap.set(hostUser.userId, roomCode);
    this.options.onStateChange?.(roomCode, engine.state);
    return record;
  }

  joinRoom(rawRoomCode: string, user: AuthenticatedUser): RoomRecord {
    const roomCode = rawRoomCode.trim().toUpperCase();
    const room = this.rooms.get(roomCode);
    if (!room) {
      throw new GameEngineError('ROOM_NOT_FOUND', 'Salon introuvable');
    }

    room.lastActivityAt = Date.now();
    this.clearLobbyDisconnectTimer(user.userId);

    const state = room.engine.state;
    const existing = state.players.find(
      (p) => p.id === user.userId || p.originalHumanId === user.userId,
    );

    if (existing) {
      this.userRoomMap.set(user.userId, roomCode);
      room.engine.reclaimPlayer(user.userId, {
        name: user.profile.username,
        avatarUrl: user.profile.avatarUrl,
        cardBack: user.profile.cardBack,
      });
      return room;
    }

    if (state.phase !== 'LOBBY') {
      throw new GameEngineError(
        'ROOM_ALREADY_STARTED',
        'Impossible de rejoindre une partie déjà commencée',
      );
    }

    if (state.players.length >= state.config.maxPlayers) {
      throw new GameEngineError('ROOM_FULL', 'Ce salon est complet');
    }

    // Leave any previous lobby before joining the new one
    const prevRoom = this.getRoomForUser(user.userId);
    if (prevRoom && prevRoom.roomCode !== roomCode) {
      if (
        prevRoom.engine.state.phase === 'LOBBY' ||
        prevRoom.engine.state.phase === 'MATCH_END'
      ) {
        this.leaveRoom(prevRoom.roomCode, user.userId);
      } else {
        throw new GameEngineError(
          'ALREADY_IN_ACTIVE_GAME',
          'Vous êtes déjà dans une autre partie en cours',
        );
      }
    }

    const newPlayer: PlayerState = {
      id: user.userId,
      name: user.profile.username,
      avatarUrl: user.profile.avatarUrl,
      cardBack: user.profile.cardBack,
      seatIndex: state.players.length,
      isBot: false,
      originalHumanId: null,
      isConnected: true,
      disconnectedAt: null,
      hand: [],
      peekedCardIds: [],
      hasPeekedReady: false,
      extraTurns: 0,
      pendingStartPowers: [],
      pendingEndPowers: [],
      totalScore: 0,
      stopsCalledInMatch: 0,
      stopsSucceededInMatch: 0,
    };

    state.players.push(newPlayer);
    this.userRoomMap.set(user.userId, roomCode);
    this.options.onStateChange?.(roomCode, state);
    return room;
  }

  leaveRoom(rawRoomCode: string, userId: string): { deleted: boolean } {
    const roomCode = rawRoomCode.trim().toUpperCase();
    const room = this.rooms.get(roomCode);
    if (!room) {
      return { deleted: false };
    }

    this.clearLobbyDisconnectTimer(userId);
    room.lastActivityAt = Date.now();
    const state = room.engine.state;

    if (state.phase !== 'LOBBY' && state.phase !== 'MATCH_END') {
      room.engine.handlePlayerDisconnect(userId);
      return { deleted: false };
    }

    const idx = state.players.findIndex(
      (p) => p.id === userId || p.originalHumanId === userId,
    );
    if (idx === -1) {
      return { deleted: false };
    }

    state.players.splice(idx, 1);
    if (this.userRoomMap.get(userId) === roomCode) {
      this.userRoomMap.delete(userId);
    }

    // Re-index seats 0..N-1
    state.players.forEach((p, seatIdx) => {
      p.seatIndex = seatIdx;
    });

    const remainingHumans = state.players.filter((p) => !p.isBot);
    if (state.players.length === 0 || (state.phase === 'LOBBY' && remainingHumans.length === 0)) {
      room.engine.dispose();
      this.rooms.delete(roomCode);
      for (const p of state.players) {
        this.userRoomMap.delete(p.id);
      }
      return { deleted: true };
    }

    if (state.hostId === userId) {
      const nextHost =
        state.players.find((p) => !p.isBot && p.isConnected) ??
        state.players.find((p) => !p.isBot) ??
        state.players[0]!;
      state.hostId = nextHost.id;
    }

    this.options.onStateChange?.(roomCode, state);
    return { deleted: false };
  }

  updateConfig(
    rawRoomCode: string,
    requesterId: string,
    partial: Partial<RoomConfig>,
  ): RoomConfig {
    const room = this.requireHostInLobby(rawRoomCode, requesterId);
    const state = room.engine.state;
    const merged = { ...state.config, ...partial };
    const validated = this.sanitizeConfig(merged, state.players.length);
    state.config = validated;
    room.lastActivityAt = Date.now();
    this.options.onStateChange?.(room.roomCode, state);
    return validated;
  }

  addBot(
    rawRoomCode: string,
    requesterId: string,
    difficulty: BotDifficulty,
  ): PlayerState {
    if (!isBotDifficulty(difficulty)) {
      throw new GameEngineError('INVALID_BOT_DIFFICULTY', 'Difficulté de bot invalide');
    }
    const room = this.requireHostInLobby(rawRoomCode, requesterId);
    const state = room.engine.state;

    if (state.players.length >= state.config.maxPlayers) {
      throw new GameEngineError('ROOM_FULL', 'Ce salon est complet');
    }

    const botIndex = state.players.filter((p) => p.isBot).length + 1;
    const botPlayer: PlayerState = {
      id: `bot:${randomUUID()}`,
      name: `${BOT_LABEL[difficulty]} #${botIndex}`,
      avatarUrl: null,
      cardBack: 'emerald_gold',
      seatIndex: state.players.length,
      isBot: true,
      botDifficulty: difficulty,
      originalHumanId: null,
      isConnected: true,
      disconnectedAt: null,
      hand: [],
      peekedCardIds: [],
      hasPeekedReady: false,
      extraTurns: 0,
      pendingStartPowers: [],
      pendingEndPowers: [],
      totalScore: 0,
      stopsCalledInMatch: 0,
      stopsSucceededInMatch: 0,
    };

    state.players.push(botPlayer);
    room.lastActivityAt = Date.now();
    this.options.onStateChange?.(room.roomCode, state);
    return botPlayer;
  }

  removePlayer(
    rawRoomCode: string,
    requesterId: string,
    targetPlayerId: string,
  ): void {
    const room = this.requireHostInLobby(rawRoomCode, requesterId);
    const state = room.engine.state;

    if (targetPlayerId === requesterId) {
      throw new GameEngineError(
        'CANNOT_REMOVE_SELF',
        'Utilisez la sortie de salon pour vous retirer',
      );
    }

    const idx = state.players.findIndex((p) => p.id === targetPlayerId);
    if (idx === -1) {
      throw new GameEngineError('PLAYER_NOT_FOUND', 'Joueur introuvable');
    }

    const [removed] = state.players.splice(idx, 1);
    if (removed && !removed.isBot && this.userRoomMap.get(removed.id) === room.roomCode) {
      this.userRoomMap.delete(removed.id);
    }
    this.clearLobbyDisconnectTimer(targetPlayerId);

    // Re-index remaining players' seatIndex = 0..N-1
    state.players.forEach((p, seatIdx) => {
      p.seatIndex = seatIdx;
    });

    room.lastActivityAt = Date.now();
    this.options.onStateChange?.(room.roomCode, state);
  }

  handleDisconnect(userId: string): void {
    const room = this.getRoomForUser(userId);
    if (!room) {
      return;
    }

    const state = room.engine.state;
    room.lastActivityAt = Date.now();

    if (state.phase === 'LOBBY') {
      const player = state.players.find((p) => p.id === userId);
      if (!player || player.isBot) {
        return;
      }
      player.isConnected = false;
      player.disconnectedAt = Date.now();
      this.options.onStateChange?.(room.roomCode, state);

      this.clearLobbyDisconnectTimer(userId);
      const graceMs = this.options.disconnectGraceMs ?? DISCONNECT_GRACE_MS;
      const timer = setTimeout(() => {
        this.lobbyDisconnectTimers.delete(userId);
        const currentRoom = this.rooms.get(room.roomCode);
        if (!currentRoom || currentRoom.engine.state.phase !== 'LOBBY') {
          return;
        }
        const p = currentRoom.engine.state.players.find((x) => x.id === userId);
        if (p && !p.isConnected) {
          this.leaveRoom(room.roomCode, userId);
        }
      }, graceMs);
      timer.unref?.();
      this.lobbyDisconnectTimers.set(userId, timer);
      return;
    }

    if (state.phase === 'MATCH_END') {
      const player = state.players.find((p) => p.id === userId);
      if (player) {
        player.isConnected = false;
        this.options.onStateChange?.(room.roomCode, state);
      }
      return;
    }

    room.engine.handlePlayerDisconnect(userId);
  }

  cleanupInactiveRooms(
    now: number = Date.now(),
    maxIdleMs: number = DEFAULT_MAX_IDLE_MS,
  ): number {
    let removedCount = 0;

    for (const [code, room] of this.rooms.entries()) {
      const state = room.engine.state;
      const hasConnectedHuman = state.players.some(
        (p) => !p.isBot && p.isConnected,
      );
      const idleDuration = now - room.lastActivityAt;

      const shouldRemove =
        state.players.length === 0 ||
        (!hasConnectedHuman && idleDuration > maxIdleMs) ||
        idleDuration > maxIdleMs * 3;

      if (shouldRemove) {
        room.engine.dispose();
        this.rooms.delete(code);
        for (const p of state.players) {
          if (this.userRoomMap.get(p.id) === code) {
            this.userRoomMap.delete(p.id);
          }
          if (p.originalHumanId && this.userRoomMap.get(p.originalHumanId) === code) {
            this.userRoomMap.delete(p.originalHumanId);
          }
          this.clearLobbyDisconnectTimer(p.id);
        }
        removedCount += 1;
      }
    }

    return removedCount;
  }

  private clearLobbyDisconnectTimer(userId: string): void {
    const timer = this.lobbyDisconnectTimers.get(userId);
    if (timer) {
      clearTimeout(timer);
      this.lobbyDisconnectTimers.delete(userId);
    }
  }

  private requireHostInLobby(rawRoomCode: string, requesterId: string): RoomRecord {
    const room = this.getRoom(rawRoomCode);
    if (!room) {
      throw new GameEngineError('ROOM_NOT_FOUND', 'Salon introuvable');
    }
    if (room.engine.state.phase !== 'LOBBY') {
      throw new GameEngineError(
        'INVALID_PHASE',
        'Cette action n’est possible que dans le salon d’attente',
      );
    }
    if (room.engine.state.hostId !== requesterId) {
      throw new GameEngineError('NOT_HOST', 'Action réservée à l’hôte');
    }
    return room;
  }

  private sanitizeConfig(
    candidate: RoomConfig,
    currentPlayerCount: number,
  ): RoomConfig {
    const maxPlayers = Math.trunc(Number(candidate.maxPlayers));
    if (
      !Number.isFinite(maxPlayers) ||
      maxPlayers < MIN_PLAYERS ||
      maxPlayers > MAX_PLAYERS
    ) {
      throw new GameEngineError(
        'INVALID_CONFIG',
        `maxPlayers doit être entre ${MIN_PLAYERS} et ${MAX_PLAYERS}`,
      );
    }
    if (maxPlayers < currentPlayerCount) {
      throw new GameEngineError(
        'MAX_PLAYERS_BELOW_CURRENT',
        'maxPlayers ne peut pas être inférieur au nombre actuel de joueurs',
      );
    }

    const initialHandSize = Math.trunc(Number(candidate.initialHandSize));
    if (
      !Number.isFinite(initialHandSize) ||
      initialHandSize < MIN_HAND_SIZE ||
      initialHandSize > MAX_HAND_SIZE
    ) {
      throw new GameEngineError(
        'INVALID_CONFIG',
        `initialHandSize doit être entre ${MIN_HAND_SIZE} et ${MAX_HAND_SIZE}`,
      );
    }

    const mode = candidate.mode;
    if (mode !== 'SINGLE_ROUND' && mode !== 'TARGET_SCORE') {
      throw new GameEngineError('INVALID_CONFIG', 'Mode de jeu invalide');
    }

    const targetScore = candidate.targetScore;
    if (!(ALLOWED_TARGET_SCORES as readonly number[]).includes(targetScore)) {
      throw new GameEngineError(
        'INVALID_CONFIG',
        'targetScore doit être 50, 100 ou 200',
      );
    }

    const turnTimeoutSec = candidate.turnTimeoutSec;
    if (
      !(ALLOWED_TURN_TIMEOUTS as readonly (number | null)[]).includes(
        turnTimeoutSec,
      )
    ) {
      throw new GameEngineError(
        'INVALID_CONFIG',
        'turnTimeoutSec doit être 10, 20, 30, 60 ou null',
      );
    }

    return {
      maxPlayers,
      initialHandSize,
      mode,
      targetScore: targetScore as TargetScoreOption,
      turnTimeoutSec: turnTimeoutSec as TurnTimeoutOption,
      allowAdditions: FEATURE_FLAGS.ADDITION_COUPE_ENABLED
        ? Boolean(candidate.allowAdditions)
        : false,
      visibility: FEATURE_FLAGS.PUBLIC_ROOMS_ENABLED
        ? candidate.visibility === 'PUBLIC'
          ? 'PUBLIC'
          : 'PRIVATE'
        : 'PRIVATE',
    };
  }
}
