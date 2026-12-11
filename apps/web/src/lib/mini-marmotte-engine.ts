import {
  computeHandScore,
  createDeckWithRng,
  getCardPoints,
  IdenticalRankStrategy,
  rankRoundPlayers,
  type Card,
  type Rank,
  type RoundPlayerResult,
} from '@carte52/shared';

export type MiniPhase =
  | 'READY'
  | 'DECISION'
  | 'POWER_KING'
  | 'POWER_QUEEN'
  | 'ROUND_OVER';

export interface MiniCardSlot {
  card: Card;
  revealedToVisitor: boolean;
}

export interface MiniQueenPick {
  owner: 'visitor' | 'opponent';
  index: number;
}

export interface MiniKingSpiedTarget {
  owner: 'visitor' | 'opponent';
  index: number;
  card: Card;
}

export interface MiniMarmotteState {
  phase: MiniPhase;
  visitorHand: MiniCardSlot[];
  opponentHand: MiniCardSlot[];
  opponentName: string;
  deck: Card[];
  discardPile: Card[];
  drawnCard: Card | null;
  drawnFromDiscard: boolean;
  selectedHandIndex: number | null;
  queenFirstPick: MiniQueenPick | null;
  kingSpiedTarget: MiniKingSpiedTarget | null;
  extraTurns: number;
  statusMessage: string;
  lastActionKind: 'info' | 'success' | 'error';
  roundResults: RoundPlayerResult[] | null;
}

const identicalRankStrategy = new IdenticalRankStrategy();

const RANK_FR: Record<Rank, string> = {
  A: 'As',
  '2': '2',
  '3': '3',
  '4': '4',
  '5': '5',
  '6': '6',
  '7': '7',
  '8': '8',
  '9': '9',
  '10': '10',
  J: 'Valet',
  Q: 'Dame',
  K: 'Roi',
};

const SUIT_FR = {
  SPADES: 'Pique',
  HEARTS: 'Cœur',
  DIAMONDS: 'Carreau',
  CLUBS: 'Trèfle',
} as const;

export function formatMiniCardLabel(card: Card): string {
  return `${RANK_FR[card.rank]} de ${SUIT_FR[card.suit]}`;
}

export function getMiniCardPoints(rank: Rank): number {
  return getCardPoints(rank);
}

export function getMatchingCutIndex(state: MiniMarmotteState): number | null {
  const topDiscard = state.discardPile[state.discardPile.length - 1];
  if (!topDiscard || state.phase !== 'READY') {
    return null;
  }
  const idx = state.visitorHand.findIndex(
    (slot) => slot.revealedToVisitor && slot.card.rank === topDiscard.rank,
  );
  return idx >= 0 ? idx : null;
}

export function getVisitorKnownScore(state: MiniMarmotteState): number {
  const knownCards = state.visitorHand
    .filter((slot) => slot.revealedToVisitor)
    .map((slot) => slot.card);
  return computeHandScore(knownCards);
}

export function createCuratedMiniDeal(): MiniMarmotteState {
  return {
    phase: 'READY',
    opponentName: 'M. Verne',
    visitorHand: [
      {
        card: { instanceId: 'cur-v-10s', suit: 'SPADES', rank: '10' },
        revealedToVisitor: true,
      },
      {
        card: { instanceId: 'cur-v-7d', suit: 'DIAMONDS', rank: '7' },
        revealedToVisitor: true,
      },
      {
        card: { instanceId: 'cur-v-4c', suit: 'CLUBS', rank: '4' },
        revealedToVisitor: false,
      },
      {
        card: { instanceId: 'cur-v-qh', suit: 'HEARTS', rank: 'Q' },
        revealedToVisitor: false,
      },
    ],
    opponentHand: [
      {
        card: { instanceId: 'cur-o-ah', suit: 'HEARTS', rank: 'A' },
        revealedToVisitor: false,
      },
      {
        card: { instanceId: 'cur-o-9c', suit: 'CLUBS', rank: '9' },
        revealedToVisitor: false,
      },
      {
        card: { instanceId: 'cur-o-5d', suit: 'DIAMONDS', rank: '5' },
        revealedToVisitor: false,
      },
      {
        card: { instanceId: 'cur-o-kd', suit: 'DIAMONDS', rank: 'K' },
        revealedToVisitor: false,
      },
    ],
    discardPile: [{ instanceId: 'cur-d-7h', suit: 'HEARTS', rank: '7' }],
    deck: [
      { instanceId: 'cur-k-ks', suit: 'SPADES', rank: 'K' },
      { instanceId: 'cur-k-qd', suit: 'DIAMONDS', rank: 'Q' },
      { instanceId: 'cur-k-jh', suit: 'HEARTS', rank: 'J' },
      { instanceId: 'cur-k-2c', suit: 'CLUBS', rank: '2' },
      { instanceId: 'cur-k-ad', suit: 'DIAMONDS', rank: 'A' },
      { instanceId: 'cur-k-8s', suit: 'SPADES', rank: '8' },
      { instanceId: 'cur-k-6h', suit: 'HEARTS', rank: '6' },
      { instanceId: 'cur-k-10d', suit: 'DIAMONDS', rank: '10' },
    ],
    drawnCard: null,
    drawnFromDiscard: false,
    selectedHandIndex: null,
    queenFirstPick: null,
    kingSpiedTarget: null,
    extraTurns: 0,
    statusMessage: '7♦ correspond au 7♥ de la défausse : coupez en 1 clic, piochez ou testez un pouvoir.',
    lastActionKind: 'info',
    roundResults: null,
  };
}

export function createRandomMiniDeal(): MiniMarmotteState {
  let seq = 0;
  const deck = createDeckWithRng(
    2,
    (min, maxExclusive) =>
      min + Math.floor(Math.random() * (maxExclusive - min)),
    () => `rand-${Date.now()}-${seq++}`,
  );

  const visitorHand: MiniCardSlot[] = deck.slice(0, 4).map((card, index) => ({
    card,
    revealedToVisitor: index < 2,
  }));
  const opponentHand: MiniCardSlot[] = deck.slice(4, 8).map((card) => ({
    card,
    revealedToVisitor: false,
  }));
  const topDiscard = deck[8]!;
  const remainingDeck = deck.slice(9);

  return {
    phase: 'READY',
    opponentName: 'M. Verne',
    visitorHand,
    opponentHand,
    discardPile: [topDiscard],
    deck: remainingDeck,
    drawnCard: null,
    drawnFromDiscard: false,
    selectedHandIndex: null,
    queenFirstPick: null,
    kingSpiedTarget: null,
    extraTurns: 0,
    statusMessage: `Nouvelle donne · Défausse : ${formatMiniCardLabel(topDiscard)}.`,
    lastActionKind: 'info',
    roundResults: null,
  };
}

function replenishDeckIfEmpty(
  deck: Card[],
  discardPile: Card[],
): { deck: Card[]; discardPile: Card[] } {
  if (deck.length > 0 || discardPile.length <= 1) {
    return { deck, discardPile };
  }
  const top = discardPile[discardPile.length - 1]!;
  const recycled = discardPile.slice(0, -1).reverse();
  return {
    deck: recycled,
    discardPile: [top],
  };
}

export function drawFromDeck(state: MiniMarmotteState): MiniMarmotteState {
  if (state.phase !== 'READY') {
    return state;
  }
  const { deck, discardPile } = replenishDeckIfEmpty(
    state.deck,
    state.discardPile,
  );
  if (deck.length === 0) {
    return {
      ...state,
      lastActionKind: 'error',
      statusMessage: 'Pioche épuisée. Annoncez Marmotte ou relancez une donne.',
    };
  }
  const [drawnCard, ...restDeck] = deck;
  return {
    ...state,
    phase: 'DECISION',
    deck: restDeck,
    discardPile,
    drawnCard: drawnCard!,
    drawnFromDiscard: false,
    selectedHandIndex: null,
    kingSpiedTarget: null,
    lastActionKind: 'info',
    statusMessage: `Pioché : ${formatMiniCardLabel(drawnCard!)} (${getCardPoints(drawnCard!.rank)} pt). Échangez ou défaussez.`,
  };
}

export function drawFromDiscard(state: MiniMarmotteState): MiniMarmotteState {
  if (state.phase !== 'READY' || state.discardPile.length === 0) {
    return state;
  }
  const topDiscard = state.discardPile[state.discardPile.length - 1]!;
  return {
    ...state,
    phase: 'DECISION',
    discardPile: state.discardPile.slice(0, -1),
    drawnCard: topDiscard,
    drawnFromDiscard: true,
    selectedHandIndex: null,
    kingSpiedTarget: null,
    lastActionKind: 'info',
    statusMessage: `${formatMiniCardLabel(topDiscard)} pris en défausse : cliquez sur une de vos cartes pour échanger.`,
  };
}

export function swapDrawnWithHand(
  state: MiniMarmotteState,
  handIndex: number,
): MiniMarmotteState {
  if (
    state.phase !== 'DECISION' ||
    !state.drawnCard ||
    handIndex < 0 ||
    handIndex >= state.visitorHand.length
  ) {
    return state;
  }

  const replacedSlot = state.visitorHand[handIndex]!;
  const nextVisitorHand = state.visitorHand.map((slot, index) =>
    index === handIndex
      ? { card: state.drawnCard!, revealedToVisitor: true }
      : slot,
  );

  return {
    ...state,
    phase: 'READY',
    visitorHand: nextVisitorHand,
    discardPile: [...state.discardPile, replacedSlot.card],
    drawnCard: null,
    drawnFromDiscard: false,
    selectedHandIndex: null,
    lastActionKind: 'success',
    statusMessage: `Échange : ${formatMiniCardLabel(state.drawnCard)} remplace ${formatMiniCardLabel(replacedSlot.card)}.`,
  };
}

export function discardDrawnCard(state: MiniMarmotteState): MiniMarmotteState {
  if (
    state.phase !== 'DECISION' ||
    !state.drawnCard ||
    state.drawnFromDiscard
  ) {
    return state;
  }

  const discarded = state.drawnCard;
  const nextDiscardPile = [...state.discardPile, discarded];

  if (discarded.rank === 'K') {
    return {
      ...state,
      phase: 'POWER_KING',
      discardPile: nextDiscardPile,
      drawnCard: null,
      drawnFromDiscard: false,
      kingSpiedTarget: null,
      lastActionKind: 'info',
      statusMessage: 'Roi défaussé : touchez une carte sur la table pour la consulter.',
    };
  }

  if (discarded.rank === 'Q') {
    return {
      ...state,
      phase: 'POWER_QUEEN',
      discardPile: nextDiscardPile,
      drawnCard: null,
      drawnFromDiscard: false,
      queenFirstPick: null,
      lastActionKind: 'info',
      statusMessage: 'Dame défaussée : touchez 2 cartes distinctes pour les échanger.',
    };
  }

  if (discarded.rank === 'J') {
    const nextExtraTurns = state.extraTurns + 1;
    return {
      ...state,
      phase: 'READY',
      discardPile: nextDiscardPile,
      drawnCard: null,
      drawnFromDiscard: false,
      extraTurns: nextExtraTurns,
      lastActionKind: 'success',
      statusMessage: `Valet défaussé : +1 tour bonus (${nextExtraTurns}).`,
    };
  }

  return {
    ...state,
    phase: 'READY',
    discardPile: nextDiscardPile,
    drawnCard: null,
    drawnFromDiscard: false,
    lastActionKind: 'info',
    statusMessage: `${formatMiniCardLabel(discarded)} défaussé.`,
  };
}

export function selectHandCard(
  state: MiniMarmotteState,
  index: number,
): MiniMarmotteState {
  if (
    state.phase !== 'READY' ||
    index < 0 ||
    index >= state.visitorHand.length
  ) {
    return state;
  }
  const nextSelected = state.selectedHandIndex === index ? null : index;
  return {
    ...state,
    selectedHandIndex: nextSelected,
  };
}

export function coupeCard(
  state: MiniMarmotteState,
  indexOverride?: number,
): MiniMarmotteState {
  if (state.phase !== 'READY' || state.discardPile.length === 0) {
    return state;
  }

  const targetIndex = indexOverride ?? state.selectedHandIndex;
  if (
    targetIndex === null ||
    targetIndex < 0 ||
    targetIndex >= state.visitorHand.length
  ) {
    return {
      ...state,
      lastActionKind: 'error',
      statusMessage: 'Sélectionnez une carte de votre main pour couper.',
    };
  }

  const topDiscard = state.discardPile[state.discardPile.length - 1]!;
  const targetSlot = state.visitorHand[targetIndex]!;
  const isValid = identicalRankStrategy.validate([targetSlot.card], topDiscard);

  if (isValid) {
    const nextVisitorHand = state.visitorHand.filter(
      (_, index) => index !== targetIndex,
    );
    const nextDiscardPile = [...state.discardPile, targetSlot.card];
    const baseState: MiniMarmotteState = {
      ...state,
      visitorHand: nextVisitorHand,
      discardPile: nextDiscardPile,
      selectedHandIndex: null,
      lastActionKind: 'success',
      statusMessage: `Coupe réussie : ${formatMiniCardLabel(targetSlot.card)} posé (${nextVisitorHand.length} carte${nextVisitorHand.length > 1 ? 's' : ''}).`,
    };

    if (nextVisitorHand.length === 0) {
      return callMarmotte(baseState);
    }
    return baseState;
  }

  const { deck, discardPile } = replenishDeckIfEmpty(
    state.deck,
    state.discardPile,
  );
  const [penaltyCard, ...restDeck] = deck;
  const revealedHand = state.visitorHand.map((slot, index) =>
    index === targetIndex ? { ...slot, revealedToVisitor: true } : slot,
  );
  const nextVisitorHand = penaltyCard
    ? [...revealedHand, { card: penaltyCard, revealedToVisitor: false }]
    : revealedHand;

  const statusMessage = penaltyCard
    ? `Coupe invalide (${formatMiniCardLabel(targetSlot.card)} ≠ ${RANK_FR[topDiscard.rank]}) : +1 carte de pénalité.`
    : `Coupe invalide (${RANK_FR[targetSlot.card.rank]} ≠ ${RANK_FR[topDiscard.rank]}) : aucune carte restante en pioche pour la pénalité.`;

  return {
    ...state,
    visitorHand: nextVisitorHand,
    deck: restDeck,
    discardPile,
    selectedHandIndex: null,
    lastActionKind: 'error',
    statusMessage,
  };
}

export function triggerDemoPower(
  state: MiniMarmotteState,
  power: 'KING' | 'QUEEN' | 'JACK',
): MiniMarmotteState {
  if (state.phase !== 'READY') {
    return state;
  }

  if (power === 'KING') {
    return {
      ...state,
      phase: 'POWER_KING',
      selectedHandIndex: null,
      kingSpiedTarget: null,
      lastActionKind: 'info',
      statusMessage: 'Pouvoir Roi : cliquez sur une carte de la table pour la voir.',
    };
  }

  if (power === 'QUEEN') {
    return {
      ...state,
      phase: 'POWER_QUEEN',
      selectedHandIndex: null,
      queenFirstPick: null,
      lastActionKind: 'info',
      statusMessage: 'Pouvoir Dame : touchez 2 cartes distinctes pour les échanger.',
    };
  }

  const nextExtraTurns = state.extraTurns + 1;
  return {
    ...state,
    phase: 'READY',
    selectedHandIndex: null,
    extraTurns: nextExtraTurns,
    lastActionKind: 'success',
    statusMessage: `Pouvoir Valet : +1 tour bonus (${nextExtraTurns}).`,
  };
}

export function resolveKingPeek(
  state: MiniMarmotteState,
  owner: 'visitor' | 'opponent',
  index: number,
): MiniMarmotteState {
  if (state.phase !== 'POWER_KING') {
    return state;
  }
  const hand = owner === 'visitor' ? state.visitorHand : state.opponentHand;
  const slot = hand[index];
  if (!slot) {
    return state;
  }

  const nextVisitorHand =
    owner === 'visitor'
      ? state.visitorHand.map((s, i) =>
          i === index ? { ...s, revealedToVisitor: true } : s,
        )
      : state.visitorHand;

  return {
    ...state,
    visitorHand: nextVisitorHand,
    kingSpiedTarget: { owner, index, card: slot.card },
    lastActionKind: 'success',
    statusMessage: `Carte observée : ${formatMiniCardLabel(slot.card)} (${getCardPoints(slot.card.rank)} pt).`,
  };
}

export function confirmKingPeek(state: MiniMarmotteState): MiniMarmotteState {
  if (state.phase !== 'POWER_KING') {
    return state;
  }
  return {
    ...state,
    phase: 'READY',
    kingSpiedTarget: null,
    lastActionKind: 'info',
    statusMessage: 'Observation validée.',
  };
}

export function pickQueenCard(
  state: MiniMarmotteState,
  owner: 'visitor' | 'opponent',
  index: number,
): MiniMarmotteState {
  if (state.phase !== 'POWER_QUEEN') {
    return state;
  }

  const targetHand = owner === 'visitor' ? state.visitorHand : state.opponentHand;
  if (index < 0 || index >= targetHand.length) {
    return state;
  }

  if (!state.queenFirstPick) {
    return {
      ...state,
      queenFirstPick: { owner, index },
      lastActionKind: 'info',
      statusMessage: '1ʳᵉ carte choisie : touchez une 2ᵉ carte distincte.',
    };
  }

  if (
    state.queenFirstPick.owner === owner &&
    state.queenFirstPick.index === index
  ) {
    return {
      ...state,
      queenFirstPick: null,
      lastActionKind: 'info',
      statusMessage: 'Sélection annulée.',
    };
  }

  const firstPick = state.queenFirstPick;
  const nextVisitorHand = [...state.visitorHand];
  const nextOpponentHand = [...state.opponentHand];

  const getSlot = (pick: MiniQueenPick): MiniCardSlot =>
    pick.owner === 'visitor'
      ? nextVisitorHand[pick.index]!
      : nextOpponentHand[pick.index]!;

  const setSlot = (pick: MiniQueenPick, slot: MiniCardSlot) => {
    if (pick.owner === 'visitor') {
      nextVisitorHand[pick.index] = slot;
    } else {
      nextOpponentHand[pick.index] = slot;
    }
  };

  const firstSlot = getSlot(firstPick);
  const secondSlot = getSlot({ owner, index });

  const bothVisitorRevealed =
    firstPick.owner === 'visitor' &&
    owner === 'visitor' &&
    firstSlot.revealedToVisitor &&
    secondSlot.revealedToVisitor;

  setSlot(firstPick, {
    card: secondSlot.card,
    revealedToVisitor:
      firstPick.owner === 'visitor' ? bothVisitorRevealed : false,
  });
  setSlot(
    { owner, index },
    {
      card: firstSlot.card,
      revealedToVisitor: owner === 'visitor' ? bothVisitorRevealed : false,
    },
  );

  return {
    ...state,
    phase: 'READY',
    visitorHand: nextVisitorHand,
    opponentHand: nextOpponentHand,
    queenFirstPick: null,
    lastActionKind: 'success',
    statusMessage: 'Échange de la Dame effectué.',
  };
}

export function callMarmotte(state: MiniMarmotteState): MiniMarmotteState {
  if (state.phase !== 'READY') {
    return state;
  }

  const revealedVisitor = state.visitorHand.map((slot) => ({
    ...slot,
    revealedToVisitor: true,
  }));
  const revealedOpponent = state.opponentHand.map((slot) => ({
    ...slot,
    revealedToVisitor: true,
  }));

  const roundResults = rankRoundPlayers(
    [
      {
        id: 'visitor',
        name: 'Vous',
        seatIndex: 0,
        hand: revealedVisitor.map((s) => s.card),
        totalScore: 0,
      },
      {
        id: 'opponent',
        name: state.opponentName,
        seatIndex: 1,
        hand: revealedOpponent.map((s) => s.card),
        totalScore: 0,
      },
    ],
    'visitor',
  );

  const visitorResult = roundResults.find((r) => r.playerId === 'visitor')!;
  const opponentResult = roundResults.find((r) => r.playerId === 'opponent')!;

  const message = visitorResult.stopDoubled
    ? `Marmotte ratée : Vous (${visitorResult.rawScore} pts ×2 = ${visitorResult.finalRoundScore} pts) contre ${state.opponentName} (${opponentResult.finalRoundScore} pts).`
    : `Marmotte gagnée : ${visitorResult.finalRoundScore} pt${visitorResult.finalRoundScore > 1 ? 's' : ''} contre ${state.opponentName} (${opponentResult.finalRoundScore} pts).`;

  return {
    ...state,
    phase: 'ROUND_OVER',
    visitorHand: revealedVisitor,
    opponentHand: revealedOpponent,
    selectedHandIndex: null,
    queenFirstPick: null,
    kingSpiedTarget: null,
    roundResults,
    lastActionKind: visitorResult.stopDoubled ? 'error' : 'success',
    statusMessage: message,
  };
}
