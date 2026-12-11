'use client';

import {
  INITIAL_PEEK_COUNT,
  type ClientCard,
  type ClientGameState,
  type SanitizedPlayerState,
} from '@carte52/shared';
import { useDrag } from '@use-gesture/react';
import { LayoutGroup, MotionConfig, motion } from 'framer-motion';
import {
  BookOpen,
  Scissors,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { CardBack } from '@/components/cards/CardBack';
import { CardFace } from '@/components/cards/CardFace';
import { PlayingCard } from '@/components/cards/PlayingCard';
import {
  ReactionBurstOverlay,
  ReactionPicker,
  type ActiveReactionBurst,
} from './ReactionOverlay';
import { RoundEndModal } from './RoundEndModal';
import { RulesDrawer } from './RulesDrawer';

interface GameTableProps {
  state: ClientGameState;
  localUserId: string;
  connected: boolean;
  soundEnabled: boolean;
  lastDrawSource: 'DECK' | 'DISCARD' | null;
  reactionBursts: ActiveReactionBurst[];
  fxBanner: string | null;
  queenHighlightIds: string[];
  onToggleSound: () => void;
  onInitialPeek: (cardInstanceIds: string[]) => void;
  onPeekReady: () => void;
  onCallStop: () => void;
  onDraw: (source: 'DECK' | 'DISCARD', targetCardInstanceId?: string) => void;
  onDiscardDrawn: () => void;
  onSwapDrawn: (targetCardInstanceId: string) => void;
  onCoupe: (cardInstanceIds: string[]) => void;
  onKingSelect: (targetPlayerId: string, cardInstanceId: string) => void;
  onKingConfirm: () => void;
  onQueenSwap: (
    first: { playerId: string; cardInstanceId: string },
    second: { playerId: string; cardInstanceId: string },
  ) => void;
  onSendReaction: (emoji: string) => void;
  onNextRound: () => void;
  onReturnLobby: () => void;
}

const COUPE_FORBIDDEN_PHASES = new Set([
  'LOBBY',
  'DEALING',
  'INITIAL_PEEK',
  'POWER_QUEEN',
  'ROUND_END',
  'MATCH_END',
]);

interface HandCardGestureSlotProps {
  card: ClientCard;
  backId: SanitizedPlayerState['cardBack'];
  selected: boolean;
  highlighted: boolean;
  disabled: boolean;
  overlapClass: string;
  dragDelta: { x: number; y: number } | null;
  isDraggingGroup: boolean;
  fanIndexOffset: number;
  canDragForCoupe: boolean;
  onTap: () => void;
  onDragMove: (dx: number, dy: number, clientX: number, clientY: number) => void;
  onDragEnd: (dx: number, dy: number, clientX: number, clientY: number) => void;
}

function HandCardGestureSlot({
  card,
  backId,
  selected,
  highlighted,
  disabled,
  overlapClass,
  dragDelta,
  isDraggingGroup,
  fanIndexOffset,
  canDragForCoupe,
  onTap,
  onDragMove,
  onDragEnd,
}: HandCardGestureSlotProps) {
  const bind = useDrag(
    ({ active, movement: [mx, my], xy: [cx, cy], tap, last }) => {
      if (disabled) {
        return;
      }
      if (tap) {
        onTap();
        return;
      }
      if (!canDragForCoupe) {
        return;
      }
      if (active) {
        onDragMove(mx, my, cx, cy);
      } else if (last) {
        onDragEnd(mx, my, cx, cy);
      }
    },
    {
      filterTaps: true,
      threshold: 8,
    },
  );

  const style: CSSProperties = {
    touchAction: 'none',
    zIndex: isDraggingGroup ? 50 + fanIndexOffset : selected ? 30 : 10,
  };

  const cardAriaLabel =
    card.isVisible && card.suit && card.rank
      ? `${card.rank} de ${card.suit.toLowerCase()}`
      : 'Carte de votre main face cachée';

  return (
    <div
      {...bind()}
      style={style}
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-label={cardAriaLabel}
      aria-pressed={selected}
      aria-disabled={disabled ? true : undefined}
      onKeyDown={(e) => {
        if (disabled) {
          return;
        }
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onTap();
        }
      }}
      className={`relative shrink-0 touch-none select-none rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37] ${overlapClass}`}
    >
      <motion.div
        animate={
          isDraggingGroup && dragDelta
            ? {
                x: dragDelta.x + fanIndexOffset * 10,
                y: dragDelta.y - 16 + Math.abs(fanIndexOffset) * 3,
                rotate: fanIndexOffset * 5,
                scale: 1.05,
              }
            : { x: 0, y: 0, rotate: 0, scale: 1 }
        }
        transition={{ type: 'spring', stiffness: 450, damping: 32 }}
      >
        <PlayingCard
          card={card}
          backId={backId}
          selected={selected}
          highlighted={highlighted}
          disabled={disabled}
          className="w-[66px] h-[94px] min-w-[64px] min-h-[92px] md:w-[82px] md:h-[118px]"
        />
      </motion.div>
    </div>
  );
}

export function GameTable({
  state,
  localUserId,
  connected,
  soundEnabled,
  lastDrawSource,
  reactionBursts,
  fxBanner,
  queenHighlightIds,
  onToggleSound,
  onInitialPeek,
  onPeekReady,
  onCallStop,
  onDraw,
  onDiscardDrawn,
  onSwapDrawn,
  onCoupe,
  onKingSelect,
  onKingConfirm,
  onQueenSwap,
  onSendReaction,
  onNextRound,
  onReturnLobby,
}: GameTableProps) {
  const [rulesOpen, setRulesOpen] = useState(false);
  const [selectedCardIds, setSelectedCardIds] = useState<string[]>([]);
  const [queenFirst, setQueenFirst] = useState<{
    playerId: string;
    cardInstanceId: string;
  } | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [dragState, setDragState] = useState<{
    ids: string[];
    dx: number;
    dy: number;
    overDropZone: boolean;
  } | null>(null);

  const dropZoneRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!state.phaseDeadlineAt) {
      return;
    }
    setNowMs(Date.now());
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 500);
    return () => window.clearInterval(id);
  }, [state.phaseDeadlineAt]);

  useEffect(() => {
    setSelectedCardIds([]);
    setQueenFirst(null);
    setDragState(null);
  }, [state.phase, state.roundNumber]);

  const me = useMemo(
    () => state.players.find((p) => p.id === localUserId) ?? null,
    [state.players, localUserId],
  );

  const opponents = useMemo(() => {
    const sorted = [...state.players].sort((a, b) => a.seatIndex - b.seatIndex);
    if (!me) {
      return sorted;
    }
    const myIdx = sorted.findIndex((p) => p.id === me.id);
    if (myIdx === -1) {
      return sorted;
    }
    return [...sorted.slice(myIdx + 1), ...sorted.slice(0, myIdx)];
  }, [state.players, me]);

  useEffect(() => {
    if (!me) {
      return;
    }
    const handSet = new Set(me.hand.map((c) => c.instanceId));
    setSelectedCardIds((prev) => {
      const next = prev.filter((id) => handSet.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [me]);

  const isMyTurn = state.activePlayerId === localUserId;
  const activePlayer = state.players.find((p) => p.id === state.activePlayerId);
  const peekedCount = me
    ? me.hand.filter((c) => c.isVisible).length
    : 0;

  const canCoupe =
    !COUPE_FORBIDDEN_PHASES.has(state.phase) &&
    state.discardCount > 0 &&
    !(isMyTurn && state.phase === 'TURN_DISCARD_DECISION');

  const remainingSec = state.phaseDeadlineAt
    ? Math.max(0, Math.ceil((state.phaseDeadlineAt - nowMs) / 1000))
    : null;

  const checkPointerOverDropZone = useCallback(
    (clientX: number, clientY: number): boolean => {
      const el = dropZoneRef.current;
      if (!el) {
        return false;
      }
      const rect = el.getBoundingClientRect();
      const pad = 18;
      return (
        clientX >= rect.left - pad &&
        clientX <= rect.right + pad &&
        clientY >= rect.top - pad &&
        clientY <= rect.bottom + pad
      );
    },
    [],
  );

  const handleCardTap = useCallback(
    (ownerId: string, cardInstanceId: string) => {
      if (state.phase === 'INITIAL_PEEK' && ownerId === localUserId && me) {
        if (me.hasPeekedReady) {
          return;
        }
        const alreadyVisible = me.hand.some(
          (c) => c.instanceId === cardInstanceId && c.isVisible,
        );
        if (
          !alreadyVisible &&
          peekedCount < Math.min(INITIAL_PEEK_COUNT, me.hand.length)
        ) {
          onInitialPeek([cardInstanceId]);
        }
        return;
      }

      if (state.phase === 'POWER_KING' && isMyTurn) {
        onKingSelect(ownerId, cardInstanceId);
        return;
      }

      if (state.phase === 'POWER_QUEEN' && isMyTurn) {
        const picked = { playerId: ownerId, cardInstanceId };
        if (!queenFirst) {
          setQueenFirst(picked);
          return;
        }
        if (
          queenFirst.playerId === picked.playerId &&
          queenFirst.cardInstanceId === picked.cardInstanceId
        ) {
          setQueenFirst(null);
          return;
        }
        onQueenSwap(queenFirst, picked);
        setQueenFirst(null);
        return;
      }

      if (
        state.phase === 'TURN_DISCARD_DECISION' &&
        isMyTurn &&
        ownerId === localUserId
      ) {
        onSwapDrawn(cardInstanceId);
        return;
      }

      if (canCoupe && ownerId === localUserId) {
        setSelectedCardIds((prev) =>
          prev.includes(cardInstanceId)
            ? prev.filter((id) => id !== cardInstanceId)
            : [...prev, cardInstanceId],
        );
      }
    },
    [
      state.phase,
      localUserId,
      me,
      peekedCount,
      isMyTurn,
      queenFirst,
      canCoupe,
      onInitialPeek,
      onKingSelect,
      onQueenSwap,
      onSwapDrawn,
    ],
  );

  const handleCardDragMove = useCallback(
    (cardInstanceId: string, dx: number, dy: number, cx: number, cy: number) => {
      if (!canCoupe) {
        return;
      }
      const ids = selectedCardIds.includes(cardInstanceId)
        ? selectedCardIds
        : [cardInstanceId];
      setDragState({
        ids,
        dx,
        dy,
        overDropZone: checkPointerOverDropZone(cx, cy),
      });
    },
    [canCoupe, selectedCardIds, checkPointerOverDropZone],
  );

  const handleCardDragEnd = useCallback(
    (cardInstanceId: string, _dx: number, _dy: number, cx: number, cy: number) => {
      const ids = selectedCardIds.includes(cardInstanceId)
        ? selectedCardIds
        : [cardInstanceId];
      const hit = checkPointerOverDropZone(cx, cy);
      setDragState(null);
      if (hit && canCoupe && ids.length > 0) {
        onCoupe(ids);
        setSelectedCardIds([]);
      }
    },
    [canCoupe, selectedCardIds, checkPointerOverDropZone, onCoupe],
  );

  const phaseInstruction = useMemo(() => {
    switch (state.phase) {
      case 'INITIAL_PEEK':
        return me?.hasPeekedReady
          ? 'En attente...'
          : `Mémorisez 2 cartes (${peekedCount}/2)`;
      case 'TURN_ACTION':
        return isMyTurn
          ? 'À vous : piochez ou annoncez Marmotte'
          : `Tour de ${activePlayer?.name ?? '...'}`;
      case 'TURN_DISCARD_DECISION':
        return isMyTurn
          ? lastDrawSource === 'DISCARD'
            ? 'Échangez avec une carte en main'
            : 'Échangez ou défaussez'
          : `${activePlayer?.name ?? '...'} joue...`;
      case 'POWER_KING':
        return isMyTurn
          ? 'Roi : touchez 1 carte puis Valider'
          : `${activePlayer?.name ?? '...'} espionne...`;
      case 'POWER_QUEEN':
        return isMyTurn
          ? queenFirst
            ? 'Dame : touchez la 2ᵉ carte'
            : 'Dame : touchez 2 cartes à échanger'
          : `${activePlayer?.name ?? '...'} échange 2 cartes...`;
      case 'ROUND_END':
        return 'Fin de manche';
      case 'MATCH_END':
        return 'Fin de partie';
      default:
        return 'Préparation...';
    }
  }, [
    state.phase,
    me?.hasPeekedReady,
    peekedCount,
    isMyTurn,
    activePlayer?.name,
    lastDrawSource,
    queenFirst,
  ]);

  const myHandCount = me?.hand.length ?? 0;
  const mobileOverlapClass =
    myHandCount >= 6
      ? '[&:not(:first-child)]:-ml-6 md:[&:not(:first-child)]:ml-0'
      : myHandCount === 5
        ? '[&:not(:first-child)]:-ml-4 md:[&:not(:first-child)]:ml-0'
        : '';

  const canPickAnyTableCard =
    (state.phase === 'POWER_KING' || state.phase === 'POWER_QUEEN') && isMyTurn;

  return (
    <MotionConfig reducedMotion="user">
      <LayoutGroup>
        <div
          className="h-[100dvh] w-full overflow-hidden flex flex-col select-none touch-none-table bg-[#0B1410] text-[#F2EFE8] md:items-center md:justify-center md:p-4"
          data-testid="game-table"
        >
          <ReactionBurstOverlay bursts={reactionBursts} />

          {/* Matte poker table surface */}
          <div className="flex flex-col w-full h-full md:max-w-5xl md:h-[min(92dvh,820px)] md:rounded-xl bg-[#0F3122] md:border md:border-[#C7A243]/50 md:px-6 md:py-3 overflow-hidden">
            {/* 1. Sole <header> Bar */}
            <header className="h-[8%] min-h-[44px] max-h-[56px] shrink-0 flex items-center justify-between px-3 md:px-2 border-b border-[#F2EFE8]/15">
              <div className="flex items-center gap-2 min-w-0">
                <span className="rounded bg-[#131E19] border border-[#C7A243]/50 px-2 py-0.5 font-mono text-xs font-bold tracking-wider text-[#D4AF37]">
                  {state.roomCode}
                </span>
                <span className="text-xs text-[#B7C4BC] truncate tabular-nums font-mono">
                  M{state.roundNumber}
                  {state.config.mode === 'TARGET_SCORE'
                    ? ` · ${state.config.targetScore}`
                    : ' · Unique'}
                </span>
                {state.stopperId ? (
                  <span className="rounded bg-[#B82D2D] px-1.5 py-0.5 text-[10px] font-bold text-[#FAF8F3]">
                    Marmotte
                  </span>
                ) : null}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <span
                  className="inline-flex items-center justify-center rounded-md bg-[#131E19] border border-[#F2EFE8]/12 px-2 py-1"
                  title={connected ? 'Connecté' : 'Reconnexion...'}
                  aria-label={connected ? 'Connecté au serveur' : 'Reconnexion en cours'}
                >
                  {connected ? (
                    <Wifi className="w-3.5 h-3.5 text-[#D4AF37]" aria-hidden="true" />
                  ) : (
                    <WifiOff className="w-3.5 h-3.5 text-[#F2B8B5] animate-pulse" aria-hidden="true" />
                  )}
                </span>

                <button
                  type="button"
                  onClick={onToggleSound}
                  aria-label={soundEnabled ? 'Couper le son' : 'Activer le son'}
                  className="min-w-[36px] min-h-[36px] flex items-center justify-center p-1.5 rounded-md bg-[#131E19] border border-[#F2EFE8]/12 text-[#F2EFE8] hover:border-[#C7A243] cursor-pointer"
                >
                  {soundEnabled ? (
                    <Volume2 className="w-4 h-4 text-[#D4AF37]" aria-hidden="true" />
                  ) : (
                    <VolumeX className="w-4 h-4 text-[#B7C4BC]" aria-hidden="true" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setRulesOpen(true)}
                  aria-label="Ouvrir l’aide-mémoire des règles"
                  data-testid="rules-drawer-btn"
                  className="min-h-[36px] inline-flex items-center gap-1 rounded-md bg-[#131E19] border border-[#F2EFE8]/12 px-2.5 py-1.5 text-xs font-semibold text-[#D4AF37] hover:border-[#C7A243] cursor-pointer"
                >
                  <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Règles</span>
                </button>
              </div>
            </header>

            <main className="flex-1 min-h-0 flex flex-col">
              {/* 2. Opponent Arc */}
              <section
                aria-label="Adversaires"
                data-testid="opponent-arc"
                className="h-[34.78%] min-h-0 shrink-0 flex items-center justify-center px-2 py-1 overflow-hidden"
              >
                <div className="w-full h-full flex flex-wrap items-center justify-center content-center gap-1.5 md:gap-4">
                  {opponents.map((opp, idx) => {
                    const isOppActive = state.activePlayerId === opp.id;
                    const isStopper = state.stopperId === opp.id;
                    const mid = (opponents.length - 1) / 2;
                    const arcOffset =
                      opponents.length <= 4
                        ? Math.round(Math.abs(idx - mid) * 6)
                        : 0;

                    return (
                      <div
                        key={opp.id}
                        style={{ marginTop: `${arcOffset}px` }}
                        className={`flex flex-col items-center rounded-lg px-2.5 py-1.5 border transition-colors max-w-[116px] md:max-w-[155px] ${
                          isOppActive
                            ? 'bg-[#143D2B] border-[#D4AF37]'
                            : 'bg-[#131E19] border-[#F2EFE8]/15'
                        }`}
                      >
                        <span className="text-[11px] font-semibold text-[#F2EFE8] truncate max-w-full">
                          {opp.name}
                        </span>

                        <div className="flex items-center gap-1.5 mt-0.5 text-[10px] text-[#B7C4BC] tabular-nums font-mono">
                          <span>{opp.totalScore} pts</span>
                          {opp.extraTurns > 0 ? (
                            <span className="rounded bg-[#D4AF37] px-1 text-[9px] text-[#0B1410] font-bold">
                              +{opp.extraTurns}
                            </span>
                          ) : null}
                          {isStopper ? (
                            <span className="rounded bg-[#B82D2D] px-1 text-[9px] text-[#FAF8F3] font-bold">
                              Marmotte
                            </span>
                          ) : null}
                          {!opp.isConnected && !opp.isBot ? (
                            <span className="text-[#F2B8B5] text-[9px]">Hors ligne</span>
                          ) : null}
                        </div>

                        <div className="mt-1 flex items-center justify-center -space-x-2">
                          {opp.hand.map((card) => {
                            const isQueenFirst =
                              queenFirst?.playerId === opp.id &&
                              queenFirst?.cardInstanceId === card.instanceId;
                            const isQueenHighlight = queenHighlightIds.includes(
                              card.instanceId,
                            );
                            const isKingTarget =
                              state.kingPeekTarget?.playerId === opp.id &&
                              state.kingPeekTarget?.cardInstanceId === card.instanceId;

                            return (
                              <div key={card.instanceId} className="relative">
                                <PlayingCard
                                  card={card}
                                  backId={opp.cardBack}
                                  selected={isQueenFirst || isKingTarget}
                                  highlighted={isQueenHighlight || canPickAnyTableCard}
                                  disabled={!canPickAnyTableCard}
                                  onClick={
                                    canPickAnyTableCard
                                      ? () => handleCardTap(opp.id, card.instanceId)
                                      : undefined
                                  }
                                  className="w-[26px] h-[38px] md:w-[36px] md:h-[52px]"
                                />
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* 3. Center Zone: Deck, Discard, DropZone & Floating Drawn / King Peek */}
              <section
                aria-label="Zone centrale de jeu"
                data-testid="center-zone"
                className="h-[27.17%] min-h-0 shrink-0 flex flex-col items-center justify-center px-3 py-1 relative"
              >
                {/* Status pill + timer */}
                <div className="mb-1.5 flex items-center gap-2 max-w-full">
                  <div
                    aria-live="polite"
                    className="rounded-md bg-[#0B1410] border border-[#C7A243]/45 px-3 py-0.5 text-[11px] font-medium text-[#F2EFE8] truncate max-w-[280px] md:max-w-md"
                  >
                    {fxBanner ?? phaseInstruction}
                  </div>
                  {remainingSec !== null ? (
                    <span
                      className={`rounded-md px-2 py-0.5 text-[11px] font-mono font-bold tabular-nums border ${
                        remainingSec <= 5
                          ? 'bg-[#B82D2D] border-[#F2B8B5] text-[#FAF8F3] animate-pulse'
                          : 'bg-[#0B1410] border-[#F2EFE8]/15 text-[#D4AF37]'
                      }`}
                    >
                      {remainingSec}s
                    </span>
                  ) : null}
                </div>

                <div className="flex items-center justify-center gap-3 md:gap-6">
                  {/* Draw Deck */}
                  <button
                    type="button"
                    disabled={!(state.phase === 'TURN_ACTION' && isMyTurn)}
                    onClick={() => onDraw('DECK')}
                    data-testid="deck-pile"
                    aria-label={`Piocher dans la pioche (${state.deckCount} cartes)`}
                    className={`relative w-[56px] h-[80px] md:w-[74px] md:h-[106px] rounded-lg transition-transform ${
                      state.phase === 'TURN_ACTION' && isMyTurn
                        ? 'ring-2 ring-[#D4AF37] hover:scale-105 active:scale-95 cursor-pointer'
                        : 'opacity-90 cursor-default'
                    }`}
                  >
                    {state.deckCount > 0 ? (
                      <CardBack backId={me?.cardBack ?? 'classic_red'} />
                    ) : (
                      <div className="w-full h-full rounded-lg border border-dashed border-[#F2EFE8]/25 bg-[#131E19] flex items-center justify-center text-[10px] text-[#B7C4BC]">
                        Vide
                      </div>
                    )}
                    <span className="absolute -bottom-1.5 -right-1.5 rounded bg-[#0B1410] border border-[#C7A243] px-1.5 py-0.5 text-[10px] font-mono font-bold tabular-nums text-[#D4AF37]">
                      {state.deckCount}
                    </span>
                  </button>

                  {/* Discard Pile */}
                  <button
                    type="button"
                    disabled={
                      !(
                        state.phase === 'TURN_ACTION' &&
                        isMyTurn &&
                        state.topDiscard !== null
                      )
                    }
                    onClick={() => onDraw('DISCARD')}
                    data-testid="discard-pile"
                    aria-label="Défausse"
                    className={`relative w-[56px] h-[80px] md:w-[74px] md:h-[106px] rounded-lg transition-transform ${
                      state.phase === 'TURN_ACTION' &&
                      isMyTurn &&
                      state.topDiscard !== null
                        ? 'ring-2 ring-[#C7A243] hover:scale-105 active:scale-95 cursor-pointer'
                        : 'cursor-default'
                    }`}
                  >
                    {state.topDiscard ? (
                      <CardFace
                        suit={state.topDiscard.suit}
                        rank={state.topDiscard.rank}
                      />
                    ) : (
                      <div className="w-full h-full rounded-lg border border-dashed border-[#F2EFE8]/25 bg-[#131E19] flex items-center justify-center text-[10px] text-[#B7C4BC]">
                        Défausse
                      </div>
                    )}
                  </button>

                  {/* Coupe DropZone */}
                  <div
                    ref={dropZoneRef}
                    data-testid="coupe-dropzone"
                    className={`w-[74px] h-[80px] md:w-[104px] md:h-[106px] rounded-lg border border-dashed flex flex-col items-center justify-center gap-1 px-1.5 text-center transition-colors ${
                      dragState?.overDropZone
                        ? 'border-[#D4AF37] bg-[#143D2B]'
                        : canCoupe
                          ? 'border-[#C7A243]/60 bg-[#131E19]'
                          : 'border-[#F2EFE8]/15 bg-[#0B1410]/60 opacity-60'
                    }`}
                  >
                    <Scissors className="w-4 h-4 text-[#D4AF37]" aria-hidden="true" />
                    <span className="text-[10px] leading-tight font-semibold text-[#B7C4BC]">
                      {dragState?.overDropZone ? 'Lâcher' : 'Coupe'}
                    </span>
                  </div>

                  {/* Drawn Card floating slot */}
                  {state.phase === 'TURN_DISCARD_DECISION' &&
                  isMyTurn &&
                  state.drawnCard ? (
                    <motion.div
                      initial={{ scale: 0.8, y: -12, opacity: 0 }}
                      animate={{ scale: 1, y: 0, opacity: 1 }}
                      className="flex flex-col items-center gap-1"
                      data-testid="drawn-card-slot"
                    >
                      <div className="w-[56px] h-[80px] md:w-[74px] md:h-[106px] rounded-lg ring-2 ring-[#D4AF37] overflow-hidden">
                        <CardFace
                          suit={state.drawnCard.suit}
                          rank={state.drawnCard.rank}
                        />
                      </div>
                    </motion.div>
                  ) : null}

                  {/* King Peek target preview */}
                  {state.phase === 'POWER_KING' &&
                  isMyTurn &&
                  state.kingPeekTarget ? (
                    <motion.div
                      initial={{ scale: 0.85, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      className="flex flex-col items-center gap-1"
                      data-testid="king-peek-preview"
                    >
                      <div className="w-[56px] h-[80px] md:w-[74px] md:h-[106px] rounded-lg ring-2 ring-[#D4AF37] overflow-hidden">
                        <CardFace
                          suit={state.kingPeekTarget.card.suit}
                          rank={state.kingPeekTarget.card.rank}
                        />
                      </div>
                    </motion.div>
                  ) : null}
                </div>
              </section>

              {/* 4. Local Player Hand & Action Bar */}
              <section
                aria-label="Votre main et actions"
                data-testid="local-hand-zone"
                className="h-[38.05%] min-h-0 shrink-0 flex flex-col justify-between px-3 pb-2.5 pt-1.5 border-t border-[#F2EFE8]/15 bg-[#0B1410]"
              >
                {/* Local status bar */}
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-[#F2EFE8]">
                      {me?.name ?? 'Vous'}
                    </span>
                    <span className="rounded bg-[#131E19] border border-[#F2EFE8]/12 px-2 py-0.5 text-[11px] text-[#D4AF37] font-mono font-semibold tabular-nums">
                      {me?.totalScore ?? 0} pts
                    </span>
                    {(me?.extraTurns ?? 0) > 0 ? (
                      <span className="rounded bg-[#D4AF37] px-1.5 py-0.5 text-[10px] font-bold text-[#0B1410] tabular-nums">
                        +{me?.extraTurns} tour
                      </span>
                    ) : null}
                  </div>
                  {selectedCardIds.length > 0 ? (
                    <span className="text-[11px] text-[#D4AF37] font-semibold tabular-nums">
                      {selectedCardIds.length} sélectionnée
                      {selectedCardIds.length > 1 ? 's' : ''}
                    </span>
                  ) : (
                    <span className="text-[11px] text-[#B7C4BC] tabular-nums">
                      {me?.handCount ?? 0} carte{(me?.handCount ?? 0) > 1 ? 's' : ''}
                    </span>
                  )}
                </div>

                {/* Cards fan */}
                <div className="flex items-center justify-center gap-0 md:gap-3 py-1 overflow-visible">
                  {(me?.hand ?? []).map((card) => {
                    const isSelected = selectedCardIds.includes(card.instanceId);
                    const isDraggingThis = Boolean(
                      dragState?.ids.includes(card.instanceId),
                    );
                    const fanIndex = dragState
                      ? dragState.ids.indexOf(card.instanceId) -
                        (dragState.ids.length - 1) / 2
                      : 0;
                    const isQueenHighlight =
                      queenHighlightIds.includes(card.instanceId) ||
                      (queenFirst?.playerId === localUserId &&
                        queenFirst?.cardInstanceId === card.instanceId);
                    const isKingSelected =
                      state.kingPeekTarget?.playerId === localUserId &&
                      state.kingPeekTarget?.cardInstanceId === card.instanceId;

                    return (
                      <HandCardGestureSlot
                        key={card.instanceId}
                        card={card}
                        backId={me?.cardBack ?? 'classic_red'}
                        selected={isSelected || isKingSelected}
                        highlighted={isQueenHighlight}
                        disabled={false}
                        overlapClass={mobileOverlapClass}
                        dragDelta={
                          isDraggingThis && dragState
                            ? { x: dragState.dx, y: dragState.dy }
                            : null
                        }
                        isDraggingGroup={isDraggingThis}
                        fanIndexOffset={fanIndex}
                        canDragForCoupe={canCoupe}
                        onTap={() => handleCardTap(localUserId, card.instanceId)}
                        onDragMove={(dx, dy, cx, cy) =>
                          handleCardDragMove(card.instanceId, dx, dy, cx, cy)
                        }
                        onDragEnd={(dx, dy, cx, cy) =>
                          handleCardDragEnd(card.instanceId, dx, dy, cx, cy)
                        }
                      />
                    );
                  })}
                </div>

                {/* Action Bar */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {state.phase === 'INITIAL_PEEK' && !me?.hasPeekedReady ? (
                      <button
                        type="button"
                        onClick={onPeekReady}
                        data-testid="peek-ready-btn"
                        className="rounded-lg bg-[#D4AF37] hover:bg-[#C7A243] px-4 py-2 text-xs md:text-sm font-bold text-[#0B1410] cursor-pointer"
                      >
                        Prêt
                      </button>
                    ) : null}

                    {state.phase === 'TURN_ACTION' && isMyTurn ? (
                      <>
                        <button
                          type="button"
                          onClick={() => onDraw('DECK')}
                          data-testid="draw-deck-btn"
                          className="rounded-lg bg-[#D4AF37] hover:bg-[#C7A243] px-3.5 py-2 text-xs md:text-sm font-bold text-[#0B1410] cursor-pointer"
                        >
                          Piocher
                        </button>
                        {state.stopperId === null ? (
                          <button
                            type="button"
                            onClick={onCallStop}
                            data-testid="call-stop-btn"
                            className="rounded-lg bg-[#B82D2D] hover:bg-[#9D2424] px-3.5 py-2 text-xs md:text-sm font-bold text-[#FAF8F3] cursor-pointer"
                          >
                            Marmotte !
                          </button>
                        ) : null}
                      </>
                    ) : null}

                    {state.phase === 'TURN_DISCARD_DECISION' && isMyTurn ? (
                      <>
                        {lastDrawSource !== 'DISCARD' ? (
                          <button
                            type="button"
                            onClick={onDiscardDrawn}
                            data-testid="discard-drawn-btn"
                            className="rounded-lg bg-[#D4AF37] hover:bg-[#C7A243] px-3.5 py-2 text-xs md:text-sm font-bold text-[#0B1410] cursor-pointer"
                          >
                            Défausser
                          </button>
                        ) : null}
                        <span className="text-[11px] text-[#D4AF37] font-medium">
                          Ou touchez une carte en main
                        </span>
                      </>
                    ) : null}

                    {state.phase === 'POWER_KING' && isMyTurn ? (
                      <button
                        type="button"
                        onClick={onKingConfirm}
                        data-testid="king-confirm-btn"
                        className="rounded-lg bg-[#D4AF37] hover:bg-[#C7A243] px-4 py-2 text-xs md:text-sm font-bold text-[#0B1410] cursor-pointer"
                      >
                        Valider
                      </button>
                    ) : null}

                    {state.phase === 'POWER_QUEEN' && isMyTurn ? (
                      <span className="rounded-lg bg-[#143D2B] border border-[#C7A243] px-3 py-1.5 text-xs text-[#D4AF37]">
                        {queenFirst
                          ? 'Touchez la 2ᵉ carte'
                          : 'Touchez 2 cartes à échanger'}
                      </span>
                    ) : null}

                    {canCoupe && selectedCardIds.length > 0 ? (
                      <button
                        type="button"
                        onClick={() => {
                          onCoupe(selectedCardIds);
                          setSelectedCardIds([]);
                        }}
                        data-testid="coupe-submit-btn"
                        className="rounded-lg bg-[#143D2B] border border-[#C7A243] hover:border-[#D4AF37] px-3.5 py-2 text-xs md:text-sm font-bold text-[#F2EFE8] cursor-pointer"
                      >
                        Couper ({selectedCardIds.length})
                      </button>
                    ) : null}
                  </div>

                  <ReactionPicker onSend={onSendReaction} />
                </div>
              </section>
            </main>
          </div>

          <RulesDrawer isOpen={rulesOpen} onClose={() => setRulesOpen(false)} />
          <RoundEndModal
            state={state}
            localUserId={localUserId}
            onNextRound={onNextRound}
            onReturnLobby={onReturnLobby}
          />
        </div>
      </LayoutGroup>
    </MotionConfig>
  );
}
