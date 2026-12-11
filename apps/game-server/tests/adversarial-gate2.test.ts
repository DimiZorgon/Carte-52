import { describe, expect, it } from 'vitest';
import {
  COUPE_FAIL_REVEAL_MS,
  DEFAULT_ROOM_CONFIG,
  type BotDifficulty,
  type Card,
  type GameFxEvent,
  type PlayerState,
  type ServerGameState,
  type TargetScoreOption,
} from '@carte52/shared';
import { loadEnv } from '../src/env.js';
import { GameEngine, GameEngineError } from '../src/game-engine.js';
import { sanitizeStateForPlayer } from '../src/sanitizer.js';
import { authenticateSocketToken, signTestAuthToken } from '../src/supabase.js';

function makeCard(id: string, rank: Card['rank'], suit: Card['suit'] = 'SPADES'): Card {
  return { instanceId: id, rank, suit };
}

function makePlayer(
  id: string,
  seatIndex: number,
  hand: Card[],
  isBot = false,
  botDifficulty?: BotDifficulty,
): PlayerState {
  return {
    id,
    name: `P-${id}`,
    avatarUrl: null,
    cardBack: 'classic_red',
    seatIndex,
    isBot,
    ...(botDifficulty ? { botDifficulty } : {}),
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
    turnTimeoutSec?: ServerGameState['config']['turnTimeoutSec'];
  } = {},
) {
  const fxLog: GameFxEvent[] = [];
  const state: ServerGameState = {
    roomCode: 'GATE2T',
    hostId: players[0]!.id,
    config: {
      ...DEFAULT_ROOM_CONFIG,
      maxPlayers: Math.max(4, players.length),
      turnTimeoutSec: opts.turnTimeoutSec ?? 30,
    },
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
    { botDelayScale: 0 },
  );

  return { engine, state, fxLog };
}

describe('Gate 2 Adversarial Regression & Boundary Suite', () => {
  it('handles concurrent/rapid coupes on same topDiscard rank and rejects duplicate card coupe without penalty', () => {
    const p1 = makePlayer('p1', 0, [makeCard('p1-7', '7', 'HEARTS'), makeCard('p1-2', '2')]);
    const p2 = makePlayer('p2', 1, [makeCard('p2-7', '7', 'CLUBS'), makeCard('p2-3', '3')]);
    const p3 = makePlayer('p3', 2, [makeCard('p3-7', '7', 'DIAMONDS'), makeCard('p3-4', '4')]);
    const { engine, state, fxLog } = makeControlledEngine(
      [p1, p2, p3],
      [makeCard('dk-1', 'A')],
      [makeCard('top-7', '7', 'SPADES')],
      { phase: 'TURN_ACTION', activePlayerId: 'p1' },
    );

    engine.coupe('p2', ['p2-7']);
    engine.coupe('p3', ['p3-7']);
    expect(state.discardPile.map((c) => c.instanceId)).toEqual(['top-7', 'p2-7', 'p3-7']);
    expect(fxLog.filter((f) => f.type === 'COUPE_SUCCESS').length).toBe(2);

    expect(() => engine.coupe('p2', ['p2-7'])).toThrowError(GameEngineError);
    expect(p2.hand.length).toBe(1);
    engine.dispose();
  });

  it('REGRESSION: active player auto-STOP via coupe of Jack in TURN_ACTION must NOT grant stopper extra turns', () => {
    const p1 = makePlayer('p1', 0, [makeCard('p1-j', 'J')]);
    const p2 = makePlayer('p2', 1, [makeCard('p2-5', '5')]);
    const { engine, state } = makeControlledEngine(
      [p1, p2],
      [makeCard('dk-4', '4'), makeCard('dk-2', '2')],
      [makeCard('top-j', 'J')],
      { phase: 'TURN_ACTION', activePlayerId: 'p1' },
    );

    engine.coupe('p1', ['p1-j']);
    expect(state.stopperId).toBe('p1');
    expect(p1.hand.length).toBe(0);

    engine.draw('p1', 'DECK');
    engine.discardDrawn('p1');

    expect(state.activePlayerId).toBe('p2');
    expect(p1.extraTurns).toBe(0);
    engine.dispose();
  });

  it('REGRESSION: active player with existing extraTurns > 0 who auto-STOPS via coupe must NOT take extra turns after STOP', () => {
    const p1 = makePlayer('p1', 0, [makeCard('p1-5', '5')]);
    p1.extraTurns = 1;
    const p2 = makePlayer('p2', 1, [makeCard('p2-6', '6')]);
    const { engine, state } = makeControlledEngine(
      [p1, p2],
      [makeCard('dk-4', '4')],
      [makeCard('top-5', '5')],
      { phase: 'TURN_ACTION', activePlayerId: 'p1' },
    );

    engine.coupe('p1', ['p1-5']);
    expect(state.stopperId).toBe('p1');

    engine.draw('p1', 'DECK');
    engine.discardDrawn('p1');

    expect(state.activePlayerId).toBe('p2');
    expect(p1.extraTurns).toBe(0);
    engine.dispose();
  });

  it('allows coupe during POWER_KING and blocks active player coupe during TURN_DISCARD_DECISION', () => {
    const p1 = makePlayer('p1', 0, [makeCard('p1-k', 'K'), makeCard('p1-3', '3')]);
    const p2 = makePlayer('p2', 1, [makeCard('p2-k', 'K'), makeCard('p2-8', '8')]);
    const { engine, state } = makeControlledEngine(
      [p1, p2],
      [makeCard('dk-4', '4')],
      [makeCard('top-k', 'K')],
      { phase: 'POWER_KING', activePlayerId: 'p1' },
    );
    state.kingPowerOrigin = 'START_OF_TURN';

    engine.coupe('p2', ['p2-k']);
    expect(p2.pendingStartPowers).toEqual(['KING']);

    engine.coupe('p1', ['p1-k']);
    expect(p1.pendingEndPowers).toEqual(['KING']);

    engine.kingSelect('p1', 'p2', 'p2-8');
    engine.kingConfirm('p1');
    expect(state.phase).toBe('TURN_ACTION');

    engine.draw('p1', 'DECK');
    expect(() => engine.coupe('p1', ['p1-3'])).toThrowError(GameEngineError);

    engine.discardDrawn('p1');
    expect(state.phase).toBe('POWER_KING');
    expect(state.activePlayerId).toBe('p1');
    engine.kingConfirm('p1');

    expect(state.phase).toBe('POWER_KING');
    expect(state.activePlayerId).toBe('p2');
    engine.kingConfirm('p2');
    expect(state.phase).toBe('TURN_ACTION');
    expect(state.activePlayerId).toBe('p2');
    engine.dispose();
  });

  it('stacks 2 Jacks in one coupe and resolves POWER_QUEEN self-swap / 0-card / 2-card edge cases', () => {
    const p1 = makePlayer('p1', 0, [makeCard('p1-j1', 'J'), makeCard('p1-j2', 'J'), makeCard('p1-2', '2')]);
    const p2 = makePlayer('p2', 1, [makeCard('p2-5', '5'), makeCard('p2-9', '9')]);
    const { engine, state } = makeControlledEngine(
      [p1, p2],
      [makeCard('dk-3', '3'), makeCard('dk-4', '4'), makeCard('dk-5', '5')],
      [makeCard('top-j', 'J')],
      { phase: 'TURN_ACTION', activePlayerId: 'p1' },
    );

    engine.coupe('p1', ['p1-j1', 'p1-j2']);
    engine.draw('p1', 'DECK');
    engine.discardDrawn('p1');
    expect(state.activePlayerId).toBe('p1');
    expect(p1.extraTurns).toBe(1);

    engine.draw('p1', 'DECK');
    engine.discardDrawn('p1');
    expect(state.activePlayerId).toBe('p1');
    expect(p1.extraTurns).toBe(0);

    // Self-swap of opponent's two cards via POWER_QUEEN
    const { engine: eq, state: sq } = makeControlledEngine(
      [makePlayer('q1', 0, []), makePlayer('q2', 1, [makeCard('q2-a', 'A'), makeCard('q2-9', '9')])],
      [],
      [makeCard('t', '2')],
      { phase: 'TURN_DISCARD_DECISION', activePlayerId: 'q1', drawnCard: makeCard('dq', 'Q') },
    );
    eq.discardDrawn('q1');
    expect(sq.phase).toBe('POWER_QUEEN');
    expect(() =>
      eq.queenSwap('q1', { playerId: 'q2', cardInstanceId: 'q2-a' }, { playerId: 'q2', cardInstanceId: 'q2-a' }),
    ).toThrowError(GameEngineError);
    eq.queenSwap('q1', { playerId: 'q2', cardInstanceId: 'q2-a' }, { playerId: 'q2', cardInstanceId: 'q2-9' });
    expect(sq.players[1]!.hand.map((c) => c.instanceId)).toEqual(['q2-9', 'q2-a']);
    eq.dispose();
    engine.dispose();
  });

  it('never leaks hidden suit/rank, deck, drawnCard, or kingPeekTarget across any phase in sanitizeStateForPlayer', () => {
    const p1 = makePlayer('p1', 0, [makeCard('p1-1', 'A', 'HEARTS'), makeCard('p1-2', 'K', 'CLUBS')]);
    p1.peekedCardIds = ['p1-1'];
    const p2 = makePlayer('p2', 1, [makeCard('p2-1', 'Q', 'DIAMONDS'), makeCard('p2-2', '7', 'SPADES')]);
    p2.peekedCardIds = ['p2-2'];

    const { state } = makeControlledEngine(
      [p1, p2],
      [makeCard('dk-secret', '3', 'HEARTS')],
      [makeCard('disc-1', '4', 'CLUBS')],
      { phase: 'INITIAL_PEEK', activePlayerId: 'p1' },
    );

    const phases: Array<ServerGameState['phase']> = [
      'INITIAL_PEEK',
      'TURN_DISCARD_DECISION',
      'POWER_KING',
      'POWER_QUEEN',
      'ROUND_END',
      'MATCH_END',
    ];

    state.drawnCard = makeCard('drawn-secret', '9', 'DIAMONDS');
    state.kingPeekTarget = {
      playerId: 'p2',
      cardInstanceId: 'p2-1',
      card: p2.hand[0]!,
    };
    state.coupeFailReveals = {
      p2: { cardIds: ['p2-2'], expiresAt: 1000 + COUPE_FAIL_REVEAL_MS, token: 'tok' },
    };

    for (const phase of phases) {
      state.phase = phase;
      const viewP2 = sanitizeStateForPlayer(state, 'p2', 5000);
      const jsonP2 = JSON.stringify(viewP2);
      expect(jsonP2).not.toContain('dk-secret');

      if (phase !== 'ROUND_END' && phase !== 'MATCH_END') {
        expect(viewP2.drawnCard).toBeNull();
        expect(viewP2.kingPeekTarget).toBeNull();
        expect(jsonP2).not.toContain('drawn-secret');
        const p1Cards = viewP2.players.find((p) => p.id === 'p1')!.hand;
        for (const c of p1Cards) {
          expect(c.isVisible).toBe(false);
          expect(c.suit).toBeUndefined();
          expect(c.rank).toBeUndefined();
        }
      }
    }
  });

  it('completes 60 multi-round bot matches across TARGET_SCORE (50/100/200) and SINGLE_ROUND', async () => {
    const modes: Array<{ mode: 'TARGET_SCORE' | 'SINGLE_ROUND'; targetScore: TargetScoreOption }> = [
      { mode: 'TARGET_SCORE', targetScore: 50 },
      { mode: 'TARGET_SCORE', targetScore: 100 },
      { mode: 'TARGET_SCORE', targetScore: 200 },
      { mode: 'SINGLE_ROUND', targetScore: 100 },
    ];
    const diffs: BotDifficulty[] = ['EASY', 'MEDIUM', 'HARD'];

    for (let m = 0; m < 60; m++) {
      const cfg = modes[m % modes.length]!;
      const playerCount = 2 + (m % 7);
      const players = Array.from({ length: playerCount }, (_, idx) =>
        makePlayer(`b${idx}`, idx, [], true, diffs[(m + idx) % 3]!),
      );
      const state: ServerGameState = {
        roomCode: `M${m}`,
        hostId: players[0]!.id,
        config: {
          ...DEFAULT_ROOM_CONFIG,
          maxPlayers: playerCount,
          mode: cfg.mode,
          targetScore: cfg.targetScore,
          turnTimeoutSec: null,
        },
        phase: 'LOBBY',
        roundNumber: 0,
        turnNumber: 0,
        players,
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
        chatEnabled: false,
      };

      const result = await new Promise<ServerGameState>((resolve, reject) => {
        const engine = new GameEngine(
          state,
          {
            onStateChange: (updated) => {
              if (updated.phase === 'MATCH_END') {
                clearTimeout(wd);
                engine.dispose();
                resolve(updated);
              }
            },
            onFx: () => {},
          },
          { botDelayScale: 0 },
        );
        const wd = setTimeout(() => {
          engine.dispose();
          reject(new Error(`Match ${m} deadlocked at round=${state.roundNumber} turn=${state.turnNumber}`));
        }, 5000);
        engine.startGame(players[0]!.id);
      });

      expect(result.phase).toBe('MATCH_END');
      expect(result.winnerId).not.toBeNull();
    }
  });

  it('REGRESSION: bot turn with empty deck, 1 Jack in discard, stopperId !== null, and Jack in hand must terminate without infinite extraTurn loop', async () => {
    const p1 = makePlayer('b1', 0, [makeCard('b1-a', 'A')], true, 'HARD');
    const p2 = makePlayer('b2', 1, [makeCard('b2-j', 'J'), makeCard('b2-5', '5')], true, 'MEDIUM');
    const state: ServerGameState = {
      roomCode: 'DEADJ',
      hostId: 'b1',
      config: { ...DEFAULT_ROOM_CONFIG, maxPlayers: 2, mode: 'SINGLE_ROUND', turnTimeoutSec: null },
      phase: 'POWER_KING',
      roundNumber: 1,
      turnNumber: 5,
      players: [p1, p2],
      deck: [],
      discardPile: [makeCard('d-j', 'J')],
      activePlayerId: 'b2',
      drawnCard: null,
      drawnFromDiscard: false,
      kingPeekTarget: null,
      kingPowerOrigin: 'START_OF_TURN',
      stopperId: 'b1',
      phaseDeadlineAt: null,
      coupeFailReveals: {},
      roundResults: null,
      winnerId: null,
      chatEnabled: false,
    };

    const done = await new Promise<'RESOLVED' | 'DEADLOCK'>((resolve) => {
      const engine = new GameEngine(
        state,
        {
          onStateChange: (updated) => {
            if (updated.phase === 'ROUND_END' || updated.phase === 'MATCH_END') {
              clearTimeout(wd);
              engine.dispose();
              resolve('RESOLVED');
            }
          },
          onFx: () => {},
        },
        { botDelayScale: 0 },
      );
      const wd = setTimeout(() => {
        engine.dispose();
        resolve('DEADLOCK');
      }, 500);
      engine.kingConfirm('b2');
    });

    expect(done).toBe('RESOLVED');
  });

  it('rejects ENABLE_TEST_AUTH when NODE_ENV === production', async () => {
    const env = loadEnv({
      NODE_ENV: 'production',
      ENABLE_TEST_AUTH: 'true',
      TEST_AUTH_SECRET: 'secret123',
    });
    expect(env.isProduction).toBe(true);
    expect(env.enableTestAuth).toBe(false);
    expect(env.testAuthSecret).toBeNull();

    const tok = signTestAuthToken('u1', 'Alice', 'secret123');
    await expect(authenticateSocketToken(tok, { env, supabaseAdmin: null })).rejects.toThrow();
  });
});
