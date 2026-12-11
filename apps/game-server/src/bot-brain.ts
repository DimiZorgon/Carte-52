import {
  getCardPoints,
  type BotDifficulty,
  type Card,
  type ClientGameState,
  type GameFxEvent,
  type Rank,
  type SanitizedPlayerState,
  type Suit,
} from '@carte52/shared';

export interface BotMemoryEntry {
  rank: Rank;
  suit: Suit;
  lastSeenTurn: number;
}

export type BotTurnAction =
  | { type: 'CALL_STOP' }
  | { type: 'DRAW_DECK' }
  | { type: 'DRAW_DISCARD'; targetCardInstanceId?: string };

export type BotDiscardDecision =
  | { type: 'DISCARD_DRAWN' }
  | { type: 'SWAP_DRAWN'; targetCardInstanceId: string };

export interface BotQueenSwapChoice {
  first: { playerId: string; cardInstanceId: string };
  second: { playerId: string; cardInstanceId: string };
}

export const BOT_RETENTION_RATES: Record<BotDifficulty, number> = {
  EASY: 0.78,
  MEDIUM: 0.92,
  HARD: 0.99,
};

export const BOT_ACTION_DELAY_MS: Record<BotDifficulty, readonly [number, number]> = {
  EASY: [1200, 2200],
  MEDIUM: [800, 1500],
  HARD: [500, 1000],
};

export const BOT_COUPE_DELAY_MS: Record<BotDifficulty, readonly [number, number]> = {
  EASY: [900, 1600],
  MEDIUM: [550, 1000],
  HARD: [300, 650],
};

export const BOT_COUPE_ERROR_RATES: Record<BotDifficulty, number> = {
  EASY: 0.1,
  MEDIUM: 0.03,
  HARD: 0.0,
};

const UNKNOWN_CARD_EXPECTED_POINTS = 5.5;

export class BotBrain {
  private readonly memories = new Map<string, Map<string, BotMemoryEntry>>();
  private readonly roundTracker = new Map<string, number>();
  private readonly drawnSourceTracker = new Map<string, 'DECK' | 'DISCARD'>();
  private readonly lastTopDiscard = new Map<string, Card | null>();
  private readonly rng: () => number;

  constructor(rng: () => number = Math.random) {
    this.rng = rng;
  }

  private getOrCreateMemory(botId: string): Map<string, BotMemoryEntry> {
    let mem = this.memories.get(botId);
    if (!mem) {
      mem = new Map();
      this.memories.set(botId, mem);
    }
    return mem;
  }

  private randomRange(min: number, max: number): number {
    return min + Math.floor(this.rng() * (max - min + 1));
  }

  getActionDelayMs(difficulty: BotDifficulty, delayScale: number = 1): number {
    if (delayScale <= 0) {
      return 0;
    }
    const [min, max] = BOT_ACTION_DELAY_MS[difficulty];
    return Math.round(this.randomRange(min, max) * delayScale);
  }

  getCoupeDelayMs(difficulty: BotDifficulty, delayScale: number = 1): number {
    if (delayScale <= 0) {
      return 0;
    }
    const [min, max] = BOT_COUPE_DELAY_MS[difficulty];
    return Math.round(this.randomRange(min, max) * delayScale);
  }

  clearBot(botId: string): void {
    this.memories.delete(botId);
    this.roundTracker.delete(botId);
    this.drawnSourceTracker.delete(botId);
    this.lastTopDiscard.delete(botId);
  }

  getMemorySnapshot(botId: string): ReadonlyMap<string, BotMemoryEntry> {
    return this.getOrCreateMemory(botId);
  }

  /**
   * Observes ONLY the sanitized ClientGameState meant for this bot.
   * Never reads ServerGameState or hidden opponent hands.
   */
  observeState(botId: string, clientState: ClientGameState): void {
    const prevRound = this.roundTracker.get(botId);
    const mem = this.getOrCreateMemory(botId);

    if (prevRound !== clientState.roundNumber || clientState.phase === 'DEALING') {
      mem.clear();
      this.drawnSourceTracker.delete(botId);
      this.lastTopDiscard.delete(botId);
      this.roundTracker.set(botId, clientState.roundNumber);
    }

    if (clientState.topDiscard) {
      this.lastTopDiscard.set(botId, clientState.topDiscard);
    } else {
      this.lastTopDiscard.set(botId, null);
    }

    const turn = clientState.turnNumber;

    // Record any visible cards in the sanitized view (initial peek, fail reveals, round end)
    for (const player of clientState.players) {
      for (const card of player.hand) {
        if (card.isVisible && card.rank && card.suit) {
          mem.set(card.instanceId, {
            rank: card.rank,
            suit: card.suit,
            lastSeenTurn: turn,
          });
        }
      }
    }

    // Record own drawnCard if visible in TURN_DISCARD_DECISION
    if (
      clientState.phase === 'TURN_DISCARD_DECISION' &&
      clientState.activePlayerId === botId &&
      clientState.drawnCard
    ) {
      mem.set(clientState.drawnCard.instanceId, {
        rank: clientState.drawnCard.rank,
        suit: clientState.drawnCard.suit,
        lastSeenTurn: turn,
      });
    }

    // Record own kingPeekTarget if visible in POWER_KING
    if (
      clientState.phase === 'POWER_KING' &&
      clientState.activePlayerId === botId &&
      clientState.kingPeekTarget
    ) {
      const target = clientState.kingPeekTarget;
      mem.set(target.card.instanceId, {
        rank: target.card.rank,
        suit: target.card.suit,
        lastSeenTurn: turn,
      });
    }
  }

  /**
   * Observes public GameFxEvent broadcasts.
   */
  observeFx(
    botId: string,
    fx: GameFxEvent,
    difficulty: BotDifficulty,
    turnNumber: number,
  ): void {
    const mem = this.getOrCreateMemory(botId);

    switch (fx.type) {
      case 'DEAL_CARDS': {
        mem.clear();
        this.drawnSourceTracker.delete(botId);
        this.roundTracker.set(botId, fx.roundNumber);
        break;
      }
      case 'CARD_DRAWN': {
        if (fx.playerId === botId) {
          this.drawnSourceTracker.set(botId, fx.source);
        }
        break;
      }
      case 'CARD_SWAPPED_HAND': {
        mem.delete(fx.replacedCardInstanceId);
        mem.delete(fx.discardedCard.instanceId);
        const prevTop = this.lastTopDiscard.get(botId);
        if (prevTop && prevTop.instanceId === fx.placedCardInstanceId) {
          mem.set(fx.placedCardInstanceId, {
            rank: prevTop.rank,
            suit: prevTop.suit,
            lastSeenTurn: turnNumber,
          });
        }
        this.lastTopDiscard.set(botId, fx.discardedCard);
        if (fx.playerId === botId) {
          this.drawnSourceTracker.delete(botId);
        }
        break;
      }
      case 'CARD_DISCARDED': {
        mem.delete(fx.card.instanceId);
        if (fx.playerId === botId) {
          this.drawnSourceTracker.delete(botId);
        }
        break;
      }
      case 'COUPE_SUCCESS': {
        for (const card of fx.cards) {
          mem.delete(card.instanceId);
        }
        break;
      }
      case 'COUPE_FAIL': {
        for (const card of fx.revealedCards) {
          mem.set(card.instanceId, {
            rank: card.rank,
            suit: card.suit,
            lastSeenTurn: turnNumber,
          });
        }
        break;
      }
      case 'QUEEN_SWAP': {
        if (difficulty === 'EASY') {
          mem.delete(fx.first.cardInstanceId);
          mem.delete(fx.second.cardInstanceId);
        } else {
          // MEDIUM / HARD keep tracking moved instanceIds across seats
          const firstEntry = mem.get(fx.first.cardInstanceId);
          if (firstEntry) {
            firstEntry.lastSeenTurn = turnNumber;
          }
          const secondEntry = mem.get(fx.second.cardInstanceId);
          if (secondEntry) {
            secondEntry.lastSeenTurn = turnNumber;
          }
        }
        break;
      }
      default:
        break;
    }
  }

  /**
   * Applies retention decay when a turn advances.
   */
  onTurnAdvance(
    botId: string,
    difficulty: BotDifficulty,
    currentTurnNumber: number,
  ): void {
    const mem = this.memories.get(botId);
    if (!mem || mem.size === 0) {
      return;
    }
    const retention = BOT_RETENTION_RATES[difficulty];
    for (const [cardId, entry] of mem.entries()) {
      if (entry.lastSeenTurn < currentTurnNumber) {
        if (this.rng() >= retention) {
          mem.delete(cardId);
        }
      }
    }
  }

  estimatePlayerHand(
    botId: string,
    player: SanitizedPlayerState,
  ): { estimatedScore: number; unknownCount: number } {
    const mem = this.getOrCreateMemory(botId);
    let estimatedScore = 0;
    let unknownCount = 0;

    for (const card of player.hand) {
      const known = mem.get(card.instanceId);
      if (known) {
        estimatedScore += getCardPoints(known.rank);
      } else {
        unknownCount += 1;
        estimatedScore += UNKNOWN_CARD_EXPECTED_POINTS;
      }
    }

    return { estimatedScore, unknownCount };
  }

  decideInitialPeek(me: SanitizedPlayerState): string[] {
    const count = Math.min(2, me.hand.length);
    return me.hand.slice(0, count).map((card) => card.instanceId);
  }

  decideTurnAction(
    botId: string,
    state: ClientGameState,
    difficulty: BotDifficulty,
  ): BotTurnAction {
    const me = state.players.find((p) => p.id === botId);
    if (!me) {
      return { type: 'DRAW_DECK' };
    }

    const { estimatedScore, unknownCount } = this.estimatePlayerHand(botId, me);

    if (state.stopperId === null) {
      if (difficulty === 'EASY' && estimatedScore <= 12) {
        return { type: 'CALL_STOP' };
      }
      if (difficulty === 'MEDIUM' && estimatedScore <= 7 && unknownCount <= 1) {
        return { type: 'CALL_STOP' };
      }
      if (difficulty === 'HARD') {
        if (estimatedScore <= 4) {
          return { type: 'CALL_STOP' };
        }
        if (estimatedScore <= 5) {
          const allLowerOrEqual = state.players
            .filter((p) => p.id !== botId)
            .every(
              (opp) =>
                estimatedScore <= this.estimatePlayerHand(botId, opp).estimatedScore,
            );
          if (allLowerOrEqual) {
            return { type: 'CALL_STOP' };
          }
        }
      }

      // Late-game convergence: if many orbits passed without STOP, allow pragmatic STOP
      const orbits = Math.floor(
        state.turnNumber / Math.max(1, state.players.length),
      );
      if (orbits >= 8) {
        const minOppEst = Math.min(
          ...state.players
            .filter((p) => p.id !== botId)
            .map((opp) => this.estimatePlayerHand(botId, opp).estimatedScore),
        );
        if (estimatedScore <= 14 && estimatedScore <= minOppEst + 2) {
          return { type: 'CALL_STOP' };
        }
        if (orbits >= 16) {
          return { type: 'CALL_STOP' };
        }
      }
    }

    const canDrawDeck = state.deckCount > 0 || state.discardCount > 1;
    const worstCard = this.findWorstHandCard(botId, me);

    if (state.topDiscard && me.hand.length > 0 && worstCard) {
      const discardPts = getCardPoints(state.topDiscard.rank);
      const takeThreshold =
        difficulty === 'EASY' ? 2 : difficulty === 'MEDIUM' ? 3 : 4;
      if (
        discardPts <= takeThreshold &&
        discardPts + 1 < worstCard.estimatedPoints
      ) {
        return {
          type: 'DRAW_DISCARD',
          targetCardInstanceId: worstCard.cardInstanceId,
        };
      }
    }

    if (canDrawDeck) {
      return { type: 'DRAW_DECK' };
    }

    // Draw pile cannot be reshuffled: call STOP if still open to avoid infinite discard swapping
    if (state.stopperId === null) {
      return { type: 'CALL_STOP' };
    }

    if (state.topDiscard && me.hand.length > 0 && worstCard) {
      if (!canDrawDeck && state.topDiscard.rank === 'J') {
        const nonJackCard = this.findWorstNonJackHandCard(botId, me);
        if (nonJackCard) {
          return {
            type: 'DRAW_DISCARD',
            targetCardInstanceId: nonJackCard.cardInstanceId,
          };
        }
      }
      return {
        type: 'DRAW_DISCARD',
        targetCardInstanceId: worstCard.cardInstanceId,
      };
    }

    return { type: 'DRAW_DECK' };
  }

  decideDiscardDecision(
    botId: string,
    state: ClientGameState,
    difficulty: BotDifficulty,
  ): BotDiscardDecision {
    const me = state.players.find((p) => p.id === botId);
    const drawn = state.drawnCard;
    if (!me || !drawn || me.hand.length === 0) {
      return { type: 'DISCARD_DRAWN' };
    }

    // If drawn from discard without atomic swap, must swap into hand
    if (this.drawnSourceTracker.get(botId) === 'DISCARD') {
      const worst = this.findWorstHandCard(botId, me);
      return {
        type: 'SWAP_DRAWN',
        targetCardInstanceId: worst ? worst.cardInstanceId : me.hand[0]!.instanceId,
      };
    }

    const drawnPts = getCardPoints(drawn.rank);
    const worst = this.findWorstHandCard(botId, me);
    if (!worst) {
      return { type: 'DISCARD_DRAWN' };
    }

    // Prefer discarding K/Q/J if drawn card isn't drastically better than worst known
    const isPowerCard =
      drawn.rank === 'K' || drawn.rank === 'Q' || drawn.rank === 'J';
    const margin = difficulty === 'EASY' ? 0 : isPowerCard ? 2 : 0.5;

    if (drawnPts + margin < worst.estimatedPoints) {
      return {
        type: 'SWAP_DRAWN',
        targetCardInstanceId: worst.cardInstanceId,
      };
    }

    return { type: 'DISCARD_DRAWN' };
  }

  decideKingSelect(
    botId: string,
    state: ClientGameState,
    difficulty: BotDifficulty,
  ): { targetPlayerId: string; cardInstanceId: string } | null {
    const mem = this.getOrCreateMemory(botId);
    const me = state.players.find((p) => p.id === botId);

    // 1. Prefer an unknown card in own hand
    if (me) {
      const ownUnknown = me.hand.find((c) => !mem.has(c.instanceId));
      if (ownUnknown) {
        return { targetPlayerId: me.id, cardInstanceId: ownUnknown.instanceId };
      }
    }

    // 2. Otherwise inspect an unknown card of an opponent (HARD prioritizes lowest-hand-count opponent)
    const opponents = state.players.filter((p) => p.id !== botId && p.hand.length > 0);
    if (difficulty === 'HARD') {
      opponents.sort((a, b) => a.hand.length - b.hand.length);
    }
    for (const opp of opponents) {
      const oppUnknown = opp.hand.find((c) => !mem.has(c.instanceId));
      if (oppUnknown) {
        return { targetPlayerId: opp.id, cardInstanceId: oppUnknown.instanceId };
      }
    }

    // 3. Fallback: any card on table
    for (const p of state.players) {
      if (p.hand.length > 0) {
        return { targetPlayerId: p.id, cardInstanceId: p.hand[0]!.instanceId };
      }
    }

    return null;
  }

  decideQueenSwap(
    botId: string,
    state: ClientGameState,
    difficulty: BotDifficulty,
  ): BotQueenSwapChoice | null {
    const mem = this.getOrCreateMemory(botId);
    const allSlots: Array<{
      playerId: string;
      cardInstanceId: string;
      isOwn: boolean;
      knownPoints: number | null;
    }> = [];

    for (const player of state.players) {
      for (const card of player.hand) {
        const known = mem.get(card.instanceId);
        allSlots.push({
          playerId: player.id,
          cardInstanceId: card.instanceId,
          isOwn: player.id === botId,
          knownPoints: known ? getCardPoints(known.rank) : null,
        });
      }
    }

    if (allSlots.length < 2) {
      return null;
    }

    const randomPair = (): BotQueenSwapChoice => {
      const idx1 = Math.floor(this.rng() * allSlots.length);
      let idx2 = Math.floor(this.rng() * (allSlots.length - 1));
      if (idx2 >= idx1) {
        idx2 += 1;
      }
      const first = allSlots[idx1]!;
      const second = allSlots[idx2]!;
      return {
        first: { playerId: first.playerId, cardInstanceId: first.cardInstanceId },
        second: { playerId: second.playerId, cardInstanceId: second.cardInstanceId },
      };
    };

    if (difficulty === 'EASY') {
      return randomPair();
    }

    const ownSlots = allSlots.filter((s) => s.isOwn);
    const oppSlots = allSlots.filter((s) => !s.isOwn);

    const ownKnownHigh = ownSlots
      .filter((s): s is typeof s & { knownPoints: number } => s.knownPoints !== null)
      .sort((a, b) => b.knownPoints - a.knownPoints);

    const oppKnownLow = oppSlots
      .filter((s): s is typeof s & { knownPoints: number } => s.knownPoints !== null)
      .sort((a, b) => a.knownPoints - b.knownPoints);

    if (difficulty === 'MEDIUM') {
      const highestOwn = ownKnownHigh[0];
      if (highestOwn && highestOwn.knownPoints >= 6 && oppSlots.length > 0) {
        const oppPick = oppSlots[Math.floor(this.rng() * oppSlots.length)]!;
        return {
          first: { playerId: highestOwn.playerId, cardInstanceId: highestOwn.cardInstanceId },
          second: { playerId: oppPick.playerId, cardInstanceId: oppPick.cardInstanceId },
        };
      }
      return randomPair();
    }

    // HARD strategy:
    const highestOwn = ownKnownHigh[0];
    const lowestOpp = oppKnownLow[0];

    if (highestOwn && highestOwn.knownPoints >= 7 && oppSlots.length > 0) {
      const targetOpp =
        lowestOpp && lowestOpp.knownPoints < highestOwn.knownPoints
          ? lowestOpp
          : oppSlots[Math.floor(this.rng() * oppSlots.length)]!;
      return {
        first: { playerId: highestOwn.playerId, cardInstanceId: highestOwn.cardInstanceId },
        second: { playerId: targetOpp.playerId, cardInstanceId: targetOpp.cardInstanceId },
      };
    }

    // Own hand is already low: disrupt a dangerous opponent if possible
    const me = state.players.find((p) => p.id === botId);
    const ownEst = me ? this.estimatePlayerHand(botId, me).estimatedScore : 99;
    if (ownEst <= 7 && oppSlots.length >= 2) {
      const dangerousOpp = state.players
        .filter((p) => p.id !== botId && p.hand.length > 0)
        .map((p) => ({
          player: p,
          est: this.estimatePlayerHand(botId, p).estimatedScore,
        }))
        .sort((a, b) => a.est - b.est)[0];

      if (dangerousOpp) {
        const dangerSlot =
          oppSlots.find(
            (s) =>
              s.playerId === dangerousOpp.player.id &&
              s.knownPoints !== null &&
              s.knownPoints <= 4,
          ) ?? oppSlots.find((s) => s.playerId === dangerousOpp.player.id);

        const otherOppSlots = oppSlots.filter(
          (s) =>
            s.playerId !== dangerSlot?.playerId ||
            s.cardInstanceId !== dangerSlot?.cardInstanceId,
        );

        const highOther =
          otherOppSlots
            .filter(
              (s): s is typeof s & { knownPoints: number } =>
                s.knownPoints !== null,
            )
            .sort((a, b) => b.knownPoints - a.knownPoints)[0] ??
          otherOppSlots[0];

        if (dangerSlot && highOther) {
          return {
            first: {
              playerId: dangerSlot.playerId,
              cardInstanceId: dangerSlot.cardInstanceId,
            },
            second: {
              playerId: highOther.playerId,
              cardInstanceId: highOther.cardInstanceId,
            },
          };
        }
      }
    }

    if (highestOwn && highestOwn.knownPoints >= 4 && oppSlots.length > 0) {
      const target = lowestOpp ?? oppSlots[0]!;
      return {
        first: { playerId: highestOwn.playerId, cardInstanceId: highestOwn.cardInstanceId },
        second: { playerId: target.playerId, cardInstanceId: target.cardInstanceId },
      };
    }

    return randomPair();
  }

  decideCoupe(
    botId: string,
    state: ClientGameState,
    difficulty: BotDifficulty,
  ): string[] | null {
    const top = state.topDiscard;
    if (!top) {
      return null;
    }

    if (
      state.phase === 'DEALING' ||
      state.phase === 'INITIAL_PEEK' ||
      state.phase === 'POWER_QUEEN' ||
      state.phase === 'ROUND_END' ||
      state.phase === 'MATCH_END'
    ) {
      return null;
    }

    if (
      state.phase === 'TURN_DISCARD_DECISION' &&
      state.activePlayerId === botId
    ) {
      return null;
    }

    const me = state.players.find((p) => p.id === botId);
    if (!me || me.hand.length === 0) {
      return null;
    }

    const mem = this.getOrCreateMemory(botId);
    const matchingIds: string[] = [];
    const nonMatchingIds: string[] = [];

    for (const card of me.hand) {
      const known = mem.get(card.instanceId);
      if (known && known.rank === top.rank) {
        matchingIds.push(card.instanceId);
      } else {
        nonMatchingIds.push(card.instanceId);
      }
    }

    if (matchingIds.length === 0) {
      return null;
    }

    const errorRate = BOT_COUPE_ERROR_RATES[difficulty];
    if (errorRate > 0 && nonMatchingIds.length > 0 && this.rng() < errorRate) {
      // Bot misremembers and attempts a wrong coupe
      const wrongIdx = Math.floor(this.rng() * nonMatchingIds.length);
      return [nonMatchingIds[wrongIdx]!];
    }

    return matchingIds;
  }

  private findWorstHandCard(
    botId: string,
    me: SanitizedPlayerState,
  ): { cardInstanceId: string; estimatedPoints: number } | null {
    if (me.hand.length === 0) {
      return null;
    }
    const mem = this.getOrCreateMemory(botId);
    let worst: { cardInstanceId: string; estimatedPoints: number } | null = null;

    for (const card of me.hand) {
      const known = mem.get(card.instanceId);
      const pts = known ? getCardPoints(known.rank) : UNKNOWN_CARD_EXPECTED_POINTS;
      if (!worst || pts > worst.estimatedPoints) {
        worst = { cardInstanceId: card.instanceId, estimatedPoints: pts };
      }
    }

    return worst;
  }

  private findWorstNonJackHandCard(
    botId: string,
    me: SanitizedPlayerState,
  ): { cardInstanceId: string; estimatedPoints: number } | null {
    const mem = this.getOrCreateMemory(botId);
    let worst: { cardInstanceId: string; estimatedPoints: number } | null = null;

    for (const card of me.hand) {
      const known = mem.get(card.instanceId);
      if (known && known.rank === 'J') {
        continue;
      }
      const pts = known ? getCardPoints(known.rank) : UNKNOWN_CARD_EXPECTED_POINTS;
      if (!worst || pts > worst.estimatedPoints) {
        worst = { cardInstanceId: card.instanceId, estimatedPoints: pts };
      }
    }

    return worst;
  }
}

export function extractBotObservableCardPoints(card: Card): number {
  return getCardPoints(card.rank);
}
