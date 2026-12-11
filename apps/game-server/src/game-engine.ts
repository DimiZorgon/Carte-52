import { randomInt, randomUUID } from 'node:crypto';
import {
  COUPE_FAIL_REVEAL_MS,
  DISCONNECT_GRACE_MS,
  INITIAL_PEEK_COUNT,
  MAX_PLAYERS,
  MIN_PLAYERS,
  WRONG_COUPE_PENALTY_CARDS,
  getCoupeStrategy,
  rankRoundPlayers,
  type BotDifficulty,
  type Card,
  type GameFxEvent,
  type PlayerState,
  type ServerGameState,
} from '@carte52/shared';
import { createShuffledDeck, shuffleDiscardWithCrypto } from '@carte52/shared/deck';
import { BotBrain } from './bot-brain.js';
import { sanitizeStateForPlayer } from './sanitizer.js';

export class GameEngineError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'GameEngineError';
    this.code = code;
  }
}

export interface GameEngineCallbacks {
  onStateChange: (state: ServerGameState) => void;
  onFx: (fx: GameFxEvent) => void;
  onMatchEnd?: (state: ServerGameState) => Promise<void> | void;
  onHostChanged?: (newHostId: string) => void;
}

export interface GameEngineOptions {
  botDelayScale?: number;
  disconnectGraceMs?: number;
  roundEndAutoAdvanceMs?: number;
  botBrain?: BotBrain;
}

const COUPE_FORBIDDEN_PHASES = new Set([
  'DEALING',
  'INITIAL_PEEK',
  'POWER_QUEEN',
  'ROUND_END',
  'MATCH_END',
]);

export class GameEngine {
  readonly state: ServerGameState;
  readonly botBrain: BotBrain;
  readonly startedAt: Date;

  private readonly callbacks: GameEngineCallbacks;
  private readonly botDelayScale: number;
  private readonly disconnectGraceMs: number;
  private readonly roundEndAutoAdvanceMs: number;

  private phaseTimer: ReturnType<typeof setTimeout> | null = null;
  private roundEndTimer: ReturnType<typeof setTimeout> | ReturnType<typeof setImmediate> | null = null;
  private botActionTimer: ReturnType<typeof setTimeout> | ReturnType<typeof setImmediate> | null = null;
  private readonly botCoupeTimers = new Map<
    string,
    ReturnType<typeof setTimeout> | ReturnType<typeof setImmediate>
  >();
  private readonly failRevealTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly disconnectTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly originalHumanProfiles = new Map<
    string,
    { name: string; avatarUrl: string | null; cardBack: PlayerState['cardBack'] }
  >();

  private disposed = false;
  private matchEndPersisted = false;

  constructor(
    initialState: ServerGameState,
    callbacks: GameEngineCallbacks,
    options: GameEngineOptions = {},
  ) {
    this.state = initialState;
    this.callbacks = callbacks;
    this.botBrain = options.botBrain ?? new BotBrain();
    this.botDelayScale = options.botDelayScale ?? 1;
    this.disconnectGraceMs = options.disconnectGraceMs ?? DISCONNECT_GRACE_MS;
    this.roundEndAutoAdvanceMs = options.roundEndAutoAdvanceMs ?? 20_000;
    this.startedAt = new Date();
  }

  dispose(): void {
    this.disposed = true;
    this.clearPhaseTimer();
    this.clearRoundEndTimer();
    this.clearBotActionTimer();
    this.clearAllBotCoupeTimers();
    for (const timer of this.failRevealTimers.values()) {
      clearTimeout(timer);
    }
    this.failRevealTimers.clear();
    for (const timer of this.disconnectTimers.values()) {
      clearTimeout(timer);
    }
    this.disconnectTimers.clear();
  }

  private clearPhaseTimer(): void {
    if (this.phaseTimer !== null) {
      clearTimeout(this.phaseTimer);
      this.phaseTimer = null;
    }
    this.state.phaseDeadlineAt = null;
  }

  private clearRoundEndTimer(): void {
    if (this.roundEndTimer !== null) {
      clearTimeout(this.roundEndTimer as ReturnType<typeof setTimeout>);
      clearImmediate(this.roundEndTimer as ReturnType<typeof setImmediate>);
      this.roundEndTimer = null;
    }
  }

  private clearBotActionTimer(): void {
    if (this.botActionTimer !== null) {
      clearTimeout(this.botActionTimer as ReturnType<typeof setTimeout>);
      clearImmediate(this.botActionTimer as ReturnType<typeof setImmediate>);
      this.botActionTimer = null;
    }
  }

  private clearAllBotCoupeTimers(): void {
    for (const timer of this.botCoupeTimers.values()) {
      clearTimeout(timer as ReturnType<typeof setTimeout>);
      clearImmediate(timer as ReturnType<typeof setImmediate>);
    }
    this.botCoupeTimers.clear();
  }

  private getPlayer(playerId: string): PlayerState {
    const player = this.state.players.find((p) => p.id === playerId);
    if (!player) {
      throw new GameEngineError('PLAYER_NOT_FOUND', 'Joueur introuvable dans ce salon');
    }
    return player;
  }

  private getActivePlayer(): PlayerState {
    if (!this.state.activePlayerId) {
      throw new GameEngineError('NO_ACTIVE_PLAYER', 'Aucun joueur actif');
    }
    return this.getPlayer(this.state.activePlayerId);
  }

  private emitFx(fx: GameFxEvent): void {
    if (this.disposed) {
      return;
    }
    for (const player of this.state.players) {
      if (player.isBot) {
        this.botBrain.observeFx(
          player.id,
          fx,
          player.botDifficulty ?? 'MEDIUM',
          this.state.turnNumber,
        );
      }
    }
    this.callbacks.onFx(fx);
  }

  private broadcastState(): void {
    if (this.disposed) {
      return;
    }
    for (const player of this.state.players) {
      if (player.isBot) {
        const sanitized = sanitizeStateForPlayer(this.state, player.id);
        this.botBrain.observeState(player.id, sanitized);
      }
    }
    this.callbacks.onStateChange(this.state);
  }

  private broadcastAndDriveBots(): void {
    this.broadcastState();
    this.scheduleBotActions();
    this.scheduleBotCoupes();
  }

  private schedulePhaseTimer(): void {
    this.clearPhaseTimer();
    if (this.disposed) {
      return;
    }

    const phase = this.state.phase;
    if (
      phase === 'LOBBY' ||
      phase === 'DEALING' ||
      phase === 'ROUND_END' ||
      phase === 'MATCH_END'
    ) {
      return;
    }

    // In INITIAL_PEEK, deadline always exists using (turnTimeoutSec ?? 30)
    const timeoutSec =
      phase === 'INITIAL_PEEK'
        ? (this.state.config.turnTimeoutSec ?? 30)
        : this.state.config.turnTimeoutSec;

    if (timeoutSec === null) {
      this.state.phaseDeadlineAt = null;
      return;
    }

    const timeoutMs = timeoutSec * 1000;
    this.state.phaseDeadlineAt = Date.now() + timeoutMs;
    const expectedPhase = phase;
    const expectedTurn = this.state.turnNumber;
    const expectedRound = this.state.roundNumber;
    const expectedActiveId = this.state.activePlayerId;

    this.phaseTimer = setTimeout(() => {
      this.phaseTimer = null;
      if (this.disposed) {
        return;
      }
      if (
        this.state.phase !== expectedPhase ||
        this.state.turnNumber !== expectedTurn ||
        this.state.roundNumber !== expectedRound ||
        this.state.activePlayerId !== expectedActiveId
      ) {
        return;
      }
      this.handlePhaseTimeout();
    }, timeoutMs);
    this.phaseTimer.unref?.();
  }

  /**
   * Public trigger for deterministic timeout testing without waiting real seconds.
   */
  handlePhaseTimeout(): void {
    if (this.disposed) {
      return;
    }
    this.clearPhaseTimer();

    const activeBefore = this.state.activePlayerId
      ? this.state.players.find((p) => p.id === this.state.activePlayerId)
      : undefined;

    switch (this.state.phase) {
      case 'INITIAL_PEEK': {
        for (const player of this.state.players) {
          const cap = Math.min(INITIAL_PEEK_COUNT, player.hand.length);
          for (const card of player.hand) {
            if (player.peekedCardIds.length >= cap) {
              break;
            }
            if (!player.peekedCardIds.includes(card.instanceId)) {
              player.peekedCardIds.push(card.instanceId);
            }
          }
          player.hasPeekedReady = true;
        }
        this.finishInitialPeek();
        break;
      }

      case 'TURN_ACTION': {
        if (!activeBefore) {
          return;
        }
        if (this.ensureDeckHasCards()) {
          const drawn = this.state.deck.pop()!;
          this.state.discardPile.push(drawn);
          this.emitFx({
            type: 'CARD_DRAWN',
            playerId: activeBefore.id,
            source: 'DECK',
            cardInstanceId: drawn.instanceId,
            topDiscardAfter: drawn,
          });
          this.emitFx({
            type: 'CARD_DISCARDED',
            playerId: activeBefore.id,
            card: drawn,
          });
          this.triggerDiscardedCardPower(drawn);
        } else if (
          this.state.discardPile.length > 0 &&
          activeBefore.hand.length > 0
        ) {
          this.draw(
            activeBefore.id,
            'DISCARD',
            activeBefore.hand[0]!.instanceId,
          );
        } else if (this.state.stopperId === null) {
          this.callStop(activeBefore.id);
        } else {
          this.advanceToNextTurn();
        }
        break;
      }

      case 'TURN_DISCARD_DECISION': {
        if (!activeBefore) {
          return;
        }
        if (!this.state.drawnFromDiscard && this.state.drawnCard) {
          this.discardDrawn(activeBefore.id);
        } else if (this.state.drawnCard && activeBefore.hand.length > 0) {
          this.swapDrawn(activeBefore.id, activeBefore.hand[0]!.instanceId);
        } else if (this.state.drawnCard) {
          const card = this.state.drawnCard;
          this.state.drawnCard = null;
          this.state.drawnFromDiscard = false;
          this.state.discardPile.push(card);
          this.emitFx({
            type: 'CARD_DISCARDED',
            playerId: activeBefore.id,
            card,
          });
          this.processTurnEndPowers();
        }
        break;
      }

      case 'POWER_KING': {
        if (!activeBefore) {
          return;
        }
        this.kingConfirm(activeBefore.id);
        break;
      }

      case 'POWER_QUEEN': {
        if (!activeBefore) {
          return;
        }
        const allSlots: Array<{ playerId: string; cardInstanceId: string }> = [];
        for (const player of this.state.players) {
          for (const card of player.hand) {
            allSlots.push({
              playerId: player.id,
              cardInstanceId: card.instanceId,
            });
          }
        }
        if (allSlots.length < 2) {
          this.processTurnEndPowers();
          break;
        }
        const idx1 = randomInt(0, allSlots.length);
        let idx2 = randomInt(0, allSlots.length - 1);
        if (idx2 >= idx1) {
          idx2 += 1;
        }
        this.queenSwap(activeBefore.id, allSlots[idx1]!, allSlots[idx2]!);
        break;
      }

      default:
        break;
    }

    // If the active human player was disconnected when their turn timed out, convert to MEDIUM bot immediately
    if (
      activeBefore &&
      !activeBefore.isBot &&
      !activeBefore.isConnected &&
      this.state.phase !== 'ROUND_END' &&
      this.state.phase !== 'MATCH_END'
    ) {
      this.replaceDisconnectedWithBot(activeBefore.id);
    }
  }

  startGame(requesterId: string): void {
    if (this.state.phase !== 'LOBBY') {
      throw new GameEngineError('INVALID_PHASE', 'La partie a déjà commencé');
    }
    if (requesterId !== this.state.hostId) {
      throw new GameEngineError('NOT_HOST', 'Seul l’hôte peut démarrer la partie');
    }
    if (
      this.state.players.length < MIN_PLAYERS ||
      this.state.players.length > Math.min(MAX_PLAYERS, this.state.config.maxPlayers)
    ) {
      throw new GameEngineError(
        'INVALID_PLAYER_COUNT',
        `Il faut entre ${MIN_PLAYERS} et ${this.state.config.maxPlayers} joueurs`,
      );
    }

    this.matchEndPersisted = false;
    this.state.roundNumber = 1;
    this.state.turnNumber = 1;
    this.state.winnerId = null;

    for (const player of this.state.players) {
      player.totalScore = 0;
      player.stopsCalledInMatch = 0;
      player.stopsSucceededInMatch = 0;
      delete player.lastRoundRawScore;
      delete player.lastRoundFinalScore;
    }

    this.startRound();
  }

  private startRound(): void {
    this.clearPhaseTimer();
    this.clearRoundEndTimer();
    this.clearBotActionTimer();
    this.clearAllBotCoupeTimers();
    for (const timer of this.failRevealTimers.values()) {
      clearTimeout(timer);
    }
    this.failRevealTimers.clear();

    this.state.phase = 'DEALING';
    this.state.deck = createShuffledDeck(this.state.players.length);
    this.state.discardPile = [];
    this.state.activePlayerId = null;
    this.state.drawnCard = null;
    this.state.drawnFromDiscard = false;
    this.state.kingPeekTarget = null;
    this.state.kingPowerOrigin = null;
    this.state.stopperId = null;
    this.state.coupeFailReveals = {};
    this.state.roundResults = null;

    for (const player of this.state.players) {
      player.hand = [];
      player.peekedCardIds = [];
      player.hasPeekedReady = false;
      player.extraTurns = 0;
      player.pendingStartPowers = [];
      player.pendingEndPowers = [];
    }

    for (let i = 0; i < this.state.config.initialHandSize; i++) {
      for (const player of this.state.players) {
        const card = this.state.deck.pop();
        if (card) {
          player.hand.push(card);
        }
      }
    }

    // Flip 1 initial discard card (never triggers powers)
    const initialFlip = this.state.deck.pop();
    if (initialFlip) {
      this.state.discardPile.push(initialFlip);
    }

    this.emitFx({
      type: 'DEAL_CARDS',
      roundNumber: this.state.roundNumber,
      playerIds: this.state.players.map((p) => p.id),
      cardsPerPlayer: this.state.config.initialHandSize,
    });

    this.state.phase = 'INITIAL_PEEK';
    this.schedulePhaseTimer();

    // Let bots perform initial peek synchronously on their sanitized view
    for (const player of this.state.players) {
      if (player.isBot) {
        const view = sanitizeStateForPlayer(this.state, player.id);
        const me = view.players.find((p) => p.id === player.id);
        if (me) {
          const ids = this.botBrain.decideInitialPeek(me);
          if (ids.length > 0) {
            player.peekedCardIds = [...ids];
          }
          const updatedView = sanitizeStateForPlayer(this.state, player.id);
          this.botBrain.observeState(player.id, updatedView);
        }
        player.hasPeekedReady = true;
      }
    }

    if (this.state.players.every((p) => p.hasPeekedReady)) {
      this.finishInitialPeek();
    } else {
      this.broadcastState();
    }
  }

  initialPeek(playerId: string, cardInstanceIds: string[]): void {
    if (this.state.phase !== 'INITIAL_PEEK') {
      throw new GameEngineError(
        'INVALID_PHASE',
        'La consultation initiale est terminée',
      );
    }
    const player = this.getPlayer(playerId);

    if (!Array.isArray(cardInstanceIds) || cardInstanceIds.length === 0) {
      throw new GameEngineError(
        'INVALID_PEEK_SELECTION',
        'Sélectionnez au moins 1 carte',
      );
    }

    const uniqueRequested = new Set(cardInstanceIds);
    if (uniqueRequested.size !== cardInstanceIds.length) {
      throw new GameEngineError(
        'INVALID_PEEK_SELECTION',
        'Cartes en double dans la sélection',
      );
    }

    const handIds = new Set(player.hand.map((c) => c.instanceId));
    for (const id of cardInstanceIds) {
      if (!handIds.has(id)) {
        throw new GameEngineError(
          'CARD_NOT_IN_HAND',
          'Carte introuvable dans votre main',
        );
      }
    }

    const maxAllowed = Math.min(INITIAL_PEEK_COUNT, player.hand.length);
    if (player.peekedCardIds.length >= maxAllowed) {
      throw new GameEngineError(
        'PEEK_LIMIT_EXCEEDED',
        'Vous avez déjà consulté le maximum de cartes autorisé',
      );
    }

    const newIds = cardInstanceIds.filter(
      (id) => !player.peekedCardIds.includes(id),
    );
    if (
      newIds.length === 0 ||
      player.peekedCardIds.length + newIds.length > maxAllowed
    ) {
      throw new GameEngineError(
        'PEEK_LIMIT_EXCEEDED',
        `Vous ne pouvez consulter que ${maxAllowed} cartes au total`,
      );
    }

    player.peekedCardIds.push(...newIds);
    this.broadcastState();
  }

  peekReady(playerId: string): void {
    if (this.state.phase !== 'INITIAL_PEEK') {
      throw new GameEngineError(
        'INVALID_PHASE',
        'La consultation initiale est terminée',
      );
    }
    const player = this.getPlayer(playerId);
    player.hasPeekedReady = true;

    if (this.state.players.every((p) => p.hasPeekedReady)) {
      this.finishInitialPeek();
    } else {
      this.broadcastState();
    }
  }

  private finishInitialPeek(): void {
    this.clearPhaseTimer();
    for (const player of this.state.players) {
      player.peekedCardIds = [];
    }

    const ordered = this.getOrderedPlayers();
    const firstIndex = (this.state.roundNumber - 1) % ordered.length;
    this.state.activePlayerId = ordered[firstIndex]!.id;
    this.state.turnNumber = 1;

    this.beginActiveTurn();
  }

  private getOrderedPlayers(): PlayerState[] {
    return [...this.state.players].sort((a, b) => a.seatIndex - b.seatIndex);
  }

  private beginActiveTurn(): void {
    this.clearBotActionTimer();
    this.state.drawnCard = null;
    this.state.drawnFromDiscard = false;
    this.state.kingPeekTarget = null;
    this.state.kingPowerOrigin = null;

    const active = this.getActivePlayer();

    if (active.pendingStartPowers.length > 0) {
      this.state.phase = 'TURN_START_POWERS';
      active.pendingStartPowers.shift();
      this.state.phase = 'POWER_KING';
      this.state.kingPowerOrigin = 'START_OF_TURN';
      this.emitFx({ type: 'KING_THINKING', playerId: active.id });
      this.schedulePhaseTimer();
      this.broadcastAndDriveBots();
      return;
    }

    this.state.phase = 'TURN_ACTION';
    this.schedulePhaseTimer();
    this.broadcastAndDriveBots();
  }

  callStop(playerId: string): void {
    if (this.state.phase !== 'TURN_ACTION') {
      throw new GameEngineError(
        'INVALID_PHASE',
        'Impossible d’annoncer Marmotte hors de votre action de tour',
      );
    }
    if (playerId !== this.state.activePlayerId) {
      throw new GameEngineError('NOT_ACTIVE_PLAYER', 'Ce n’est pas votre tour');
    }
    if (this.state.stopperId !== null) {
      throw new GameEngineError(
        'STOP_ALREADY_CALLED',
        'Marmotte a déjà été annoncé pour cette manche',
      );
    }

    const active = this.getActivePlayer();
    this.clearPhaseTimer();
    this.state.stopperId = active.id;
    active.extraTurns = 0;
    active.stopsCalledInMatch += 1;

    this.emitFx({ type: 'STOP_ANNOUNCED', stopperId: active.id });
    this.advanceToNextTurn();
  }

  draw(
    playerId: string,
    source: 'DECK' | 'DISCARD',
    targetCardInstanceId?: string,
  ): void {
    if (this.state.phase !== 'TURN_ACTION') {
      throw new GameEngineError('INVALID_PHASE', 'Action de pioche invalide dans cette phase');
    }
    if (playerId !== this.state.activePlayerId) {
      throw new GameEngineError('NOT_ACTIVE_PLAYER', 'Ce n’est pas votre tour');
    }

    const active = this.getActivePlayer();

    if (source === 'DECK') {
      if (!this.ensureDeckHasCards()) {
        throw new GameEngineError('DECK_EMPTY', 'La pioche est vide');
      }
      const card = this.state.deck.pop()!;
      this.state.drawnCard = card;
      this.state.drawnFromDiscard = false;
      this.state.phase = 'TURN_DISCARD_DECISION';

      this.emitFx({
        type: 'CARD_DRAWN',
        playerId: active.id,
        source: 'DECK',
        cardInstanceId: card.instanceId,
        topDiscardAfter: this.state.discardPile.at(-1) ?? null,
      });

      this.schedulePhaseTimer();
      this.broadcastAndDriveBots();
      return;
    }

    if (source === 'DISCARD') {
      if (this.state.discardPile.length === 0) {
        throw new GameEngineError('DISCARD_EMPTY', 'La défausse est vide');
      }
      if (active.hand.length === 0) {
        throw new GameEngineError(
          'HAND_EMPTY',
          'Impossible de prendre la défausse sans carte à échanger en main',
        );
      }

      if (targetCardInstanceId !== undefined) {
        const idx = active.hand.findIndex(
          (c) => c.instanceId === targetCardInstanceId,
        );
        if (idx === -1) {
          throw new GameEngineError(
            'CARD_NOT_IN_HAND',
            'Carte cible introuvable dans votre main',
          );
        }

        const top = this.state.discardPile.pop()!;
        const replaced = active.hand[idx]!;
        active.hand[idx] = top;
        this.state.discardPile.push(replaced);

        this.clearPhaseTimer();
        this.emitFx({
          type: 'CARD_SWAPPED_HAND',
          playerId: active.id,
          replacedCardInstanceId: replaced.instanceId,
          placedCardInstanceId: top.instanceId,
          discardedCard: replaced,
        });

        this.triggerDiscardedCardPower(replaced, top);
        return;
      }

      const top = this.state.discardPile.pop()!;
      this.state.drawnCard = top;
      this.state.drawnFromDiscard = true;
      this.state.phase = 'TURN_DISCARD_DECISION';

      this.emitFx({
        type: 'CARD_DRAWN',
        playerId: active.id,
        source: 'DISCARD',
        cardInstanceId: top.instanceId,
        topDiscardAfter: this.state.discardPile.at(-1) ?? null,
      });

      this.schedulePhaseTimer();
      this.broadcastAndDriveBots();
      return;
    }

    throw new GameEngineError('INVALID_DRAW_SOURCE', 'Source de pioche invalide');
  }

  discardDrawn(playerId: string): void {
    if (this.state.phase !== 'TURN_DISCARD_DECISION') {
      throw new GameEngineError('INVALID_PHASE', 'Aucune carte piochée à défausser');
    }
    if (playerId !== this.state.activePlayerId) {
      throw new GameEngineError('NOT_ACTIVE_PLAYER', 'Ce n’est pas votre tour');
    }
    if (this.state.drawnCard === null) {
      throw new GameEngineError('NO_DRAWN_CARD', 'Aucune carte piochée');
    }
    if (this.state.drawnFromDiscard) {
      throw new GameEngineError(
        'CANNOT_DISCARD_FROM_DISCARD',
        'Une carte prise de la défausse doit être échangée avec une carte de votre main',
      );
    }

    const card = this.state.drawnCard;
    this.state.drawnCard = null;
    this.state.drawnFromDiscard = false;
    this.state.discardPile.push(card);
    this.clearPhaseTimer();

    this.emitFx({
      type: 'CARD_DISCARDED',
      playerId,
      card,
    });

    this.triggerDiscardedCardPower(card);
  }

  swapDrawn(playerId: string, targetCardInstanceId: string): void {
    if (this.state.phase !== 'TURN_DISCARD_DECISION') {
      throw new GameEngineError('INVALID_PHASE', 'Aucun échange en cours');
    }
    if (playerId !== this.state.activePlayerId) {
      throw new GameEngineError('NOT_ACTIVE_PLAYER', 'Ce n’est pas votre tour');
    }
    if (this.state.drawnCard === null) {
      throw new GameEngineError('NO_DRAWN_CARD', 'Aucune carte piochée');
    }

    const active = this.getActivePlayer();
    const idx = active.hand.findIndex(
      (c) => c.instanceId === targetCardInstanceId,
    );
    if (idx === -1) {
      throw new GameEngineError(
        'CARD_NOT_IN_HAND',
        'Carte cible introuvable dans votre main',
      );
    }

    const drawn = this.state.drawnCard;
    const wasFromDiscard = this.state.drawnFromDiscard;
    const replaced = active.hand[idx]!;
    active.hand[idx] = drawn;
    this.state.drawnCard = null;
    this.state.drawnFromDiscard = false;
    this.state.discardPile.push(replaced);
    this.clearPhaseTimer();

    this.emitFx({
      type: 'CARD_SWAPPED_HAND',
      playerId: active.id,
      replacedCardInstanceId: replaced.instanceId,
      placedCardInstanceId: drawn.instanceId,
      discardedCard: replaced,
    });

    this.triggerDiscardedCardPower(replaced, wasFromDiscard ? drawn : undefined);
  }

  private triggerDiscardedCardPower(
    card: Card,
    swappedInFromDiscard?: Card,
  ): void {
    const active = this.getActivePlayer();

    if (card.rank === 'K') {
      this.state.phase = 'POWER_KING';
      this.state.kingPowerOrigin = 'END_OF_TURN';
      this.state.kingPeekTarget = null;
      this.emitFx({ type: 'KING_THINKING', playerId: active.id });
      this.schedulePhaseTimer();
      this.broadcastAndDriveBots();
      return;
    }

    if (card.rank === 'Q') {
      this.enterPowerQueen();
      return;
    }

    if (card.rank === 'J') {
      const isStopper = this.state.stopperId === active.id;
      const isEmptyDeckNoProgressJackLoop =
        swappedInFromDiscard?.rank === 'J' &&
        this.state.deck.length === 0 &&
        this.state.discardPile.length <= 1;

      if (!isStopper && !isEmptyDeckNoProgressJackLoop) {
        active.extraTurns += 1;
        this.emitFx({
          type: 'JACK_EXTRA_TURN',
          playerId: active.id,
          extraTurnsTotal: active.extraTurns,
        });
      }
    }

    this.processTurnEndPowers();
  }

  kingSelect(
    playerId: string,
    targetPlayerId: string,
    cardInstanceId: string,
  ): void {
    if (this.state.phase !== 'POWER_KING') {
      throw new GameEngineError('INVALID_PHASE', 'Pouvoir du Roi inactif');
    }
    if (playerId !== this.state.activePlayerId) {
      throw new GameEngineError('NOT_ACTIVE_PLAYER', 'Ce n’est pas votre tour');
    }
    if (this.state.kingPeekTarget !== null) {
      throw new GameEngineError(
        'KING_ALREADY_SELECTED',
        'Vous avez déjà choisi une carte à consulter pour ce Roi',
      );
    }

    const targetPlayer = this.getPlayer(targetPlayerId);
    const targetCard = targetPlayer.hand.find(
      (c) => c.instanceId === cardInstanceId,
    );
    if (!targetCard) {
      throw new GameEngineError(
        'INVALID_TARGET',
        'Carte cible introuvable chez ce joueur',
      );
    }

    this.state.kingPeekTarget = {
      playerId: targetPlayerId,
      cardInstanceId,
      card: targetCard,
    };

    // Absolute stealth: NO FX emitted to other players!
    this.broadcastState();
  }

  kingConfirm(playerId: string): void {
    if (this.state.phase !== 'POWER_KING') {
      throw new GameEngineError('INVALID_PHASE', 'Pouvoir du Roi inactif');
    }
    if (playerId !== this.state.activePlayerId) {
      throw new GameEngineError('NOT_ACTIVE_PLAYER', 'Ce n’est pas votre tour');
    }

    this.clearPhaseTimer();
    const origin = this.state.kingPowerOrigin;
    this.state.kingPeekTarget = null;
    this.state.kingPowerOrigin = null;

    if (origin === 'START_OF_TURN') {
      this.beginActiveTurn();
    } else {
      this.processTurnEndPowers();
    }
  }

  private enterPowerQueen(): void {
    const totalCards = this.state.players.reduce(
      (sum, p) => sum + p.hand.length,
      0,
    );
    if (totalCards < 2) {
      this.processTurnEndPowers();
      return;
    }

    this.state.phase = 'POWER_QUEEN';
    this.schedulePhaseTimer();
    this.broadcastAndDriveBots();
  }

  queenSwap(
    playerId: string,
    first: { playerId: string; cardInstanceId: string },
    second: { playerId: string; cardInstanceId: string },
  ): void {
    if (this.state.phase !== 'POWER_QUEEN') {
      throw new GameEngineError('INVALID_PHASE', 'Pouvoir de la Dame inactif');
    }
    if (playerId !== this.state.activePlayerId) {
      throw new GameEngineError('NOT_ACTIVE_PLAYER', 'Ce n’est pas votre tour');
    }
    if (
      first.playerId === second.playerId &&
      first.cardInstanceId === second.cardInstanceId
    ) {
      throw new GameEngineError(
        'INVALID_QUEEN_SWAP',
        'Les deux cartes à échanger doivent être distinctes',
      );
    }

    const playerA = this.getPlayer(first.playerId);
    const playerB = this.getPlayer(second.playerId);
    const idxA = playerA.hand.findIndex(
      (c) => c.instanceId === first.cardInstanceId,
    );
    const idxB = playerB.hand.findIndex(
      (c) => c.instanceId === second.cardInstanceId,
    );

    if (idxA === -1 || idxB === -1) {
      throw new GameEngineError(
        'INVALID_TARGET',
        'Une des cartes sélectionnées est introuvable',
      );
    }

    const cardA = playerA.hand[idxA]!;
    const cardB = playerB.hand[idxB]!;
    playerA.hand[idxA] = cardB;
    playerB.hand[idxB] = cardA;

    this.clearPhaseTimer();
    this.emitFx({
      type: 'QUEEN_SWAP',
      playerId,
      first: { ...first },
      second: { ...second },
    });

    this.processTurnEndPowers();
  }

  private processTurnEndPowers(): void {
    this.state.phase = 'TURN_END_POWERS';
    const active = this.getActivePlayer();
    const isStopper = this.state.stopperId === active.id;

    if (isStopper) {
      active.extraTurns = 0;
    }

    while (active.pendingEndPowers.length > 0) {
      const power = active.pendingEndPowers.shift()!;
      if (power === 'KING') {
        this.state.phase = 'POWER_KING';
        this.state.kingPowerOrigin = 'END_OF_TURN';
        this.state.kingPeekTarget = null;
        this.emitFx({ type: 'KING_THINKING', playerId: active.id });
        this.schedulePhaseTimer();
        this.broadcastAndDriveBots();
        return;
      }
      if (power === 'QUEEN') {
        const totalCards = this.state.players.reduce(
          (sum, p) => sum + p.hand.length,
          0,
        );
        if (totalCards >= 2) {
          this.state.phase = 'POWER_QUEEN';
          this.schedulePhaseTimer();
          this.broadcastAndDriveBots();
          return;
        }
        // Auto-skip if < 2 cards on table
        continue;
      }
      if (power === 'JACK' && !isStopper) {
        active.extraTurns += 1;
        this.emitFx({
          type: 'JACK_EXTRA_TURN',
          playerId: active.id,
          extraTurnsTotal: active.extraTurns,
        });
      }
    }

    if (isStopper) {
      active.extraTurns = 0;
    }

    if (active.extraTurns > 0) {
      active.extraTurns -= 1;
      this.state.turnNumber += 1;
      this.notifyBotsTurnAdvance();
      this.beginActiveTurn();
      return;
    }

    this.advanceToNextTurn();
  }

  private advanceToNextTurn(): void {
    const ordered = this.getOrderedPlayers();
    const currentIdx = ordered.findIndex(
      (p) => p.id === this.state.activePlayerId,
    );
    const nextIdx = currentIdx === -1 ? 0 : (currentIdx + 1) % ordered.length;
    const nextPlayer = ordered[nextIdx]!;

    if (this.state.stopperId !== null && nextPlayer.id === this.state.stopperId) {
      this.endRound();
      return;
    }

    this.state.activePlayerId = nextPlayer.id;
    this.state.turnNumber += 1;
    this.notifyBotsTurnAdvance();
    this.beginActiveTurn();
  }

  private notifyBotsTurnAdvance(): void {
    const active = this.state.activePlayerId
      ? this.state.players.find((p) => p.id === this.state.activePlayerId)
      : undefined;
    if (active && active.isBot) {
      this.botBrain.onTurnAdvance(
        active.id,
        active.botDifficulty ?? 'MEDIUM',
        this.state.turnNumber,
      );
    }
  }

  coupe(playerId: string, cardInstanceIds: string[]): void {
    if (COUPE_FORBIDDEN_PHASES.has(this.state.phase)) {
      throw new GameEngineError(
        'COUPE_NOT_ALLOWED_IN_PHASE',
        'Les coupes ne sont pas autorisées dans cette phase',
      );
    }

    if (
      this.state.phase === 'TURN_DISCARD_DECISION' &&
      playerId === this.state.activePlayerId
    ) {
      throw new GameEngineError(
        'COUPE_FORBIDDEN_DURING_DECISION',
        'Le joueur actif ne peut pas couper pendant sa décision de défausse',
      );
    }

    const topDiscard = this.state.discardPile.at(-1);
    if (!topDiscard) {
      throw new GameEngineError('DISCARD_EMPTY', 'La défausse est vide');
    }

    if (!Array.isArray(cardInstanceIds) || cardInstanceIds.length === 0) {
      throw new GameEngineError(
        'INVALID_COUPE_SELECTION',
        'Sélectionnez au moins 1 carte pour couper',
      );
    }

    const uniqueIds = new Set(cardInstanceIds);
    if (uniqueIds.size !== cardInstanceIds.length) {
      throw new GameEngineError(
        'INVALID_COUPE_SELECTION',
        'Cartes en double dans la coupe',
      );
    }

    const caller = this.getPlayer(playerId);
    const selectedCards: Card[] = [];
    for (const id of cardInstanceIds) {
      const card = caller.hand.find((c) => c.instanceId === id);
      if (!card) {
        throw new GameEngineError(
          'CARD_NOT_IN_HAND',
          'Une carte sélectionnée n’est plus dans votre main',
        );
      }
      selectedCards.push(card);
    }

    const strategy = getCoupeStrategy(this.state.config.allowAdditions);
    const isValid = strategy.validate(selectedCards, topDiscard);

    if (isValid) {
      const selectedSet = new Set(cardInstanceIds);
      caller.hand = caller.hand.filter((c) => !selectedSet.has(c.instanceId));
      this.state.discardPile.push(...selectedCards);

      const isOutOfTurn = caller.id !== this.state.activePlayerId;

      this.emitFx({
        type: 'COUPE_SUCCESS',
        playerId: caller.id,
        cards: selectedCards,
        isOutOfTurn,
      });

      if (caller.hand.length === 0 && this.state.stopperId === null) {
        this.state.stopperId = caller.id;
        caller.extraTurns = 0;
        caller.pendingEndPowers = caller.pendingEndPowers.filter(
          (p) => p !== 'JACK',
        );
        caller.stopsCalledInMatch += 1;
        this.emitFx({
          type: 'STOP_ANNOUNCED',
          stopperId: caller.id,
        });
      }

      const callerIsStopper = this.state.stopperId === caller.id;
      if (callerIsStopper) {
        caller.extraTurns = 0;
      }

      for (const card of selectedCards) {
        if (isOutOfTurn) {
          if (card.rank === 'K') {
            caller.pendingStartPowers.push('KING');
          } else if (card.rank === 'Q') {
            caller.pendingEndPowers.push('QUEEN');
          } else if (card.rank === 'J' && !callerIsStopper) {
            caller.pendingEndPowers.push('JACK');
          }
        } else {
          if (card.rank === 'K') {
            caller.pendingEndPowers.push('KING');
          } else if (card.rank === 'Q') {
            caller.pendingEndPowers.push('QUEEN');
          } else if (card.rank === 'J' && !callerIsStopper) {
            caller.pendingEndPowers.push('JACK');
          }
        }
      }

      this.broadcastState();
      this.scheduleBotCoupes();
      return;
    }

    // Coupe failure: reveal cards for 1200ms, draw 1 blind penalty card
    const token = randomUUID();
    const expiresAt = Date.now() + COUPE_FAIL_REVEAL_MS;
    this.state.coupeFailReveals[caller.id] = {
      cardIds: [...cardInstanceIds],
      expiresAt,
      token,
    };

    let penaltyCard: Card | null = null;
    if (this.ensureDeckHasCards()) {
      for (let i = 0; i < WRONG_COUPE_PENALTY_CARDS; i++) {
        if (!this.ensureDeckHasCards()) {
          break;
        }
        const drawn = this.state.deck.pop()!;
        caller.hand.push(drawn);
        penaltyCard = drawn;
      }
    }

    this.emitFx({
      type: 'COUPE_FAIL',
      playerId: caller.id,
      revealedCards: selectedCards,
      penaltyCardInstanceId: penaltyCard?.instanceId ?? null,
      revealDurationMs: COUPE_FAIL_REVEAL_MS,
    });

    this.broadcastState();

    const prevTimer = this.failRevealTimers.get(caller.id);
    if (prevTimer) {
      clearTimeout(prevTimer);
    }

    const revealTimer = setTimeout(() => {
      this.failRevealTimers.delete(caller.id);
      if (this.disposed) {
        return;
      }
      if (this.state.coupeFailReveals[caller.id]?.token === token) {
        delete this.state.coupeFailReveals[caller.id];
        this.broadcastState();
      }
    }, COUPE_FAIL_REVEAL_MS);
    revealTimer.unref?.();
    this.failRevealTimers.set(caller.id, revealTimer);
  }

  private ensureDeckHasCards(): boolean {
    if (this.state.deck.length > 0) {
      return true;
    }
    if (this.state.discardPile.length > 1) {
      const top = this.state.discardPile[this.state.discardPile.length - 1]!;
      const rest = this.state.discardPile.slice(0, -1);
      this.state.deck = shuffleDiscardWithCrypto(rest);
      this.state.discardPile = [top];
      this.emitFx({
        type: 'DECK_RESHUFFLED',
        newDeckCount: this.state.deck.length,
      });
      return true;
    }
    return false;
  }

  private endRound(): void {
    this.clearPhaseTimer();
    this.clearBotActionTimer();
    this.clearAllBotCoupeTimers();
    this.state.drawnCard = null;
    this.state.drawnFromDiscard = false;
    this.state.kingPeekTarget = null;
    this.state.kingPowerOrigin = null;
    this.state.coupeFailReveals = {};

    const stopperId =
      this.state.stopperId ??
      this.state.activePlayerId ??
      this.state.players[0]!.id;

    const results = rankRoundPlayers(this.state.players, stopperId);
    this.state.roundResults = results;

    const resultById = new Map(results.map((r) => [r.playerId, r]));
    for (const player of this.state.players) {
      const res = resultById.get(player.id);
      if (res) {
        player.totalScore = res.totalScore;
        player.lastRoundRawScore = res.rawScore;
        player.lastRoundFinalScore = res.finalRoundScore;
      }
    }

    if (results[0] && results[0].playerId === stopperId) {
      const stopper = this.state.players.find((p) => p.id === stopperId);
      if (stopper) {
        stopper.stopsSucceededInMatch += 1;
      }
    }

    const reachedTarget =
      this.state.config.mode === 'SINGLE_ROUND' ||
      this.state.players.some(
        (p) => p.totalScore >= this.state.config.targetScore,
      );

    if (reachedTarget) {
      this.state.phase = 'MATCH_END';
      const sortedWinner = [...this.state.players].sort((a, b) => {
        if (a.totalScore !== b.totalScore) {
          return a.totalScore - b.totalScore;
        }
        const aLast = a.lastRoundFinalScore ?? 0;
        const bLast = b.lastRoundFinalScore ?? 0;
        if (aLast !== bLast) {
          return aLast - bLast;
        }
        if (a.hand.length !== b.hand.length) {
          return a.hand.length - b.hand.length;
        }
        const aDist = resultById.get(a.id)?.rightDistance ?? 0;
        const bDist = resultById.get(b.id)?.rightDistance ?? 0;
        return aDist - bDist;
      });
      this.state.winnerId = sortedWinner[0]?.id ?? null;
      this.broadcastState();

      if (!this.matchEndPersisted) {
        this.matchEndPersisted = true;
        void Promise.resolve(this.callbacks.onMatchEnd?.(this.state)).catch(
          () => {
            // Persistence errors are logged in persistence module
          },
        );
      }
      return;
    }

    this.state.phase = 'ROUND_END';
    this.broadcastState();

    const hasConnectedHumanHost = this.state.players.some(
      (p) => p.id === this.state.hostId && !p.isBot && p.isConnected,
    );
    if (!hasConnectedHumanHost) {
      const delay =
        this.botDelayScale <= 0 ? 0 : this.roundEndAutoAdvanceMs;
      const advanceFn = () => {
        this.roundEndTimer = null;
        if (this.disposed || this.state.phase !== 'ROUND_END') {
          return;
        }
        this.state.roundNumber += 1;
        this.startRound();
      };
      if (delay <= 0) {
        this.roundEndTimer = setImmediate(advanceFn);
      } else {
        const timer = setTimeout(advanceFn, delay);
        timer.unref?.();
        this.roundEndTimer = timer;
      }
    }
  }

  nextRound(requesterId: string): void {
    if (this.state.phase !== 'ROUND_END') {
      throw new GameEngineError(
        'INVALID_PHASE',
        'La manche suivante ne peut démarrer qu’en fin de manche',
      );
    }
    if (requesterId !== this.state.hostId) {
      throw new GameEngineError(
        'NOT_HOST',
        'Seul l’hôte peut lancer la manche suivante',
      );
    }

    this.clearRoundEndTimer();
    this.state.roundNumber += 1;
    this.startRound();
  }

  handlePlayerDisconnect(playerId: string): void {
    const player = this.state.players.find((p) => p.id === playerId);
    if (!player || player.isBot) {
      return;
    }

    player.isConnected = false;
    player.disconnectedAt = Date.now();
    this.originalHumanProfiles.set(player.id, {
      name: player.name,
      avatarUrl: player.avatarUrl,
      cardBack: player.cardBack,
    });

    const existing = this.disconnectTimers.get(player.id);
    if (existing) {
      clearTimeout(existing);
    }

    if (
      this.state.phase !== 'LOBBY' &&
      this.state.phase !== 'MATCH_END'
    ) {
      const timer = setTimeout(() => {
        this.disconnectTimers.delete(player.id);
        if (this.disposed) {
          return;
        }
        this.replaceDisconnectedWithBot(player.id);
      }, this.disconnectGraceMs);
      timer.unref?.();
      this.disconnectTimers.set(player.id, timer);
    }

    this.broadcastState();
  }

  replaceDisconnectedWithBot(playerId: string): boolean {
    const player = this.state.players.find((p) => p.id === playerId);
    if (!player || player.isBot || player.isConnected) {
      return false;
    }

    const timer = this.disconnectTimers.get(playerId);
    if (timer) {
      clearTimeout(timer);
      this.disconnectTimers.delete(playerId);
    }

    if (!this.originalHumanProfiles.has(player.id)) {
      this.originalHumanProfiles.set(player.id, {
        name: player.name,
        avatarUrl: player.avatarUrl,
        cardBack: player.cardBack,
      });
    }

    player.originalHumanId = player.id;
    player.isBot = true;
    player.botDifficulty = 'MEDIUM';
    player.isConnected = true;
    player.disconnectedAt = null;
    player.name = `${player.name} (Bot)`;

    // Initialize bot's observable memory with any currently sanitized visible state
    const view = sanitizeStateForPlayer(this.state, player.id);
    this.botBrain.observeState(player.id, view);

    // If host was replaced by bot, transfer hostId to next connected non-bot human
    if (this.state.hostId === player.id) {
      const nextHuman = this.state.players.find(
        (p) => !p.isBot && p.isConnected && p.id !== player.id,
      );
      if (nextHuman) {
        this.state.hostId = nextHuman.id;
        this.callbacks.onHostChanged?.(nextHuman.id);
      }
    }

    // If in INITIAL_PEEK and not ready yet, finish peek for this bot
    if (this.state.phase === 'INITIAL_PEEK' && !player.hasPeekedReady) {
      if (player.peekedCardIds.length === 0) {
        const cap = Math.min(INITIAL_PEEK_COUNT, player.hand.length);
        player.peekedCardIds = player.hand.slice(0, cap).map((c) => c.instanceId);
      }
      player.hasPeekedReady = true;
      if (this.state.players.every((p) => p.hasPeekedReady)) {
        this.finishInitialPeek();
        return true;
      }
    }

    this.broadcastAndDriveBots();
    return true;
  }

  reclaimPlayer(
    userId: string,
    profile?: { name: string; avatarUrl: string | null; cardBack: PlayerState['cardBack'] },
  ): PlayerState | null {
    const player = this.state.players.find(
      (p) => p.id === userId || p.originalHumanId === userId,
    );
    if (!player) {
      return null;
    }

    const timer = this.disconnectTimers.get(player.id);
    if (timer) {
      clearTimeout(timer);
      this.disconnectTimers.delete(player.id);
    }

    const saved = this.originalHumanProfiles.get(userId);
    const wasBot = player.isBot;

    player.isBot = false;
    delete player.botDifficulty;
    player.originalHumanId = null;
    player.isConnected = true;
    player.disconnectedAt = null;
    if (profile) {
      player.name = profile.name;
      player.avatarUrl = profile.avatarUrl;
      player.cardBack = profile.cardBack;
    } else if (saved) {
      player.name = saved.name;
      player.avatarUrl = saved.avatarUrl;
      player.cardBack = saved.cardBack;
    }

    if (wasBot) {
      this.botBrain.clearBot(player.id);
      if (this.state.activePlayerId === player.id) {
        this.clearBotActionTimer();
      }
      const coupeTimer = this.botCoupeTimers.get(player.id);
      if (coupeTimer) {
        clearTimeout(coupeTimer as ReturnType<typeof setTimeout>);
        clearImmediate(coupeTimer as ReturnType<typeof setImmediate>);
        this.botCoupeTimers.delete(player.id);
      }
    }

    // If current host is a bot, restore host to returning human
    const currentHost = this.state.players.find((p) => p.id === this.state.hostId);
    if (!currentHost || currentHost.isBot) {
      this.state.hostId = player.id;
      this.callbacks.onHostChanged?.(player.id);
    }

    this.broadcastState();
    return player;
  }

  private scheduleBotActions(): void {
    this.clearBotActionTimer();
    if (this.disposed) {
      return;
    }

    const active = this.state.activePlayerId
      ? this.state.players.find((p) => p.id === this.state.activePlayerId)
      : undefined;

    if (!active || !active.isBot) {
      return;
    }

    const phase = this.state.phase;
    if (
      phase !== 'TURN_ACTION' &&
      phase !== 'TURN_DISCARD_DECISION' &&
      phase !== 'POWER_KING' &&
      phase !== 'POWER_QUEEN'
    ) {
      return;
    }

    const difficulty = active.botDifficulty ?? 'MEDIUM';
    const delayMs = this.botBrain.getActionDelayMs(difficulty, this.botDelayScale);
    const expectedTurn = this.state.turnNumber;
    const expectedPhase = this.state.phase;
    const expectedBotId = active.id;

    const runAction = () => {
      this.botActionTimer = null;
      if (
        this.disposed ||
        this.state.phase !== expectedPhase ||
        this.state.turnNumber !== expectedTurn ||
        this.state.activePlayerId !== expectedBotId
      ) {
        return;
      }
      const bot = this.state.players.find((p) => p.id === expectedBotId);
      if (!bot || !bot.isBot) {
        return;
      }
      this.executeBotTurnAction(bot);
    };

    if (delayMs <= 0) {
      this.botActionTimer = setImmediate(runAction);
    } else {
      const timer = setTimeout(runAction, delayMs);
      timer.unref?.();
      this.botActionTimer = timer;
    }
  }

  private executeBotTurnAction(bot: PlayerState): void {
    const difficulty = bot.botDifficulty ?? 'MEDIUM';
    const view = sanitizeStateForPlayer(this.state, bot.id);
    this.botBrain.observeState(bot.id, view);

    try {
      switch (this.state.phase) {
        case 'TURN_ACTION': {
          const me = view.players.find((p) => p.id === bot.id);
          if (
            me &&
            me.handCount === 0 &&
            view.deckCount === 0 &&
            view.discardCount <= 1
          ) {
            if (this.state.stopperId === null) {
              this.callStop(bot.id);
            } else {
              this.advanceToNextTurn();
            }
            return;
          }

          const action = this.botBrain.decideTurnAction(bot.id, view, difficulty);
          if (action.type === 'CALL_STOP' && this.state.stopperId === null) {
            this.callStop(bot.id);
          } else if (action.type === 'DRAW_DISCARD') {
            this.draw(bot.id, 'DISCARD', action.targetCardInstanceId);
          } else {
            if (this.state.deck.length > 0 || this.state.discardPile.length > 1) {
              this.draw(bot.id, 'DECK');
            } else if (
              this.state.discardPile.length > 0 &&
              bot.hand.length > 0
            ) {
              this.draw(bot.id, 'DISCARD', bot.hand[0]!.instanceId);
            } else if (this.state.stopperId === null) {
              this.callStop(bot.id);
            } else {
              this.advanceToNextTurn();
            }
          }
          break;
        }

        case 'TURN_DISCARD_DECISION': {
          const decision = this.botBrain.decideDiscardDecision(
            bot.id,
            view,
            difficulty,
          );
          if (
            decision.type === 'DISCARD_DRAWN' &&
            !this.state.drawnFromDiscard
          ) {
            this.discardDrawn(bot.id);
          } else if (
            decision.type === 'SWAP_DRAWN' &&
            bot.hand.some((c) => c.instanceId === decision.targetCardInstanceId)
          ) {
            this.swapDrawn(bot.id, decision.targetCardInstanceId);
          } else if (!this.state.drawnFromDiscard) {
            this.discardDrawn(bot.id);
          } else if (bot.hand.length > 0) {
            this.swapDrawn(bot.id, bot.hand[0]!.instanceId);
          }
          break;
        }

        case 'POWER_KING': {
          if (this.state.kingPeekTarget === null) {
            const target = this.botBrain.decideKingSelect(
              bot.id,
              view,
              difficulty,
            );
            if (target) {
              this.kingSelect(bot.id, target.targetPlayerId, target.cardInstanceId);
              const updatedView = sanitizeStateForPlayer(this.state, bot.id);
              this.botBrain.observeState(bot.id, updatedView);
            }
          }
          this.kingConfirm(bot.id);
          break;
        }

        case 'POWER_QUEEN': {
          const choice = this.botBrain.decideQueenSwap(bot.id, view, difficulty);
          if (choice) {
            this.queenSwap(bot.id, choice.first, choice.second);
          } else {
            this.processTurnEndPowers();
          }
          break;
        }

        default:
          break;
      }
    } catch {
      // Fallback to phase timeout if a concurrent action invalidated the bot's choice
      this.handlePhaseTimeout();
    }
  }

  private scheduleBotCoupes(): void {
    this.clearAllBotCoupeTimers();
    if (this.disposed) {
      return;
    }

    if (
      COUPE_FORBIDDEN_PHASES.has(this.state.phase) ||
      this.state.discardPile.length === 0
    ) {
      return;
    }

    const topDiscardId = this.state.discardPile.at(-1)?.instanceId;

    for (const player of this.state.players) {
      if (!player.isBot || player.hand.length === 0) {
        continue;
      }
      if (
        this.state.phase === 'TURN_DISCARD_DECISION' &&
        player.id === this.state.activePlayerId
      ) {
        continue;
      }

      const difficulty = player.botDifficulty ?? 'MEDIUM';
      const view = sanitizeStateForPlayer(this.state, player.id);
      const candidateIds = this.botBrain.decideCoupe(player.id, view, difficulty);
      if (!candidateIds || candidateIds.length === 0) {
        continue;
      }

      const delayMs = this.botBrain.getCoupeDelayMs(
        difficulty,
        this.botDelayScale,
      );

      const attemptCoupe = () => {
        this.botCoupeTimers.delete(player.id);
        if (this.disposed || !player.isBot) {
          return;
        }
        if (COUPE_FORBIDDEN_PHASES.has(this.state.phase)) {
          return;
        }
        if (this.state.discardPile.at(-1)?.instanceId !== topDiscardId) {
          return;
        }
        if (
          this.state.phase === 'TURN_DISCARD_DECISION' &&
          player.id === this.state.activePlayerId
        ) {
          return;
        }
        try {
          this.coupe(player.id, candidateIds);
        } catch {
          // Top discard or hand changed before reaction executed
        }
      };

      if (delayMs <= 0) {
        this.botCoupeTimers.set(player.id, setImmediate(attemptCoupe));
      } else {
        const timer = setTimeout(attemptCoupe, delayMs);
        timer.unref?.();
        this.botCoupeTimers.set(player.id, timer);
      }
    }
  }
}
