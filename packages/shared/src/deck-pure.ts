import { RANKS, SUITS } from './constants.js';
import type { Card } from './types.js';

export function computeNumDecks(playerCount: number): number {
  if (!Number.isInteger(playerCount) || playerCount < 1) {
    throw new RangeError(
      `playerCount must be an integer >= 1, got ${playerCount}`,
    );
  }
  return Math.max(1, Math.floor(playerCount / 2));
}

export function shuffleWithRandomInt<T>(
  items: readonly T[],
  randomIntFn: (min: number, maxExclusive: number) => number,
): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = randomIntFn(0, i + 1);
    const temp = arr[i]!;
    arr[i] = arr[j]!;
    arr[j] = temp;
  }
  return arr;
}

export function createDeckWithRng(
  playerCount: number,
  randomIntFn: (min: number, maxExclusive: number) => number,
  createIdFn: () => string,
): Card[] {
  const numDecks = computeNumDecks(playerCount);
  const cards: Card[] = [];

  for (let deckIdx = 0; deckIdx < numDecks; deckIdx++) {
    for (const suit of SUITS) {
      for (const rank of RANKS) {
        cards.push({
          instanceId: createIdFn(),
          suit,
          rank,
        });
      }
    }
  }

  return shuffleWithRandomInt(cards, randomIntFn);
}
