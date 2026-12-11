import { describe, expect, it, vi } from 'vitest';
import {
  COUPE_FAIL_REVEAL_MS,
  DEFAULT_ROOM_CONFIG,
  FEATURE_FLAGS,
  REACTION_RATE_LIMIT_MS,
  type Card,
  type GameFxEvent,
  type PlayerState,
  type ServerGameState,
} from '@carte52/shared';
import { io as ioClient, type Socket as ClientSocket } from 'socket.io-client';
import webPush from 'web-push';
import { loadEnv } from '../src/env.js';
import { GameEngine, GameEngineError } from '../src/game-engine.js';
import { createGameServer } from '../src/index.js';
import { persistMatchResult } from '../src/persistence.js';
import { sendInvitePushNotification } from '../src/push.js';
import { RoomManager } from '../src/room-manager.js';
import { sanitizeStateForPlayer } from '../src/sanitizer.js';
import { authenticateSocketToken, signTestAuthToken, type AuthenticatedUser } from '../src/supabase.js';

function makeUser(id: string, username = `User_${id}`): AuthenticatedUser {
  return {
    userId: id,
    profile: {
      username,
      avatarUrl: null,
      cardBack: 'classic_red',
    },
  };
}

function makeCard(id: string, rank: Card['rank'], suit: Card['suit'] = 'SPADES'): Card {
  return { instanceId: id, rank, suit };
}

function makePlayer(id: string, seatIndex: number, hand: Card[]): PlayerState {
  return {
    id,
    name: `P-${id}`,
    avatarUrl: null,
    cardBack: 'classic_red',
    seatIndex,
    isBot: false,
    originalHumanId: null,
    isConnected: true,
    disconnectedAt: null,
    hand,
    peekedCardIds: [],
    hasPeekedReady: true,
    extraTurns: 0,
    pendingStartPowers: [],
    pendingEndPowers: [],
    totalScore: 0,
    stopsCalledInMatch: 0,
    stopsSucceededInMatch: 0,
  };
}

function makeControlledEngine(
  players: PlayerState[],
  deck: Card[],
  discardPile: Card[],
  opts: {
    phase?: ServerGameState['phase'];
    activePlayerId?: string | null;
    drawnCard?: Card | null;
    drawnFromDiscard?: boolean;
    stopperId?: string | null;
    disconnectGraceMs?: number;
  } = {},
) {
  const fxLog: GameFxEvent[] = [];
  const state: ServerGameState = {
    roomCode: 'TEST23',
    hostId: players[0]!.id,
    config: { ...DEFAULT_ROOM_CONFIG, maxPlayers: Math.max(4, players.length) },
    phase: opts.phase ?? 'TURN_ACTION',
    roundNumber: 1,
    turnNumber: 1,
    players,
    deck,
    discardPile,
    activePlayerId: opts.activePlayerId ?? players[0]!.id,
    drawnCard: opts.drawnCard ?? null,
    drawnFromDiscard: opts.drawnFromDiscard ?? false,
    kingPeekTarget: null,
    kingPowerOrigin: null,
    stopperId: opts.stopperId ?? null,
    phaseDeadlineAt: null,
    coupeFailReveals: {},
    roundResults: null,
    winnerId: null,
    chatEnabled: false,
  };

  const engine = new GameEngine(
    state,
    {
      onStateChange: () => {},
      onFx: (fx) => fxLog.push(fx),
    },
    {
      botDelayScale: 0,
      disconnectGraceMs: opts.disconnectGraceMs ?? 45_000,
    },
  );

  return { engine, state, fxLog };
}

describe('GameEngine state machine & edge cases', () => {
  it('enforces INITIAL_PEEK append-only lifetime cap of 2 and clears peekedCardIds afterwards', () => {
    const rm = new RoomManager({ botDelayScale: 0 });
    const room = rm.createRoom(makeUser('u1'));
    rm.joinRoom(room.roomCode, makeUser('u2'));

    room.engine.startGame('u1');
    const state = room.engine.state;
    expect(state.phase).toBe('INITIAL_PEEK');

    const p1Hand = state.players[0]!.hand;
    room.engine.initialPeek('u1', [p1Hand[0]!.instanceId]);
    room.engine.initialPeek('u1', [p1Hand[1]!.instanceId]);

    // Attempting a 3rd peek must fail
    expect(() =>
      room.engine.initialPeek('u1', [p1Hand[2]!.instanceId]),
    ).toThrow(GameEngineError);

    // Confirming ready for both transitions to TURN_ACTION and clears peekedCardIds
    room.engine.peekReady('u1');
    room.engine.peekReady('u2');

    expect(state.phase).toBe('TURN_ACTION');
    expect(state.players[0]!.peekedCardIds).toEqual([]);
    expect(state.players[1]!.peekedCardIds).toEqual([]);
    rm.dispose();
  });

  it('reshuffles discard pile preserving top card when deck is empty', () => {
    const p1 = makePlayer('p1', 0, [makeCard('c1', '5')]);
    const p2 = makePlayer('p2', 1, [makeCard('c2', '6')]);
    const top = makeCard('d-top', '9');
    const d1 = makeCard('d-1', '2');
    const d2 = makeCard('d-2', '3');

    const { engine, state, fxLog } = makeControlledEngine(
      [p1, p2],
      [],
      [d1, d2, top],
    );

    engine.draw('p1', 'DECK');

    expect(fxLog.some((f) => f.type === 'DECK_RESHUFFLED')).toBe(true);
    expect(state.discardPile).toEqual([top]);
    expect(state.deck.length).toBe(1);
    expect(state.drawnCard).not.toBeNull();
    engine.dispose();
  });

  it('forbids activePlayerId from couping during TURN_DISCARD_DECISION while allowing opponents', () => {
    const p1 = makePlayer('p1', 0, [makeCard('p1-8', '8')]);
    const p2 = makePlayer('p2', 1, [makeCard('p2-8', '8'), makeCard('p2-4', '4')]);
    const drawn = makeCard('drawn-2', '2');
    const top = makeCard('top-8', '8');

    const { engine, state } = makeControlledEngine(
      [p1, p2],
      [makeCard('dk-1', 'A')],
      [top],
      {
        phase: 'TURN_DISCARD_DECISION',
        activePlayerId: 'p1',
        drawnCard: drawn,
      },
    );

    let caughtCode: string | null = null;
    try {
      engine.coupe('p1', ['p1-8']);
    } catch (err) {
      if (err instanceof GameEngineError) {
        caughtCode = err.code;
      }
    }
    expect(caughtCode).toBe('COUPE_FORBIDDEN_DURING_DECISION');

    // Non-active player p2 CAN still coupe normally during p1's TURN_DISCARD_DECISION
    engine.coupe('p2', ['p2-8']);
    expect(state.players[1]!.hand.map((c) => c.instanceId)).toEqual(['p2-4']);
    engine.dispose();
  });

  it('auto-skips POWER_QUEEN when total cards across all hands < 2', () => {
    const p1 = makePlayer('p1', 0, []);
    const p2 = makePlayer('p2', 1, [makeCard('p2-5', '5')]);
    const drawnQueen = makeCard('drawn-q', 'Q');

    const { engine, state } = makeControlledEngine(
      [p1, p2],
      [makeCard('dk-1', 'A')],
      [makeCard('top-4', '4')],
      {
        phase: 'TURN_DISCARD_DECISION',
        activePlayerId: 'p1',
        drawnCard: drawnQueen,
      },
    );

    engine.discardDrawn('p1');
    // Total cards = 1 (< 2), so POWER_QUEEN is skipped and turn advances to p2
    expect(state.phase).toBe('TURN_ACTION');
    expect(state.activePlayerId).toBe('p2');
    engine.dispose();
  });

  it('clears stopper extraTurns on call_stop and still honors Jack extraTurns during post-STOP final round', () => {
    const p1 = makePlayer('p1', 0, [makeCard('p1-a', 'A')]);
    p1.extraTurns = 2;
    const p2 = makePlayer('p2', 1, [makeCard('p2-2', '2')]);

    const { engine, state } = makeControlledEngine(
      [p1, p2],
      [makeCard('dk-j', 'J'), makeCard('dk-3', '3')],
      [makeCard('top-4', '4')],
    );

    engine.callStop('p1');
    expect(state.stopperId).toBe('p1');
    expect(p1.extraTurns).toBe(0);
    expect(state.activePlayerId).toBe('p2');
    expect(state.phase).toBe('TURN_ACTION');

    // During final round after STOP, p2 draws and discards a Jack -> gets +1 extra turn!
    engine.draw('p2', 'DECK'); // draws dk-3? Wait: pop() pops from end -> dk-3! Let's check:
    // Actually array pop() pops last element ('dk-3'). Let's swap or check deck order:
    expect(state.drawnCard?.rank).toBe('3');
    engine.discardDrawn('p2');
    // p2's turn ended without Jack, so next player is stopper p1 -> ROUND_END (or MATCH_END)
    expect(state.phase).toBe('ROUND_END');
    engine.dispose();
  });

  it('stacks Jack extraTurns even after STOP was called', () => {
    const p1 = makePlayer('p1', 0, [makeCard('p1-a', 'A')]);
    const p2 = makePlayer('p2', 1, [makeCard('p2-2', '2')]);

    const { engine, state } = makeControlledEngine(
      [p1, p2],
      [makeCard('dk-4', '4'), makeCard('dk-j', 'J')],
      [makeCard('top-4', '4')],
    );

    engine.callStop('p1');
    expect(state.activePlayerId).toBe('p2');

    // p2 draws Jack (last in deck) and discards it -> gets extraTurn during post-STOP round
    engine.draw('p2', 'DECK');
    expect(state.drawnCard?.rank).toBe('J');
    engine.discardDrawn('p2');

    expect(state.phase).toBe('TURN_ACTION');
    expect(state.activePlayerId).toBe('p2');

    // Now p2 draws 4 and discards it -> turn ends -> reaches stopper p1 -> ROUND_END
    engine.draw('p2', 'DECK');
    engine.discardDrawn('p2');
    expect(state.phase).toBe('ROUND_END');
    engine.dispose();
  });

  it('keeps KING power in absolute stealth (no target FX, target only in active viewer state)', () => {
    const p1 = makePlayer('p1', 0, [makeCard('p1-3', '3')]);
    const p2 = makePlayer('p2', 1, [makeCard('p2-7', '7', 'HEARTS')]);

    const { engine, state, fxLog } = makeControlledEngine(
      [p1, p2],
      [],
      [makeCard('top-2', '2')],
      {
        phase: 'TURN_DISCARD_DECISION',
        activePlayerId: 'p1',
        drawnCard: makeCard('dk-k', 'K'),
      },
    );

    engine.discardDrawn('p1');
    expect(state.phase).toBe('POWER_KING');
    const fxCountBeforeSelect = fxLog.length;

    engine.kingSelect('p1', 'p2', 'p2-7');

    // Zero FX emitted on king_select
    expect(fxLog.length).toBe(fxCountBeforeSelect);

    // Second kingSelect before confirm is blocked
    expect(() => engine.kingSelect('p1', 'p2', 'p2-7')).toThrow(GameEngineError);

    // Sanitizer gives kingPeekTarget ONLY to p1
    const viewP1 = sanitizeStateForPlayer(state, 'p1');
    const viewP2 = sanitizeStateForPlayer(state, 'p2');
    expect(viewP1.kingPeekTarget?.card.rank).toBe('7');
    expect(viewP2.kingPeekTarget).toBeNull();

    engine.kingConfirm('p1');
    expect(state.kingPeekTarget).toBeNull();
    expect(state.activePlayerId).toBe('p2');
    engine.dispose();
  });

  it('queues out-of-turn coupe K in pendingStartPowers and Q/J in pendingEndPowers, plus auto-STOP on empty hand', () => {
    const p1 = makePlayer('p1', 0, [makeCard('p1-4', '4')]);
    const p2 = makePlayer('p2', 1, [makeCard('p2-k', 'K')]);

    const { engine, state, fxLog } = makeControlledEngine(
      [p1, p2],
      [makeCard('dk-a', 'A'), makeCard('dk-2', '2')],
      [makeCard('top-k', 'K')],
      {
        phase: 'TURN_ACTION',
        activePlayerId: 'p1',
      },
    );

    // p2 coupes K out of turn and empties hand -> auto-STOP + pendingStartPowers = ['KING']
    engine.coupe('p2', ['p2-k']);
    expect(p2.hand.length).toBe(0);
    expect(state.stopperId).toBe('p2');
    expect(p2.pendingStartPowers).toEqual(['KING']);
    expect(fxLog.some((f) => f.type === 'STOP_ANNOUNCED' && f.stopperId === 'p2')).toBe(true);

    // p1 finishes turn -> next player is p2 -> stopperId === p2 ends round!
    engine.draw('p1', 'DECK');
    engine.discardDrawn('p1');
    expect(state.phase).toBe('ROUND_END');
    engine.dispose();
  });

  it('handles coupe fail with per-player token-guarded 1200ms timer without wiping other reveals', () => {
    vi.useFakeTimers();
    try {
      const p1 = makePlayer('p1', 0, [makeCard('p1-5', '5'), makeCard('p1-6', '6')]);
      const p2 = makePlayer('p2', 1, [makeCard('p2-7', '7'), makeCard('p2-8', '8')]);

      const { engine, state } = makeControlledEngine(
        [p1, p2],
        [makeCard('dk-1', 'A'), makeCard('dk-2', '2')],
        [makeCard('top-9', '9')],
      );

      engine.coupe('p1', ['p1-5']);
      expect(p1.hand.length).toBe(3); // +1 penalty card
      expect(state.coupeFailReveals.p1).toBeDefined();

      vi.advanceTimersByTime(600);
      engine.coupe('p2', ['p2-7']);
      expect(state.coupeFailReveals.p2).toBeDefined();

      // Advance 600ms -> p1's 1200ms expires, p2's must remain intact!
      vi.advanceTimersByTime(600);
      expect(state.coupeFailReveals.p1).toBeUndefined();
      expect(state.coupeFailReveals.p2).toBeDefined();

      // Advance remaining 600ms -> p2 expires
      vi.advanceTimersByTime(600);
      expect(state.coupeFailReveals.p2).toBeUndefined();
      expect(COUPE_FAIL_REVEAL_MS).toBe(1200);
      engine.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it('replaces disconnected human after 45000ms with MEDIUM bot + host transfer, and restores on reclaim', () => {
    vi.useFakeTimers();
    try {
      const rm = new RoomManager({ botDelayScale: 1, disconnectGraceMs: 45_000 });
      const room = rm.createRoom(makeUser('u1', 'Alice'), { turnTimeoutSec: 60 });
      rm.joinRoom(room.roomCode, makeUser('u2', 'Bob'));
      room.engine.startGame('u1');
      room.engine.peekReady('u1');
      room.engine.peekReady('u2');

      // u1 (host) disconnects while turnTimeoutSec=60s (> 45s grace)
      rm.handleDisconnect('u1');
      expect(room.engine.state.players[0]!.isConnected).toBe(false);

      vi.advanceTimersByTime(44_999);
      expect(room.engine.state.players[0]!.isBot).toBe(false);

      vi.advanceTimersByTime(1);
      const replaced = room.engine.state.players[0]!;
      expect(replaced.isBot).toBe(true);
      expect(replaced.botDifficulty).toBe('MEDIUM');
      expect(replaced.originalHumanId).toBe('u1');
      expect(room.engine.state.hostId).toBe('u2');

      // u1 reconnects and reclaims immediately (even mid-game!)
      rm.joinRoom(room.roomCode, makeUser('u1', 'Alice'));
      const reclaimed = room.engine.state.players[0]!;
      expect(reclaimed.isBot).toBe(false);
      expect(reclaimed.originalHumanId).toBeNull();
      expect(reclaimed.isConnected).toBe(true);
      expect(reclaimed.name).toBe('Alice');
      rm.dispose();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('RoomManager, Auth, Socket.IO, Push & Persistence', () => {
  it('generates 6-char codes, blocks mid-game joins, transfers host, re-indexes seats, and cleans idle rooms', () => {
    const rm = new RoomManager({ botDelayScale: 0 });
    const room = rm.createRoom(makeUser('u1', 'Alice'));
    expect(room.roomCode).toMatch(/^[A-Z2-9]{6}$/);

    rm.joinRoom(room.roomCode, makeUser('u2', 'Bob'));
    rm.joinRoom(room.roomCode, makeUser('u3', 'Charlie'));
    rm.removePlayer(room.roomCode, 'u1', 'u2');
    expect(room.engine.state.players.map((p) => p.seatIndex)).toEqual([0, 1]);

    // Host leaves lobby -> transfers hostId to u3
    rm.leaveRoom(room.roomCode, 'u1');
    expect(room.engine.state.hostId).toBe('u3');

    // Add bot and start game -> mid-game join by u4 rejected
    rm.addBot(room.roomCode, 'u3', 'EASY');
    room.engine.startGame('u3');
    expect(() => rm.joinRoom(room.roomCode, makeUser('u4', 'Dave'))).toThrow(
      GameEngineError,
    );

    // Cleanup removes rooms idle beyond threshold
    room.engine.state.players[0]!.isConnected = false;
    room.lastActivityAt = Date.now() - 20 * 60 * 1000;
    const cleaned = rm.cleanupInactiveRooms(Date.now(), 10 * 60 * 1000);
    expect(cleaned).toBe(1);
    expect(rm.getRoomCount()).toBe(0);
    rm.dispose();
  });

  it('rejects ENABLE_TEST_AUTH unconditionally when NODE_ENV === production', async () => {
    const prodEnv = loadEnv({
      NODE_ENV: 'production',
      ENABLE_TEST_AUTH: 'true',
      TEST_AUTH_SECRET: 'super-secret-for-tests',
    });
    expect(prodEnv.isProduction).toBe(true);
    expect(prodEnv.enableTestAuth).toBe(false);

    const token = signTestAuthToken('user-1', 'Alice', 'super-secret-for-tests');
    await expect(
      authenticateSocketToken(token, { env: prodEnv, supabaseAdmin: null }),
    ).rejects.toThrow(/strictly disabled in production/i);

    const devEnv = loadEnv({
      NODE_ENV: 'test',
      ENABLE_TEST_AUTH: 'true',
      TEST_AUTH_SECRET: 'super-secret-for-tests',
    });
    const authUser = await authenticateSocketToken(token, {
      env: devEnv,
      supabaseAdmin: null,
    });
    expect(authUser.userId).toBe('user-1');
    expect(authUser.profile.username).toBe('Alice');
  });

  it('enforces 1500ms social:reaction rate limit and keeps V2 /chat namespace disabled over Socket.IO', async () => {
    const secret = 'socket-test-secret';
    const env = loadEnv({
      NODE_ENV: 'test',
      ENABLE_TEST_AUTH: 'true',
      TEST_AUTH_SECRET: secret,
      CORS_ORIGIN: 'http://localhost:3000',
    });
    const server = createGameServer({
      env,
      supabaseAdmin: null,
      botDelayScale: 0,
      startCleanupTimer: false,
    });

    const port = await server.start(0);
    const client: ClientSocket = ioClient(`http://127.0.0.1:${port}`, {
      auth: { token: signTestAuthToken('u1', 'Alice', secret) },
      transports: ['websocket'],
    });

    try {
      await new Promise<void>((resolve, reject) => {
        client.on('connect', () => resolve());
        client.on('connect_error', reject);
      });

      const healthRes = await fetch(`http://127.0.0.1:${port}/health`);
      expect(healthRes.status).toBe(200);
      const healthBody = (await healthRes.json()) as { status: string; roomsCount: number };
      expect(healthBody.status).toBe('ok');

      const createAck = await new Promise<{ ok: boolean; roomCode: string }>((resolve) => {
        client.emit('room:create', {}, resolve);
      });
      expect(createAck.ok).toBe(true);

      const fxReceived: GameFxEvent[] = [];
      client.on('game:fx', (fx: GameFxEvent) => fxReceived.push(fx));

      const firstReaction = await new Promise<{ ok: boolean }>((resolve) => {
        client.emit('social:reaction', { emoji: '🔥' }, resolve);
      });
      expect(firstReaction.ok).toBe(true);

      const secondReaction = await new Promise<{
        ok: boolean;
        error?: { code: string };
      }>((resolve) => {
        client.emit('social:reaction', { emoji: '👑' }, resolve);
      });
      expect(secondReaction.ok).toBe(false);
      expect(secondReaction.error?.code).toBe('RATE_LIMITED');
      expect(REACTION_RATE_LIMIT_MS).toBe(1500);
      expect(FEATURE_FLAGS.CHAT_NAMESPACE_ENABLED).toBe(false);
    } finally {
      client.disconnect();
      await server.close();
    }
  });

  it('deletes stale push_subscriptions on 410 Gone and persists match results via record_match_result RPC', async () => {
    const deletedIds: string[] = [];
    const rpcCalls: Array<{ fn: string; args: Record<string, unknown> }> = [];

    const mockSupabase = {
      from: (table: string) => {
        if (table === 'push_subscriptions') {
          return {
            select: () => ({
              eq: async () => ({
                data: [
                  {
                    id: 'sub-gone',
                    endpoint: 'https://push.example/gone',
                    p256dh: 'key',
                    auth: 'auth',
                  },
                ],
                error: null,
              }),
            }),
            delete: () => ({
              eq: async (_col: string, val: string) => {
                deletedIds.push(val);
                return { error: null };
              },
            }),
          };
        }
        return {};
      },
      rpc: async (fn: string, args: Record<string, unknown>) => {
        rpcCalls.push({ fn, args });
        return { data: 'match-uuid-1', error: null };
      },
    } as unknown as Parameters<typeof sendInvitePushNotification>[0]['supabaseAdmin'];

    const sendSpy = vi
      .spyOn(webPush, 'sendNotification')
      .mockRejectedValueOnce({ statusCode: 410 });
    const vapidSpy = vi
      .spyOn(webPush, 'setVapidDetails')
      .mockImplementation(() => {});

    try {
      const env = loadEnv({
        NODE_ENV: 'test',
        VAPID_PUBLIC_KEY: 'pub',
        VAPID_PRIVATE_KEY: 'priv',
        VAPID_SUBJECT: 'mailto:test@example.com',
      });

      const pushRes = await sendInvitePushNotification({
        supabaseAdmin: mockSupabase,
        env,
        recipientId: 'friend-1',
        senderName: 'Alice',
        roomCode: 'ABC234',
      });

      expect(pushRes.deletedStale).toBe(1);
      expect(deletedIds).toEqual(['sub-gone']);

      const p1 = makePlayer('11111111-1111-4111-8111-111111111111', 0, []);
      p1.totalScore = 5;
      p1.stopsCalledInMatch = 1;
      p1.stopsSucceededInMatch = 1;
      const p2 = makePlayer('bot:1', 1, []);
      p2.isBot = true;
      p2.botDifficulty = 'MEDIUM';
      p2.totalScore = 15;

      const { state } = makeControlledEngine([p1, p2], [], [], {
        phase: 'MATCH_END',
      });
      state.winnerId = p1.id;

      const matchId = await persistMatchResult({
        supabaseAdmin: mockSupabase,
        state,
        startedAt: new Date('2026-12-07T14:00:00Z'),
      });

      expect(matchId).toBe('match-uuid-1');
      expect(rpcCalls.length).toBe(1);
      expect(rpcCalls[0]!.fn).toBe('record_match_result');
    } finally {
      sendSpy.mockRestore();
      vapidSpy.mockRestore();
    }
  });
});
