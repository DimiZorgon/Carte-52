import { describe, expect, it } from 'vitest';
import {
  RANKS,
  SUITS,
  computeHandScore,
  getCardPoints,
  computeRightDistance,
  rankRoundPlayers,
  type Card,
  type Rank,
  type Suit,
} from '../src/index.js';

function card(rank: Rank, suit: Suit = 'SPADES', id?: string): Card {
  return {
    instanceId: id ?? `${suit}-${rank}-${Math.random()}`,
    suit,
    rank,
  };
}

describe('getCardPoints & computeHandScore', () => {
  it('assigns exact points for every rank with no red/black suit distinction', () => {
    const expected: Record<Rank, number> = {
      A: 1,
      '2': 2,
      '3': 3,
      '4': 4,
      '5': 5,
      '6': 6,
      '7': 7,
      '8': 8,
      '9': 9,
      '10': 0,
      J: 10,
      Q: 10,
      K: 10,
    };

    for (const rank of RANKS) {
      for (const suit of SUITS) {
        expect(getCardPoints(rank)).toBe(expected[rank]);
        expect(computeHandScore([card(rank, suit)])).toBe(expected[rank]);
      }
    }
  });

  it('computes total hand score correctly including 10 = 0 pts', () => {
    expect(
      computeHandScore([card('10', 'HEARTS'), card('A', 'CLUBS'), card('K', 'DIAMONDS')]),
    ).toBe(11);
    expect(computeHandScore([])).toBe(0);
    expect(computeHandScore([card('10'), card('10', 'DIAMONDS')])).toBe(0);
  });
});

describe('computeRightDistance', () => {
  it('returns N for the stopper and clockwise right distance modulo N for others', () => {
    // N = 4, stopper at seat 2
    expect(computeRightDistance(2, 2, 4)).toBe(4);
    expect(computeRightDistance(1, 2, 4)).toBe(1);
    expect(computeRightDistance(0, 2, 4)).toBe(2);
    expect(computeRightDistance(3, 2, 4)).toBe(3);

    // N = 5, stopper at seat 0
    expect(computeRightDistance(0, 0, 5)).toBe(5);
    expect(computeRightDistance(4, 0, 5)).toBe(1);
    expect(computeRightDistance(3, 0, 5)).toBe(2);
    expect(computeRightDistance(2, 0, 5)).toBe(3);
    expect(computeRightDistance(1, 0, 5)).toBe(4);
  });

  it('throws on invalid playerCount', () => {
    expect(() => computeRightDistance(0, 0, 0)).toThrow(RangeError);
  });
});

describe('rankRoundPlayers', () => {
  it('does not double stopper when stopper finishes strictly #1', () => {
    const players = [
      { id: 'p0', name: 'Alice', seatIndex: 0, hand: [card('A'), card('2')], totalScore: 10 }, // 3
      { id: 'p1', name: 'Bob', seatIndex: 1, hand: [card('5'), card('6')], totalScore: 20 }, // 11
      { id: 'p2', name: 'Carol', seatIndex: 2, hand: [card('10'), card('K')], totalScore: 5 }, // 10
    ];

    const results = rankRoundPlayers(players, 'p0');
    expect(results.map((r) => r.playerId)).toEqual(['p0', 'p2', 'p1']);
    expect(results[0]).toMatchObject({
      playerId: 'p0',
      rank: 1,
      rawScore: 3,
      finalRoundScore: 3,
      totalScore: 13,
      rightDistance: 3,
      isStopper: true,
      stopDoubled: false,
    });
    expect(results[1]!.stopDoubled).toBe(false);
    expect(results[2]!.stopDoubled).toBe(false);
  });

  it('breaks ties on rawScore by fewer cards in hand (hand.length)', () => {
    const players = [
      {
        id: 'p0',
        name: 'Alice',
        seatIndex: 0,
        hand: [card('2'), card('3')], // rawScore 5, 2 cards
        totalScore: 0,
      },
      {
        id: 'p1',
        name: 'Bob',
        seatIndex: 1,
        hand: [card('5'), card('10'), card('10')], // rawScore 5, 3 cards
        totalScore: 0,
      },
      {
        id: 'p2',
        name: 'Carol',
        seatIndex: 2,
        hand: [card('5')], // rawScore 5, 1 card -> wins tie!
        totalScore: 0,
      },
    ];

    const results = rankRoundPlayers(players, 'p2');
    expect(results.map((r) => r.playerId)).toEqual(['p2', 'p0', 'p1']);
    expect(results[0]!.stopDoubled).toBe(false);
  });

  it('breaks ties on rawScore and hand.length by rightDistance and doubles stopper when stopper loses tie', () => {
    // 4 players, stopper at seat 2, all have 5 pts and 1 card
    const players = [
      { id: 'p0', name: 'Seat0', seatIndex: 0, hand: [card('5')], totalScore: 10 }, // rightDist = 2
      { id: 'p1', name: 'Seat1', seatIndex: 1, hand: [card('5')], totalScore: 20 }, // rightDist = 1 -> wins!
      { id: 'p2', name: 'Stopper', seatIndex: 2, hand: [card('5')], totalScore: 30 }, // rightDist = 4 -> loses tie & doubled!
      { id: 'p3', name: 'Seat3', seatIndex: 3, hand: [card('5')], totalScore: 40 }, // rightDist = 3
    ];

    const results = rankRoundPlayers(players, 'p2');
    expect(results.map((r) => r.playerId)).toEqual(['p1', 'p0', 'p3', 'p2']);

    const stopperResult = results.find((r) => r.playerId === 'p2')!;
    expect(stopperResult.rank).toBe(4);
    expect(stopperResult.rightDistance).toBe(4);
    expect(stopperResult.rawScore).toBe(5);
    expect(stopperResult.finalRoundScore).toBe(10); // doubled!
    expect(stopperResult.totalScore).toBe(40);
    expect(stopperResult.stopDoubled).toBe(true);

    expect(results[0]!.stopDoubled).toBe(false);
    expect(results[0]!.finalRoundScore).toBe(5);
  });

  it('doubles stopper rawScore when another player has strictly lower rawScore', () => {
    const players = [
      { id: 'p0', name: 'Winner', seatIndex: 0, hand: [card('10'), card('A')], totalScore: 0 }, // 1
      { id: 'p1', name: 'Stopper', seatIndex: 1, hand: [card('8'), card('7')], totalScore: 15 }, // 15 -> 30
    ];

    const results = rankRoundPlayers(players, 'p1');
    expect(results[0]!.playerId).toBe('p0');
    expect(results[1]).toMatchObject({
      playerId: 'p1',
      rank: 2,
      rawScore: 15,
      finalRoundScore: 30,
      totalScore: 45,
      isStopper: true,
      stopDoubled: true,
    });
  });

  it('normalizes non-contiguous seatIndex values positionally 0..N-1', () => {
    const players = [
      { id: 'a', name: 'A', seatIndex: 1, hand: [card('4')], totalScore: 0 }, // pos 0, dist to pos 1 = 1
      { id: 'b', name: 'B', seatIndex: 4, hand: [card('4')], totalScore: 0 }, // pos 1 (stopper), dist = 3
      { id: 'c', name: 'C', seatIndex: 7, hand: [card('4')], totalScore: 0 }, // pos 2, dist to pos 1 = 2
    ];

    const results = rankRoundPlayers(players, 'b');
    expect(results.map((r) => r.playerId)).toEqual(['a', 'c', 'b']);
    expect(results.map((r) => r.rightDistance)).toEqual([1, 2, 3]);
    expect(results.map((r) => r.seatIndex)).toEqual([1, 7, 4]);
    expect(results[2]!.stopDoubled).toBe(true);
    expect(results[2]!.finalRoundScore).toBe(8);
  });
});
