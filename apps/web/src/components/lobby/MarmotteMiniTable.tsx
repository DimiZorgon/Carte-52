'use client';

import { useState } from 'react';
import type { Card, Suit } from '@carte52/shared';
import { CardBack } from '@/components/cards/CardBack';
import { CardFace } from '@/components/cards/CardFace';
import {
  callMarmotte,
  confirmKingPeek,
  coupeCard,
  createCuratedMiniDeal,
  createRandomMiniDeal,
  discardDrawnCard,
  drawFromDeck,
  drawFromDiscard,
  formatMiniCardLabel,
  getMatchingCutIndex,
  getMiniCardPoints,
  getVisitorKnownScore,
  pickQueenCard,
  resolveKingPeek,
  selectHandCard,
  swapDrawnWithHand,
  triggerDemoPower,
  type MiniMarmotteState,
} from '@/lib/mini-marmotte-engine';

const SUIT_SYMBOL: Record<Suit, string> = {
  SPADES: '♠',
  HEARTS: '♥',
  DIAMONDS: '♦',
  CLUBS: '♣',
};

interface MiniCardSlotButtonProps {
  card: Card;
  revealed: boolean;
  selected?: boolean;
  highlightMatch?: boolean;
  disabled?: boolean;
  ariaLabel: string;
  testId?: string;
  onClick?: () => void;
  compact?: boolean;
}

function MiniCardSlotButton({
  card,
  revealed,
  selected = false,
  highlightMatch = false,
  disabled = false,
  ariaLabel,
  testId,
  onClick,
  compact = false,
}: MiniCardSlotButtonProps) {
  const sizeClass = compact
    ? 'w-[52px] sm:w-[62px] aspect-[120/172]'
    : 'w-[60px] sm:w-[70px] aspect-[120/172]';

  const ringClass = selected
    ? 'ring-2 ring-[#D4AF37] -translate-y-1.5'
    : highlightMatch
      ? 'ring-2 ring-[#D4AF37]/75'
      : 'ring-1 ring-[#0B1410]/45';

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel}
      aria-pressed={selected}
      data-testid={testId}
      className={`relative shrink-0 rounded-lg overflow-hidden transition-transform focus-visible:outline-2 focus-visible:outline-[#D4AF37] disabled:cursor-default ${sizeClass} ${ringClass} ${!disabled ? 'cursor-pointer hover:-translate-y-0.5' : ''}`}
    >
      {revealed ? (
        <CardFace suit={card.suit} rank={card.rank} className="w-full h-full block" />
      ) : (
        <CardBack backId="emerald_gold" className="w-full h-full block" />
      )}
    </button>
  );
}

export function MarmotteMiniTable() {
  const [state, setState] = useState<MiniMarmotteState>(() =>
    createCuratedMiniDeal(),
  );

  const topDiscard = state.discardPile[state.discardPile.length - 1] ?? null;
  const matchingCutIndex = getMatchingCutIndex(state);
  const visitorKnownScore = getVisitorKnownScore(state);

  const handleVisitorCardClick = (index: number) => {
    if (state.phase === 'READY') {
      setState((prev) => selectHandCard(prev, index));
      return;
    }
    if (state.phase === 'DECISION') {
      setState((prev) => swapDrawnWithHand(prev, index));
      return;
    }
    if (state.phase === 'POWER_KING') {
      setState((prev) => resolveKingPeek(prev, 'visitor', index));
      return;
    }
    if (state.phase === 'POWER_QUEEN') {
      setState((prev) => pickQueenCard(prev, 'visitor', index));
    }
  };

  const handleOpponentCardClick = (index: number) => {
    if (state.phase === 'POWER_KING') {
      setState((prev) => resolveKingPeek(prev, 'opponent', index));
      return;
    }
    if (state.phase === 'POWER_QUEEN') {
      setState((prev) => pickQueenCard(prev, 'opponent', index));
    }
  };

  const isOpponentInteractive =
    state.phase === 'POWER_KING' || state.phase === 'POWER_QUEEN';

  const statusToneClass =
    state.lastActionKind === 'error'
      ? 'border-[#F2B8B5]/45 text-[#F2B8B5]'
      : state.lastActionKind === 'success'
        ? 'border-[#D4AF37]/55 text-[#F2EFE8]'
        : 'border-[#F2EFE8]/14 text-[#F2EFE8]';

  return (
    <section
      aria-label="Table d’essai interactive Marmotte"
      data-testid="marmotte-mini-table"
      className="felt-table-surface rounded-xl p-4 sm:p-5 text-[#F2EFE8] space-y-4"
    >
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#C7A243]/30 pb-3">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-widest text-[#D4AF37]">
            Essai immédiat · Sans compte
          </p>
          <h2 className="font-serif text-lg font-semibold text-[#F2EFE8]">
            Table Marmotte
          </h2>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setState(createCuratedMiniDeal())}
            data-testid="demo-reset-curated-btn"
            className="rounded border border-[#F2EFE8]/15 bg-[#0B1410] px-2.5 py-1.5 text-xs font-medium text-[#F2EFE8] hover:border-[#C7A243] cursor-pointer"
          >
            Donne guidée
          </button>
          <button
            type="button"
            onClick={() => setState(createRandomMiniDeal())}
            data-testid="demo-reset-random-btn"
            className="rounded border border-[#C7A243]/50 bg-[#131E19] px-2.5 py-1.5 text-xs font-medium text-[#D4AF37] hover:border-[#D4AF37] cursor-pointer"
          >
            Nouvelle donne
          </button>
        </div>
      </div>

      {/* Opponent Row */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-[#F2EFE8]">
            {state.opponentName}{' '}
            <span className="font-mono text-[#B7C4BC]">
              · {state.opponentHand.length} carte
              {state.opponentHand.length > 1 ? 's' : ''}
            </span>
          </span>
          {isOpponentInteractive ? (
            <span className="font-mono text-[11px] text-[#D4AF37]">
              {state.phase === 'POWER_KING'
                ? 'Choisir une carte'
                : 'Échange possible'}
            </span>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {state.opponentHand.map((slot, index) => {
            const isQueenSelected =
              state.queenFirstPick?.owner === 'opponent' &&
              state.queenFirstPick.index === index;
            const isKingSpied =
              state.kingSpiedTarget?.owner === 'opponent' &&
              state.kingSpiedTarget.index === index;
            return (
              <MiniCardSlotButton
                key={slot.card.instanceId}
                card={slot.card}
                revealed={slot.revealedToVisitor || isKingSpied}
                selected={isQueenSelected}
                disabled={!isOpponentInteractive}
                compact
                ariaLabel={
                  slot.revealedToVisitor || isKingSpied
                    ? `${state.opponentName}, carte ${index + 1} : ${formatMiniCardLabel(slot.card)}`
                    : `${state.opponentName}, carte ${index + 1} face cachée`
                }
                testId={`demo-opponent-card-${index}`}
                onClick={() => handleOpponentCardClick(index)}
              />
            );
          })}
        </div>
      </div>

      {/* Center Felt Zone: Deck, Discard, Decision / Actions */}
      <div className="rounded-lg border border-[#C7A243]/30 bg-[#0B1410] p-3.5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          {/* Deck */}
          <div className="flex flex-col items-center gap-1">
            <button
              type="button"
              onClick={() => setState((prev) => drawFromDeck(prev))}
              disabled={state.phase !== 'READY'}
              data-testid="demo-draw-deck-btn"
              aria-label={`Piocher dans le paquet (${state.deck.length} cartes)`}
              className="relative w-[52px] sm:w-[60px] aspect-[120/172] rounded-lg overflow-hidden ring-1 ring-[#C7A243]/50 transition-transform hover:-translate-y-0.5 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              <CardBack backId="emerald_gold" className="w-full h-full block" />
              <span className="absolute bottom-1 right-1 rounded bg-[#0B1410]/90 px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums text-[#D4AF37]">
                {state.deck.length}
              </span>
            </button>
            <span className="font-mono text-[10px] uppercase tracking-wider text-[#B7C4BC]">
              Pioche
            </span>
          </div>

          {/* Discard */}
          <div className="flex flex-col items-center gap-1">
            {topDiscard ? (
              <MiniCardSlotButton
                card={topDiscard}
                revealed
                compact
                disabled={state.phase !== 'READY'}
                ariaLabel={`Prendre la défausse : ${formatMiniCardLabel(topDiscard)}`}
                testId="demo-draw-discard-btn"
                onClick={() => setState((prev) => drawFromDiscard(prev))}
              />
            ) : (
              <div className="flex w-[52px] sm:w-[60px] aspect-[120/172] items-center justify-center rounded-lg border border-dashed border-[#F2EFE8]/25 text-[10px] text-[#B7C4BC]">
                Vide
              </div>
            )}
            <span className="font-mono text-[10px] uppercase tracking-wider text-[#B7C4BC]">
              Défausse
            </span>
          </div>
        </div>

        {/* Active Context */}
        <div className="flex-1 min-w-[200px] space-y-2.5">
          {state.phase === 'DECISION' && state.drawnCard ? (
            <div className="flex flex-wrap items-center gap-3">
              <div className="w-[52px] sm:w-[60px] aspect-[120/172] rounded-lg overflow-hidden ring-2 ring-[#D4AF37]">
                <CardFace
                  suit={state.drawnCard.suit}
                  rank={state.drawnCard.rank}
                  className="w-full h-full block"
                />
              </div>
              <div className="space-y-2">
                <p className="text-xs text-[#F2EFE8]">
                  <strong className="font-mono text-[#D4AF37]">
                    {formatMiniCardLabel(state.drawnCard)}
                  </strong>
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {!state.drawnFromDiscard ? (
                    <button
                      type="button"
                      onClick={() => setState((prev) => discardDrawnCard(prev))}
                      data-testid="demo-discard-drawn-btn"
                      className="rounded bg-[#D4AF37] px-3 py-1.5 text-xs font-bold text-[#0B1410] hover:bg-[#C7A243] cursor-pointer"
                    >
                      Défausser
                    </button>
                  ) : null}
                  <span className="text-[11px] text-[#B7C4BC]">
                    ou cliquez une carte en main
                  </span>
                </div>
              </div>
            </div>
          ) : state.phase === 'POWER_KING' ? (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-[#D4AF37]">
                Roi · Voir une carte
              </p>
              {state.kingSpiedTarget ? (
                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-mono text-xs text-[#F2EFE8]">
                    {formatMiniCardLabel(state.kingSpiedTarget.card)}
                  </span>
                  <button
                    type="button"
                    onClick={() => setState((prev) => confirmKingPeek(prev))}
                    data-testid="demo-king-confirm-btn"
                    className="rounded bg-[#D4AF37] px-3 py-1.5 text-xs font-bold text-[#0B1410] hover:bg-[#C7A243] cursor-pointer"
                  >
                    Valider
                  </button>
                </div>
              ) : (
                <p className="text-xs text-[#B7C4BC]">
                  Touchez n’importe quelle carte cachée.
                </p>
              )}
            </div>
          ) : state.phase === 'POWER_QUEEN' ? (
            <div className="space-y-1">
              <p className="text-xs font-semibold text-[#D4AF37]">
                Dame · Échanger 2 cartes
              </p>
              <p className="text-xs text-[#B7C4BC]">
                {state.queenFirstPick
                  ? 'Touchez une 2ᵉ carte distincte.'
                  : 'Touchez 2 cartes distinctes sur la table.'}
              </p>
            </div>
          ) : state.phase === 'ROUND_OVER' && state.roundResults ? (
            <div data-testid="demo-round-results" className="space-y-1.5 text-xs">
              <p className="font-mono uppercase tracking-wider text-[11px] text-[#D4AF37]">
                Décompte Marmotte
              </p>
              {state.roundResults.map((res) => (
                <div
                  key={res.playerId}
                  className="flex items-center justify-between gap-2 border-b border-[#F2EFE8]/10 pb-1 last:border-b-0 last:pb-0"
                >
                  <span className="font-semibold text-[#F2EFE8]">
                    #{res.rank} {res.name}
                    {res.stopDoubled ? (
                      <span className="ml-2 rounded bg-[#B82D2D] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#FAF8F3]">
                        Marmotte ×2
                      </span>
                    ) : null}
                  </span>
                  <span className="font-mono tabular-nums text-[#D4AF37]">
                    {res.finalRoundScore} pt{res.finalRoundScore > 1 ? 's' : ''}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setState((prev) => drawFromDeck(prev))}
                data-testid="demo-quick-draw-btn"
                className="rounded border border-[#C7A243]/50 bg-[#143D2B] px-3 py-1.5 text-xs font-semibold text-[#F2EFE8] hover:border-[#D4AF37] cursor-pointer"
              >
                Piocher
              </button>

              {matchingCutIndex !== null ? (
                <button
                  type="button"
                  onClick={() =>
                    setState((prev) => coupeCard(prev, matchingCutIndex))
                  }
                  data-testid="demo-quick-cut-btn"
                  className="rounded bg-[#D4AF37] px-3 py-1.5 text-xs font-bold text-[#0B1410] hover:bg-[#C7A243] cursor-pointer"
                >
                  Couper {state.visitorHand[matchingCutIndex]?.card.rank}
                  {SUIT_SYMBOL[state.visitorHand[matchingCutIndex]!.card.suit]}
                </button>
              ) : null}

              {state.selectedHandIndex !== null ? (
                <button
                  type="button"
                  onClick={() => setState((prev) => coupeCard(prev))}
                  data-testid="demo-cut-selected-btn"
                  className="rounded border border-[#D4AF37]/70 bg-[#131E19] px-3 py-1.5 text-xs font-semibold text-[#D4AF37] hover:border-[#D4AF37] cursor-pointer"
                >
                  Couper la sélection
                </button>
              ) : null}

              <button
                type="button"
                onClick={() => setState((prev) => callMarmotte(prev))}
                data-testid="demo-marmotte-btn"
                className="rounded bg-[#B82D2D] px-3 py-1.5 text-xs font-bold text-[#FAF8F3] hover:bg-[#9E2424] cursor-pointer"
              >
                Marmotte !
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Visitor Hand */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-medium text-[#F2EFE8]">
            Votre main{' '}
            <span className="font-mono text-[#D4AF37]">
              · {visitorKnownScore} pt{visitorKnownScore > 1 ? 's' : ''} connus
            </span>
          </span>
          {state.extraTurns > 0 ? (
            <span className="rounded border border-[#C7A243]/50 bg-[#131E19] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#D4AF37]">
              +{state.extraTurns} tour{state.extraTurns > 1 ? 's' : ''}
            </span>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {state.visitorHand.map((slot, index) => {
            const isSelected = state.selectedHandIndex === index;
            const isQueenSelected =
              state.queenFirstPick?.owner === 'visitor' &&
              state.queenFirstPick.index === index;
            const isKingSpied =
              state.kingSpiedTarget?.owner === 'visitor' &&
              state.kingSpiedTarget.index === index;
            const isMatchingCut = matchingCutIndex === index;

            return (
              <MiniCardSlotButton
                key={slot.card.instanceId}
                card={slot.card}
                revealed={slot.revealedToVisitor || isKingSpied}
                selected={isSelected || isQueenSelected}
                highlightMatch={isMatchingCut}
                disabled={state.phase === 'ROUND_OVER'}
                ariaLabel={
                  slot.revealedToVisitor || isKingSpied
                    ? `Votre carte ${index + 1} : ${formatMiniCardLabel(slot.card)}, ${getMiniCardPoints(slot.card.rank)} points`
                    : `Votre carte ${index + 1} face cachée`
                }
                testId={`demo-visitor-card-${index}`}
                onClick={() => handleVisitorCardClick(index)}
              />
            );
          })}
        </div>
      </div>

      {/* 1-Click Powers Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#C7A243]/25 pt-3">
        <span className="font-mono text-[11px] uppercase tracking-wider text-[#B7C4BC]">
          Pouvoirs :
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={state.phase !== 'READY'}
            onClick={() => setState((prev) => triggerDemoPower(prev, 'KING'))}
            data-testid="demo-power-king-btn"
            className="rounded border border-[#F2EFE8]/15 bg-[#0B1410] px-2.5 py-1.5 text-xs font-medium text-[#F2EFE8] hover:border-[#C7A243] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
          >
            Roi · Voir
          </button>
          <button
            type="button"
            disabled={state.phase !== 'READY'}
            onClick={() => setState((prev) => triggerDemoPower(prev, 'QUEEN'))}
            data-testid="demo-power-queen-btn"
            className="rounded border border-[#F2EFE8]/15 bg-[#0B1410] px-2.5 py-1.5 text-xs font-medium text-[#F2EFE8] hover:border-[#C7A243] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
          >
            Dame · Échanger
          </button>
          <button
            type="button"
            disabled={state.phase !== 'READY'}
            onClick={() => setState((prev) => triggerDemoPower(prev, 'JACK'))}
            data-testid="demo-power-jack-btn"
            className="rounded border border-[#F2EFE8]/15 bg-[#0B1410] px-2.5 py-1.5 text-xs font-medium text-[#F2EFE8] hover:border-[#C7A243] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
          >
            Valet · +1 tour
          </button>
        </div>
      </div>

      {/* Status Bar */}
      <p
        aria-live="polite"
        data-testid="demo-status-message"
        className={`rounded border bg-[#0B1410] px-3 py-2 text-xs leading-relaxed ${statusToneClass}`}
      >
        {state.statusMessage}
      </p>
    </section>
  );
}
