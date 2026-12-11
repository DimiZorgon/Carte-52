import type { Card, Rank, RoundPlayerResult } from './types.js';

const RANK_POINTS: Record<Rank, number> = {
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

export function getCardPoints(rank: Rank): number {
  return RANK_POINTS[rank];
}

export function computeHandScore(
  cards: ReadonlyArray<Pick<Card, 'rank'>>,
): number {
  let total = 0;
  for (const card of cards) {
    total += getCardPoints(card.rank);
  }
  return total;
}

export function computeRightDistance(
  seatIndex: number,
  stopperSeatIndex: number,
  playerCount: number,
): number {
  if (!Number.isInteger(playerCount) || playerCount < 1) {
    throw new RangeError(`playerCount must be an integer >= 1, got ${playerCount}`);
  }
  if (seatIndex === stopperSeatIndex) {
    return playerCount;
  }
  return (((stopperSeatIndex - seatIndex) % playerCount) + playerCount) % playerCount;
}

export interface RankableRoundPlayer {
  id: string;
  name: string;
  seatIndex: number;
  hand: Card[];
  totalScore: number;
}

export function rankRoundPlayers(
  players: ReadonlyArray<RankableRoundPlayer>,
  stopperId: string,
): RoundPlayerResult[] {
  if (players.length === 0) {
    return [];
  }

  // Normalize positional seat indices 0..N-1 ordered by seatIndex ascending
  const orderedBySeat = [...players].sort((a, b) => a.seatIndex - b.seatIndex);
  const positionalById = new Map<string, number>();
  orderedBySeat.forEach((p, posIndex) => {
    positionalById.set(p.id, posIndex);
  });

  const normalizedStopperSeat = positionalById.get(stopperId);
  if (normalizedStopperSeat === undefined) {
    throw new Error(`Stopper "${stopperId}" not found in round players`);
  }

  const playerCount = players.length;

  const entries = players.map((player) => {
    const normalizedSeat = positionalById.get(player.id)!;
    const rawScore = computeHandScore(player.hand);
    const rightDistance = computeRightDistance(
      normalizedSeat,
      normalizedStopperSeat,
      playerCount,
    );

    return {
      player,
      rawScore,
      handLength: player.hand.length,
      rightDistance,
    };
  });

  entries.sort((a, b) => {
    if (a.rawScore !== b.rawScore) {
      return a.rawScore - b.rawScore;
    }
    if (a.handLength !== b.handLength) {
      return a.handLength - b.handLength;
    }
    return a.rightDistance - b.rightDistance;
  });

  const winnerId = entries[0]!.player.id;
  const stopperLost = winnerId !== stopperId;

  return entries.map((entry, index) => {
    const isStopper = entry.player.id === stopperId;
    const stopDoubled = isStopper && stopperLost;
    const finalRoundScore = stopDoubled ? entry.rawScore * 2 : entry.rawScore;

    return {
      playerId: entry.player.id,
      name: entry.player.name,
      seatIndex: entry.player.seatIndex,
      rank: index + 1,
      hand: entry.player.hand,
      rawScore: entry.rawScore,
      finalRoundScore,
      totalScore: entry.player.totalScore + finalRoundScore,
      rightDistance: entry.rightDistance,
      isStopper,
      stopDoubled,
    };
  });
}
