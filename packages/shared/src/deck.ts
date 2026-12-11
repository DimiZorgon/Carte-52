import { randomInt, randomUUID } from 'node:crypto';
import {
  computeNumDecks,
  createDeckWithRng,
  shuffleWithRandomInt,
} from './deck-pure.js';
import type { Card } from './types.js';

export { computeNumDecks, createDeckWithRng, shuffleWithRandomInt };

export function createShuffledDeck(playerCount: number): Card[] {
  return createDeckWithRng(
    playerCount,
    (min, maxExclusive) => randomInt(min, maxExclusive),
    () => randomUUID(),
  );
}

export function shuffleDiscardWithCrypto(cards: readonly Card[]): Card[] {
  return shuffleWithRandomInt(cards, (min, maxExclusive) =>
    randomInt(min, maxExclusive),
  );
}
