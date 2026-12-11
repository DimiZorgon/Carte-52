import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  computeNumDecks,
  createDeckWithRng,
  createShuffledDeck,
  shuffleDiscardWithCrypto,
  shuffleWithRandomInt,
} from '../src/deck.js';

describe('computeNumDecks', () => {
  it('follows max(1, floor(playerCount / 2)) for 2 to 8 players', () => {
    const actual = [2, 3, 4, 5, 6, 7, 8].map((n) => computeNumDecks(n));
    expect(actual).toEqual([1, 1, 2, 2, 3, 3, 4]);
  });

  it('throws for invalid player counts', () => {
    expect(() => computeNumDecks(0)).toThrow(RangeError);
    expect(() => computeNumDecks(-2)).toThrow(RangeError);
    expect(() => computeNumDecks(2.5)).toThrow(RangeError);
  });
});

describe('createShuffledDeck', () => {
  it('creates exact 52*numDecks cards with unique UUID v4 instanceIds and no Jokers', () => {
    const uuidV4Regex =
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

    for (let players = 2; players <= 8; players++) {
      const expectedDecks = computeNumDecks(players);
      const deck = createShuffledDeck(players);
      expect(deck).toHaveLength(expectedDecks * 52);

      const ids = new Set<string>();
      const countsBySuitRank = new Map<string, number>();

      for (const c of deck) {
        expect(c.instanceId).toMatch(uuidV4Regex);
        ids.add(c.instanceId);
        const key = `${c.suit}:${c.rank}`;
        countsBySuitRank.set(key, (countsBySuitRank.get(key) ?? 0) + 1);
      }

      expect(ids.size).toBe(deck.length);
      expect(countsBySuitRank.size).toBe(52);
      for (const count of countsBySuitRank.values()) {
        expect(count).toBe(expectedDecks);
      }
    }
  });
});

describe('shuffleWithRandomInt & createDeckWithRng', () => {
  it('does not mutate input and produces deterministic output with deterministic RNG', () => {
    const original = [1, 2, 3, 4, 5];
    const shuffled = shuffleWithRandomInt(original, (min) => min);
    expect(original).toEqual([1, 2, 3, 4, 5]);
    expect(shuffled).toEqual([2, 3, 4, 5, 1]);
  });

  it('createDeckWithRng works cleanly without node:crypto', () => {
    let seq = 0;
    const deck = createDeckWithRng(
      2,
      (min, max) => (min + max - 1) % max,
      () => `id-${++seq}`,
    );
    expect(deck).toHaveLength(52);
    expect(new Set(deck.map((c) => c.instanceId)).size).toBe(52);
  });

  it('shuffleDiscardWithCrypto preserves all cards', () => {
    const deck = createShuffledDeck(2);
    const subset = deck.slice(0, 15);
    const reshuffled = shuffleDiscardWithCrypto(subset);
    expect(reshuffled).toHaveLength(15);
    expect(new Set(reshuffled.map((c) => c.instanceId))).toEqual(
      new Set(subset.map((c) => c.instanceId)),
    );
  });

  it('browser-safe src/index.ts has zero node:crypto import', () => {
    const indexSrc = readFileSync(
      resolve(import.meta.dirname, '../src/index.ts'),
      'utf8',
    );
    expect(indexSrc).not.toContain('node:crypto');
    expect(indexSrc).not.toContain('./deck.js');
  });
});
