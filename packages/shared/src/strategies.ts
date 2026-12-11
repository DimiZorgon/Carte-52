import { FEATURE_FLAGS } from './constants.js';
import type { Card } from './types.js';

export interface CoupeValidationStrategy {
  readonly name: string;
  validate(selectedCards: readonly Card[], topDiscard: Card): boolean;
}

export class IdenticalRankStrategy implements CoupeValidationStrategy {
  readonly name = 'IdenticalRankStrategy';

  validate(selectedCards: readonly Card[], topDiscard: Card): boolean {
    if (selectedCards.length < 1) {
      return false;
    }
    return selectedCards.every((card) => card.rank === topDiscard.rank);
  }
}

export class AdditionStrategy implements CoupeValidationStrategy {
  readonly name = 'AdditionStrategy';

  validate(_selectedCards: readonly Card[], _topDiscard: Card): boolean {
    if (!FEATURE_FLAGS.ADDITION_COUPE_ENABLED) {
      // V2 hook: sum of ranks equals topDiscard rank
      return false;
    }
    // V2 implementation placeholder when ADDITION_COUPE_ENABLED is enabled
    return false;
  }
}

export function getCoupeStrategy(
  allowAdditions: boolean,
): CoupeValidationStrategy {
  if (FEATURE_FLAGS.ADDITION_COUPE_ENABLED && allowAdditions) {
    return new AdditionStrategy();
  }
  return new IdenticalRankStrategy();
}
