import type { Rank, RoomConfig, Suit } from './types.js';

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 8;

export const MIN_HAND_SIZE = 3;
export const MAX_HAND_SIZE = 6;
export const DEFAULT_HAND_SIZE = 4;

export const INITIAL_PEEK_COUNT = 2;
export const WRONG_COUPE_PENALTY_CARDS = 1;
export const COUPE_FAIL_REVEAL_MS = 1200;
export const DISCONNECT_GRACE_MS = 45_000;
export const REACTION_RATE_LIMIT_MS = 1500;

export const ALLOWED_TURN_TIMEOUTS = [10, 20, 30, 60, null] as const;
export const ALLOWED_TARGET_SCORES = [50, 100, 200] as const;

export const CARD_BACK_IDS = [
  'classic_red',
  'royal_blue',
  'emerald_gold',
  'obsidian_noir',
  'bordeaux_vintage',
  'purple_ornate',
] as const;

export const ALLOWED_REACTION_EMOJIS = [
  '🔥',
  '😱',
  '😂',
  '👑',
  '💀',
  '👏',
  '🤫',
  '⚡',
] as const;

export const SUITS: readonly Suit[] = [
  'HEARTS',
  'DIAMONDS',
  'CLUBS',
  'SPADES',
] as const;

export const RANKS: readonly Rank[] = [
  'A',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  '10',
  'J',
  'Q',
  'K',
] as const;

export const DEFAULT_ROOM_CONFIG: RoomConfig = {
  maxPlayers: 4,
  initialHandSize: DEFAULT_HAND_SIZE,
  mode: 'TARGET_SCORE',
  targetScore: 100,
  turnTimeoutSec: 30,
  allowAdditions: false,
  visibility: 'PRIVATE',
};

export const FEATURE_FLAGS = {
  CHAT_NAMESPACE_ENABLED: false,
  PUBLIC_ROOMS_ENABLED: false,
  ADDITION_COUPE_ENABLED: false,
} as const;
