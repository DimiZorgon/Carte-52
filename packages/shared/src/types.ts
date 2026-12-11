export type Suit = 'HEARTS' | 'DIAMONDS' | 'CLUBS' | 'SPADES';

export type Rank =
  | 'A'
  | '2'
  | '3'
  | '4'
  | '5'
  | '6'
  | '7'
  | '8'
  | '9'
  | '10'
  | 'J'
  | 'Q'
  | 'K';

export type GamePhase =
  | 'LOBBY'
  | 'DEALING'
  | 'INITIAL_PEEK'
  | 'TURN_START_POWERS'
  | 'TURN_ACTION'
  | 'TURN_DISCARD_DECISION'
  | 'POWER_KING'
  | 'POWER_QUEEN'
  | 'TURN_END_POWERS'
  | 'ROUND_END'
  | 'MATCH_END';

export type GameMode = 'SINGLE_ROUND' | 'TARGET_SCORE';

export type BotDifficulty = 'EASY' | 'MEDIUM' | 'HARD';

export type CardBackId =
  | 'classic_red'
  | 'royal_blue'
  | 'emerald_gold'
  | 'obsidian_noir'
  | 'bordeaux_vintage'
  | 'purple_ornate';

export type TurnTimeoutOption = 10 | 20 | 30 | 60 | null;

export type TargetScoreOption = 50 | 100 | 200;

export interface Card {
  instanceId: string; // UUID v4
  suit: Suit;
  rank: Rank;
}

export interface ClientCard {
  instanceId: string;
  suit?: Suit;
  rank?: Rank;
  isVisible: boolean;
}

export interface RoomConfig {
  maxPlayers: number; // [2..8], default 4
  initialHandSize: number; // [3..6], default 4
  mode: GameMode; // default 'TARGET_SCORE'
  targetScore: TargetScoreOption; // 50 | 100 | 200, default 100
  turnTimeoutSec: TurnTimeoutOption; // 10 | 20 | 30 | 60 | null, default 30
  allowAdditions: boolean; // V2 hook, strictly false in V1
  visibility: 'PRIVATE' | 'PUBLIC'; // V2 hook, default 'PRIVATE'
}

export interface PlayerState {
  id: string;
  name: string;
  avatarUrl: string | null;
  cardBack: CardBackId;
  seatIndex: number;
  isBot: boolean;
  botDifficulty?: BotDifficulty;
  originalHumanId: string | null;
  isConnected: boolean;
  disconnectedAt: number | null;
  hand: Card[];
  peekedCardIds: string[];
  hasPeekedReady: boolean;
  extraTurns: number;
  pendingStartPowers: Array<'KING'>;
  pendingEndPowers: Array<'KING' | 'QUEEN' | 'JACK'>;
  totalScore: number;
  stopsCalledInMatch: number;
  stopsSucceededInMatch: number;
  lastRoundRawScore?: number;
  lastRoundFinalScore?: number;
}

export interface SanitizedPlayerState {
  id: string;
  name: string;
  avatarUrl: string | null;
  cardBack: CardBackId;
  seatIndex: number;
  isBot: boolean;
  botDifficulty?: BotDifficulty;
  originalHumanId: string | null;
  isConnected: boolean;
  hand: ClientCard[];
  handCount: number;
  hasPeekedReady: boolean;
  extraTurns: number;
  totalScore: number;
  lastRoundRawScore?: number;
  lastRoundFinalScore?: number;
}

export interface KingPeekTarget {
  playerId: string;
  cardInstanceId: string;
  card: Card;
}

export interface RoundPlayerResult {
  playerId: string;
  name: string;
  seatIndex: number;
  rank: number; // 1..N
  hand: Card[];
  rawScore: number;
  finalRoundScore: number;
  totalScore: number;
  rightDistance: number;
  isStopper: boolean;
  stopDoubled: boolean;
}

export interface CoupeFailReveal {
  cardIds: string[];
  expiresAt: number;
  token: string;
}

export interface ServerGameState {
  roomCode: string;
  hostId: string;
  config: RoomConfig;
  phase: GamePhase;
  roundNumber: number;
  turnNumber: number;
  players: PlayerState[];
  deck: Card[];
  discardPile: Card[];
  activePlayerId: string | null;
  drawnCard: Card | null;
  drawnFromDiscard: boolean;
  kingPeekTarget: KingPeekTarget | null;
  kingPowerOrigin: 'START_OF_TURN' | 'END_OF_TURN' | null;
  stopperId: string | null;
  phaseDeadlineAt: number | null;
  coupeFailReveals: Record<string, CoupeFailReveal>;
  roundResults: RoundPlayerResult[] | null;
  winnerId: string | null;
  chatEnabled: boolean; // V2 flag, always false in V1
}

export interface ClientGameState {
  roomCode: string;
  hostId: string;
  config: RoomConfig;
  phase: GamePhase;
  roundNumber: number;
  turnNumber: number;
  players: SanitizedPlayerState[];
  deckCount: number;
  topDiscard: Card | null;
  discardCount: number;
  activePlayerId: string | null;
  drawnCard: Card | null; // non-null ONLY for activePlayerId in TURN_DISCARD_DECISION
  kingPeekTarget: KingPeekTarget | null; // non-null ONLY for activePlayerId in POWER_KING
  stopperId: string | null;
  phaseDeadlineAt: number | null;
  roundResults: RoundPlayerResult[] | null;
  winnerId: string | null;
  chatEnabled: boolean;
}

export type GameFxEvent =
  | {
      type: 'DEAL_CARDS';
      roundNumber: number;
      playerIds: string[];
      cardsPerPlayer: number;
    }
  | {
      type: 'CARD_DRAWN';
      playerId: string;
      source: 'DECK' | 'DISCARD';
      cardInstanceId: string;
      topDiscardAfter: Card | null;
    }
  | {
      type: 'CARD_SWAPPED_HAND';
      playerId: string;
      replacedCardInstanceId: string;
      placedCardInstanceId: string;
      discardedCard: Card;
    }
  | {
      type: 'CARD_DISCARDED';
      playerId: string;
      card: Card;
    }
  | {
      type: 'COUPE_SUCCESS';
      playerId: string;
      cards: Card[];
      isOutOfTurn: boolean;
    }
  | {
      type: 'COUPE_FAIL';
      playerId: string;
      revealedCards: Card[];
      penaltyCardInstanceId: string | null;
      revealDurationMs: 1200;
    }
  | {
      type: 'KING_THINKING';
      playerId: string;
    }
  | {
      type: 'QUEEN_SWAP';
      playerId: string;
      first: { playerId: string; cardInstanceId: string };
      second: { playerId: string; cardInstanceId: string };
    }
  | {
      type: 'JACK_EXTRA_TURN';
      playerId: string;
      extraTurnsTotal: number;
    }
  | {
      type: 'STOP_ANNOUNCED';
      stopperId: string;
    }
  | {
      type: 'DECK_RESHUFFLED';
      newDeckCount: number;
    }
  | {
      type: 'REACTION_BURST';
      playerId: string;
      emoji: string;
      timestamp: number;
    };
