import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ROOM_CONFIG,
  type Card,
  type PlayerState,
  type ServerGameState,
} from '@carte52/shared';
import { sanitizeStateForPlayer } from '../src/sanitizer.js';

function makeCard(id: string, rank: Card['rank'], suit: Card['suit'] = 'SPADES'): Card {
  return { instanceId: id, rank, suit };
}

function makePlayer(overrides: Partial<PlayerState> & { id: string; seatIndex: number }): PlayerState {
  return {
    name: `Player-${overrides.id}`,
    avatarUrl: null,
    cardBack: 'classic_red',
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
    ...overrides,
  };
}

function makeBaseState(overrides: Partial<ServerGameState> = {}): ServerGameState {
  const p1 = makePlayer({
    id: 'p1',
    seatIndex: 0,
    hand: [
      makeCard('p1-c1', 'A', 'HEARTS'),
      makeCard('p1-c2', 'K', 'DIAMONDS'),
      makeCard('p1-c3', '7', 'CLUBS'),
      makeCard('p1-c4', '10', 'SPADES'),
    ],
    peekedCardIds: ['p1-c1', 'p1-c3'],
  });
  const p2 = makePlayer({
    id: 'p2',
    seatIndex: 1,
    hand: [
      makeCard('p2-c1', 'Q', 'HEARTS'),
      makeCard('p2-c2', '5', 'CLUBS'),
      makeCard('p2-c3', '9', 'DIAMONDS'),
      makeCard('p2-c4', 'J', 'SPADES'),
    ],
    peekedCardIds: ['p2-c2', 'p2-c4'],
  });

  return {
    roomCode: 'ABC234',
    hostId: 'p1',
    config: { ...DEFAULT_ROOM_CONFIG },
    phase: 'TURN_ACTION',
    roundNumber: 1,
    turnNumber: 1,
    players: [p1, p2],
    deck: [
      makeCard('deck-1', '2', 'HEARTS'),
      makeCard('deck-2', '3', 'CLUBS'),
    ],
    discardPile: [
      makeCard('disc-1', '4', 'DIAMONDS'),
      makeCard('disc-2', '8', 'SPADES'),
    ],
    activePlayerId: 'p1',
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
    ...overrides,
  };
}

describe('sanitizeStateForPlayer (anti-cheat)', () => {
  it('never leaks deck, discardPile history, or server-only player fields', () => {
    const state = makeBaseState();
    const client = sanitizeStateForPlayer(state, 'p1', 1000);

    expect('deck' in client).toBe(false);
    expect('discardPile' in client).toBe(false);
    expect(client.deckCount).toBe(2);
    expect(client.discardCount).toBe(2);
    expect(client.topDiscard).toEqual(makeCard('disc-2', '8', 'SPADES'));

    for (const p of client.players) {
      expect('peekedCardIds' in p).toBe(false);
      expect('pendingStartPowers' in p).toBe(false);
      expect('pendingEndPowers' in p).toBe(false);
      expect('disconnectedAt' in p).toBe(false);
    }
  });

  it('strips suit and rank from all hidden cards in normal play', () => {
    const state = makeBaseState({ phase: 'TURN_ACTION' });
    const clientForP1 = sanitizeStateForPlayer(state, 'p1', 1000);

    for (const p of clientForP1.players) {
      for (const card of p.hand) {
        expect(card.isVisible).toBe(false);
        expect(card.suit).toBeUndefined();
        expect(card.rank).toBeUndefined();
        expect('suit' in card).toBe(false);
        expect('rank' in card).toBe(false);
      }
    }
  });

  it('reveals ONLY viewer own peekedCardIds during INITIAL_PEEK and never opponent peeked cards', () => {
    const state = makeBaseState({ phase: 'INITIAL_PEEK' });

    const forP1 = sanitizeStateForPlayer(state, 'p1', 1000);
    const p1Self = forP1.players.find((p) => p.id === 'p1')!;
    const p1Opp = forP1.players.find((p) => p.id === 'p2')!;

    expect(p1Self.hand[0]).toEqual({
      instanceId: 'p1-c1',
      suit: 'HEARTS',
      rank: 'A',
      isVisible: true,
    });
    expect(p1Self.hand[1]).toEqual({ instanceId: 'p1-c2', isVisible: false });
    expect(p1Self.hand[2]).toEqual({
      instanceId: 'p1-c3',
      suit: 'CLUBS',
      rank: '7',
      isVisible: true,
    });
    expect(p1Self.hand[3]).toEqual({ instanceId: 'p1-c4', isVisible: false });

    for (const oppCard of p1Opp.hand) {
      expect(oppCard.isVisible).toBe(false);
      expect('suit' in oppCard).toBe(false);
      expect('rank' in oppCard).toBe(false);
    }
  });

  it('exposes drawnCard ONLY to activePlayerId during TURN_DISCARD_DECISION', () => {
    const drawn = makeCard('drawn-1', 'K', 'HEARTS');
    const state = makeBaseState({
      phase: 'TURN_DISCARD_DECISION',
      activePlayerId: 'p1',
      drawnCard: drawn,
    });

    const forActive = sanitizeStateForPlayer(state, 'p1', 1000);
    const forOpponent = sanitizeStateForPlayer(state, 'p2', 1000);

    expect(forActive.drawnCard).toEqual(drawn);
    expect(forOpponent.drawnCard).toBeNull();
  });

  it('exposes kingPeekTarget ONLY to activePlayerId during POWER_KING', () => {
    const targetCard = makeCard('p2-c1', 'Q', 'HEARTS');
    const state = makeBaseState({
      phase: 'POWER_KING',
      activePlayerId: 'p1',
      kingPeekTarget: {
        playerId: 'p2',
        cardInstanceId: 'p2-c1',
        card: targetCard,
      },
    });

    const forActive = sanitizeStateForPlayer(state, 'p1', 1000);
    const forOpponent = sanitizeStateForPlayer(state, 'p2', 1000);

    expect(forActive.kingPeekTarget).toEqual({
      playerId: 'p2',
      cardInstanceId: 'p2-c1',
      card: targetCard,
    });
    expect(forOpponent.kingPeekTarget).toBeNull();
  });

  it('reveals coupeFailReveals to all players only before expiresAt (1200ms)', () => {
    const state = makeBaseState({
      phase: 'TURN_ACTION',
      coupeFailReveals: {
        p2: {
          cardIds: ['p2-c1', 'p2-c3'],
          expiresAt: 2200,
          token: 'tok-p2',
        },
      },
    });

    const beforeExpiry = sanitizeStateForPlayer(state, 'p1', 2199);
    const p2Before = beforeExpiry.players.find((p) => p.id === 'p2')!;
    expect(p2Before.hand[0]).toEqual({
      instanceId: 'p2-c1',
      suit: 'HEARTS',
      rank: 'Q',
      isVisible: true,
    });
    expect(p2Before.hand[1]).toEqual({ instanceId: 'p2-c2', isVisible: false });
    expect(p2Before.hand[2]).toEqual({
      instanceId: 'p2-c3',
      suit: 'DIAMONDS',
      rank: '9',
      isVisible: true,
    });

    const atExpiry = sanitizeStateForPlayer(state, 'p1', 2200);
    const p2AtExpiry = atExpiry.players.find((p) => p.id === 'p2')!;
    for (const card of p2AtExpiry.hand) {
      expect(card.isVisible).toBe(false);
      expect('suit' in card).toBe(false);
      expect('rank' in card).toBe(false);
    }
  });

  it('reveals all cards in ROUND_END and MATCH_END', () => {
    for (const phase of ['ROUND_END', 'MATCH_END'] as const) {
      const state = makeBaseState({ phase });
      const client = sanitizeStateForPlayer(state, 'p1', 1000);
      for (const p of client.players) {
        for (const card of p.hand) {
          expect(card.isVisible).toBe(true);
          expect(card.suit).toBeDefined();
          expect(card.rank).toBeDefined();
        }
      }
    }
  });
});
