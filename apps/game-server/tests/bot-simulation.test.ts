import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ROOM_CONFIG,
  type BotDifficulty,
  type GameFxEvent,
  type PlayerState,
  type ServerGameState,
} from '@carte52/shared';
import {
  BOT_COUPE_ERROR_RATES,
  BOT_RETENTION_RATES,
  BotBrain,
} from '../src/bot-brain.js';
import { GameEngine } from '../src/game-engine.js';
import { sanitizeStateForPlayer } from '../src/sanitizer.js';

function createBotPlayer(
  index: number,
  difficulty: BotDifficulty,
): PlayerState {
  return {
    id: `bot-${index}`,
    name: `Bot-${index}-${difficulty}`,
    avatarUrl: null,
    cardBack: 'emerald_gold',
    seatIndex: index,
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
}

async function runSingleBotRound(
  playerCount: number,
  difficulties: BotDifficulty[],
  roundIndex: number,
): Promise<ServerGameState> {
  const players = Array.from({ length: playerCount }, (_, idx) =>
    createBotPlayer(idx, difficulties[idx % difficulties.length]!),
  );

  const state: ServerGameState = {
    roomCode: `SIM${roundIndex}`,
    hostId: players[0]!.id,
    config: {
      ...DEFAULT_ROOM_CONFIG,
      maxPlayers: playerCount,
      mode: 'SINGLE_ROUND',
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

  return await new Promise<ServerGameState>((resolve, reject) => {
    const engine = new GameEngine(
      state,
      {
        onStateChange: (updated) => {
          if (updated.phase === 'ROUND_END' || updated.phase === 'MATCH_END') {
            clearTimeout(watchdog);
            engine.dispose();
            resolve(updated);
          }
        },
        onFx: () => {},
      },
      { botDelayScale: 0 },
    );

    const watchdog = setTimeout(() => {
      engine.dispose();
      reject(
        new Error(
          `Simulation deadlock on round ${roundIndex} (players=${playerCount}, phase=${state.phase}, turn=${state.turnNumber})`,
        ),
      );
    }, 5000);

    try {
      engine.startGame(players[0]!.id);
    } catch (err) {
      clearTimeout(watchdog);
      engine.dispose();
      reject(err);
    }
  });
}

describe('BotBrain & 100-round multi-bot simulation', () => {
  it('completes 100 full rounds across 2..8 bots (EASY/MEDIUM/HARD) with 0 deadlocks and 0 exceptions', async () => {
    const difficulties: BotDifficulty[] = ['EASY', 'MEDIUM', 'HARD'];

    for (let round = 0; round < 100; round++) {
      const playerCount = 2 + (round % 7); // cycles 2, 3, 4, 5, 6, 7, 8
      const rotated = [
        difficulties[round % 3]!,
        difficulties[(round + 1) % 3]!,
        difficulties[(round + 2) % 3]!,
      ];

      const finalState = await runSingleBotRound(playerCount, rotated, round);
      expect(finalState.phase).toBe('MATCH_END');
      expect(finalState.roundResults).not.toBeNull();
      expect(finalState.roundResults!.length).toBe(playerCount);
      expect(finalState.winnerId).not.toBeNull();
    }
  });

  it('uses observable-only memory (never sees unpeeked opponent cards) and respects retention/Queen/error rules', () => {
    expect(BOT_RETENTION_RATES).toEqual({
      EASY: 0.78,
      MEDIUM: 0.92,
      HARD: 0.99,
    });
    expect(BOT_COUPE_ERROR_RATES).toEqual({
      EASY: 0.1,
      MEDIUM: 0.03,
      HARD: 0.0,
    });

    const p1 = createBotPlayer(0, 'HARD');
    const p2 = createBotPlayer(1, 'EASY');
    p1.hand = [
      { instanceId: 'b1-c1', suit: 'HEARTS', rank: 'A' },
      { instanceId: 'b1-c2', suit: 'CLUBS', rank: '9' },
    ];
    p1.peekedCardIds = ['b1-c1'];
    p2.hand = [
      { instanceId: 'b2-c1', suit: 'SPADES', rank: 'Q' },
      { instanceId: 'b2-c2', suit: 'DIAMONDS', rank: '3' },
    ];

    const serverState: ServerGameState = {
      roomCode: 'MEM123',
      hostId: p1.id,
      config: { ...DEFAULT_ROOM_CONFIG },
      phase: 'INITIAL_PEEK',
      roundNumber: 1,
      turnNumber: 1,
      players: [p1, p2],
      deck: [],
      discardPile: [{ instanceId: 'disc-1', suit: 'CLUBS', rank: 'A' }],
      activePlayerId: p1.id,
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

    const brain = new BotBrain(() => 0.5);
    const sanitizedForHard = sanitizeStateForPlayer(serverState, p1.id);
    brain.observeState(p1.id, sanitizedForHard);

    // HARD bot ONLY knows b1-c1 (its peeked card), NEVER b1-c2 or p2's hidden cards
    const memHard = brain.getMemorySnapshot(p1.id);
    expect(memHard.has('b1-c1')).toBe(true);
    expect(memHard.has('b1-c2')).toBe(false);
    expect(memHard.has('b2-c1')).toBe(false);
    expect(memHard.has('b2-c2')).toBe(false);

    // HARD bot coupe error rate is 0%
    serverState.phase = 'TURN_ACTION';
    const hardView = sanitizeStateForPlayer(serverState, p1.id);
    expect(brain.decideCoupe(p1.id, hardView, 'HARD')).toEqual(['b1-c1']);

    // QUEEN_SWAP clears EASY memory for swapped IDs while HARD keeps tracking
    const easyBrain = new BotBrain(() => 0.5);
    const easyView = sanitizeStateForPlayer(
      {
        ...serverState,
        phase: 'INITIAL_PEEK',
        players: [
          p1,
          { ...p2, peekedCardIds: ['b2-c1'] },
        ],
      },
      p2.id,
    );
    easyBrain.observeState(p2.id, easyView);
    expect(easyBrain.getMemorySnapshot(p2.id).has('b2-c1')).toBe(true);

    const queenFx: GameFxEvent = {
      type: 'QUEEN_SWAP',
      playerId: p1.id,
      first: { playerId: p1.id, cardInstanceId: 'b1-c1' },
      second: { playerId: p2.id, cardInstanceId: 'b2-c1' },
    };

    brain.observeFx(p1.id, queenFx, 'HARD', 2);
    easyBrain.observeFx(p2.id, queenFx, 'EASY', 2);

    expect(brain.getMemorySnapshot(p1.id).has('b1-c1')).toBe(true);
    expect(easyBrain.getMemorySnapshot(p2.id).has('b2-c1')).toBe(false);
  });
});
