import { describe, expect, it } from 'vitest';
import {
  AdditionStrategy,
  FEATURE_FLAGS,
  IdenticalRankStrategy,
  getCoupeStrategy,
  type Card,
  type Rank,
  type Suit,
} from '../src/index.js';

function card(rank: Rank, suit: Suit = 'HEARTS', id?: string): Card {
  return {
    instanceId: id ?? `${suit}-${rank}-${Math.random()}`,
    suit,
    rank,
  };
}

describe('IdenticalRankStrategy', () => {
  const strategy = new IdenticalRankStrategy();

  it('accepts 1 card matching topDiscard rank across suits', () => {
    const top = card('7', 'SPADES');
    expect(strategy.validate([card('7', 'HEARTS')], top)).toBe(true);
  });

  it('accepts N cards all matching topDiscard rank', () => {
    const top = card('Q', 'CLUBS');
    expect(
      strategy.validate(
        [card('Q', 'HEARTS'), card('Q', 'DIAMONDS'), card('Q', 'SPADES')],
        top,
      ),
    ).toBe(true);
  });

  it('rejects empty selection', () => {
    const top = card('5', 'CLUBS');
    expect(strategy.validate([], top)).toBe(false);
  });

  it('rejects if even 1 selected card does not match topDiscard rank', () => {
    const top = card('9', 'DIAMONDS');
    expect(
      strategy.validate([card('9', 'HEARTS'), card('8', 'HEARTS')], top),
    ).toBe(false);
    expect(strategy.validate([card('10', 'DIAMONDS')], top)).toBe(false);
  });
});

describe('AdditionStrategy V2 hook & getCoupeStrategy', () => {
  it('keeps ADDITION_COUPE_ENABLED disabled in V1 and AdditionStrategy inactive', () => {
    expect(FEATURE_FLAGS.ADDITION_COUPE_ENABLED).toBe(false);
    const addition = new AdditionStrategy();
    expect(addition.name).toBe('AdditionStrategy');
    expect(
      addition.validate([card('2', 'HEARTS'), card('3', 'CLUBS')], card('5', 'SPADES')),
    ).toBe(false);
  });

  it('returns IdenticalRankStrategy in V1 regardless of allowAdditions flag', () => {
    expect(getCoupeStrategy(false)).toBeInstanceOf(IdenticalRankStrategy);
    expect(getCoupeStrategy(true)).toBeInstanceOf(IdenticalRankStrategy);
  });
});
