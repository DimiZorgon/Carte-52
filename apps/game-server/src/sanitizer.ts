import type {
  Card,
  ClientCard,
  ClientGameState,
  KingPeekTarget,
  PlayerState,
  RoundPlayerResult,
  SanitizedPlayerState,
  ServerGameState,
} from '@carte52/shared';

function cloneCard(card: Card): Card {
  return {
    instanceId: card.instanceId,
    suit: card.suit,
    rank: card.rank,
  };
}

function sanitizeCardForViewer(
  card: Card,
  player: PlayerState,
  serverState: ServerGameState,
  viewerId: string,
  now: number,
): ClientCard {
  const isRoundOrMatchEnd =
    serverState.phase === 'ROUND_END' || serverState.phase === 'MATCH_END';

  if (isRoundOrMatchEnd) {
    return {
      instanceId: card.instanceId,
      suit: card.suit,
      rank: card.rank,
      isVisible: true,
    };
  }

  if (
    serverState.phase === 'INITIAL_PEEK' &&
    player.id === viewerId &&
    player.peekedCardIds.includes(card.instanceId)
  ) {
    return {
      instanceId: card.instanceId,
      suit: card.suit,
      rank: card.rank,
      isVisible: true,
    };
  }

  const failReveal = serverState.coupeFailReveals[player.id];
  if (
    failReveal &&
    failReveal.expiresAt > now &&
    failReveal.cardIds.includes(card.instanceId)
  ) {
    return {
      instanceId: card.instanceId,
      suit: card.suit,
      rank: card.rank,
      isVisible: true,
    };
  }

  return {
    instanceId: card.instanceId,
    isVisible: false,
  };
}

function sanitizePlayer(
  player: PlayerState,
  serverState: ServerGameState,
  viewerId: string,
  now: number,
): SanitizedPlayerState {
  const sanitized: SanitizedPlayerState = {
    id: player.id,
    name: player.name,
    avatarUrl: player.avatarUrl,
    cardBack: player.cardBack,
    seatIndex: player.seatIndex,
    isBot: player.isBot,
    originalHumanId: player.originalHumanId,
    isConnected: player.isConnected,
    hand: player.hand.map((card) =>
      sanitizeCardForViewer(card, player, serverState, viewerId, now),
    ),
    handCount: player.hand.length,
    hasPeekedReady: player.hasPeekedReady,
    extraTurns: player.extraTurns,
    totalScore: player.totalScore,
  };

  if (player.botDifficulty !== undefined) {
    sanitized.botDifficulty = player.botDifficulty;
  }
  if (player.lastRoundRawScore !== undefined) {
    sanitized.lastRoundRawScore = player.lastRoundRawScore;
  }
  if (player.lastRoundFinalScore !== undefined) {
    sanitized.lastRoundFinalScore = player.lastRoundFinalScore;
  }

  return sanitized;
}

export function sanitizeStateForPlayer(
  serverState: ServerGameState,
  viewerId: string,
  now: number = Date.now(),
): ClientGameState {
  const topDiscardRaw =
    serverState.discardPile.length > 0
      ? serverState.discardPile[serverState.discardPile.length - 1]
      : undefined;

  const drawnCard: Card | null =
    serverState.phase === 'TURN_DISCARD_DECISION' &&
    serverState.activePlayerId === viewerId &&
    serverState.drawnCard !== null
      ? cloneCard(serverState.drawnCard)
      : null;

  const kingPeekTarget: KingPeekTarget | null =
    serverState.phase === 'POWER_KING' &&
    serverState.activePlayerId === viewerId &&
    serverState.kingPeekTarget !== null
      ? {
          playerId: serverState.kingPeekTarget.playerId,
          cardInstanceId: serverState.kingPeekTarget.cardInstanceId,
          card: cloneCard(serverState.kingPeekTarget.card),
        }
      : null;

  const showRoundResults =
    serverState.phase === 'ROUND_END' || serverState.phase === 'MATCH_END';

  const roundResults: RoundPlayerResult[] | null =
    showRoundResults && serverState.roundResults !== null
      ? serverState.roundResults.map((result) => ({
          ...result,
          hand: result.hand.map(cloneCard),
        }))
      : null;

  return {
    roomCode: serverState.roomCode,
    hostId: serverState.hostId,
    config: { ...serverState.config },
    phase: serverState.phase,
    roundNumber: serverState.roundNumber,
    turnNumber: serverState.turnNumber,
    players: serverState.players.map((p) =>
      sanitizePlayer(p, serverState, viewerId, now),
    ),
    deckCount: serverState.deck.length,
    topDiscard: topDiscardRaw ? cloneCard(topDiscardRaw) : null,
    discardCount: serverState.discardPile.length,
    activePlayerId: serverState.activePlayerId,
    drawnCard,
    kingPeekTarget,
    stopperId: serverState.stopperId,
    phaseDeadlineAt: serverState.phaseDeadlineAt,
    roundResults,
    winnerId: serverState.winnerId,
    chatEnabled: serverState.chatEnabled,
  };
}
