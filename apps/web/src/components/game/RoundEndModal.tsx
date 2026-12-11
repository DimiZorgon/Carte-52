'use client';

import type { ClientGameState } from '@carte52/shared';
import { motion } from 'framer-motion';
import { ArrowRight, Crown, Home, RotateCcw } from 'lucide-react';
import { CardFace } from '@/components/cards/CardFace';

interface RoundEndModalProps {
  state: ClientGameState;
  localUserId: string;
  onNextRound: () => void;
  onReturnLobby: () => void;
}

export function RoundEndModal({
  state,
  localUserId,
  onNextRound,
  onReturnLobby,
}: RoundEndModalProps) {
  if (
    (state.phase !== 'ROUND_END' && state.phase !== 'MATCH_END') ||
    !state.roundResults
  ) {
    return null;
  }

  const isMatchEnd = state.phase === 'MATCH_END';
  const isHost = state.hostId === localUserId;
  const winner = state.winnerId
    ? state.players.find((p) => p.id === state.winnerId)
    : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1410]/85 p-3"
      role="dialog"
      aria-modal="true"
      aria-labelledby="round-end-title"
      data-testid="round-end-modal"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        className="w-full max-w-2xl max-h-[90dvh] overflow-y-auto rounded-xl bg-[#0F3122] border border-[#C7A243]/60 p-4 md:p-6 text-[#F2EFE8]"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#F2EFE8]/15">
          <div>
            <p className="text-xs uppercase tracking-wider text-[#D4AF37] font-semibold">
              {isMatchEnd
                ? 'Partie terminée'
                : `Manche ${state.roundNumber} terminée`}
            </p>
            <h2
              id="round-end-title"
              className="font-serif text-lg md:text-xl font-bold text-[#F2EFE8] flex items-center gap-2 mt-0.5"
            >
              {isMatchEnd && winner ? (
                <>
                  <Crown className="w-5 h-5 text-[#D4AF37]" aria-hidden="true" />
                  <span>Victoire de {winner.name}</span>
                </>
              ) : (
                <span>Classement de la manche</span>
              )}
            </h2>
          </div>

          <span className="rounded-md bg-[#131E19] border border-[#F2EFE8]/15 px-3 py-1 text-xs text-[#B7C4BC] tabular-nums">
            {state.config.mode === 'SINGLE_ROUND'
              ? 'Manche unique'
              : `Objectif ${state.config.targetScore} pts`}
          </span>
        </div>

        <div className="mt-4 space-y-2.5">
          {state.roundResults.map((res) => (
            <div
              key={res.playerId}
              className={`rounded-xl p-3 border ${
                res.rank === 1
                  ? 'bg-[#143D2B] border-[#D4AF37]'
                  : 'bg-[#131E19] border-[#F2EFE8]/12'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-mono font-bold tabular-nums ${
                      res.rank === 1
                        ? 'bg-[#D4AF37] text-[#0B1410]'
                        : 'bg-[#0B1410] text-[#F2EFE8] border border-[#F2EFE8]/15'
                    }`}
                  >
                    #{res.rank}
                  </span>
                  <span className="font-semibold text-sm text-[#F2EFE8]">
                    {res.name}
                    {res.playerId === localUserId ? ' (Vous)' : ''}
                  </span>
                  {res.isStopper ? (
                    <span className="rounded bg-[#B82D2D] px-1.5 py-0.5 text-[10px] font-bold text-[#FAF8F3]">
                      Marmotte
                    </span>
                  ) : null}
                  {res.stopDoubled ? (
                    <span className="rounded bg-[#B82D2D]/25 border border-[#F2B8B5]/60 px-1.5 py-0.5 text-[10px] font-bold text-[#F2B8B5]">
                      ×2 pénalité
                    </span>
                  ) : null}
                  <span
                    className="rounded bg-[#0B1410] border border-[#F2EFE8]/12 px-1.5 py-0.5 text-[10px] text-[#B7C4BC] tabular-nums"
                    title="Distance de départage vers la droite depuis le joueur Marmotte"
                  >
                    D:{res.rightDistance}
                  </span>
                </div>

                <div className="flex items-center gap-3 text-xs tabular-nums font-mono">
                  <span className="text-[#B7C4BC]">
                    Brut: <strong className="text-[#F2EFE8]">{res.rawScore}</strong>
                  </span>
                  <span className="text-[#B7C4BC]">
                    Manche:{' '}
                    <strong className="text-[#D4AF37]">
                      +{res.finalRoundScore}
                    </strong>
                  </span>
                  <span className="rounded-md bg-[#0B1410] px-2 py-1 font-bold text-[#F2EFE8] border border-[#F2EFE8]/15">
                    Total: {res.totalScore}
                  </span>
                </div>
              </div>

              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {res.hand.map((card) => (
                  <div
                    key={card.instanceId}
                    className="w-10 h-14 rounded-md overflow-hidden ring-1 ring-[#0B1410]/45"
                  >
                    <CardFace suit={card.suit} rank={card.rank} />
                  </div>
                ))}
                {res.hand.length === 0 ? (
                  <span className="text-xs italic text-[#D4AF37]">
                    Main vide (0 pt)
                  </span>
                ) : null}
              </div>
            </div>
          ))}
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-end gap-2.5 pt-3 border-t border-[#F2EFE8]/15">
          <button
            type="button"
            onClick={onReturnLobby}
            className="inline-flex items-center gap-2 rounded-lg bg-[#131E19] hover:border-[#C7A243] border border-[#F2EFE8]/15 px-4 py-2.5 text-sm font-medium text-[#F2EFE8] cursor-pointer"
          >
            <Home className="w-4 h-4 text-[#B7C4BC]" aria-hidden="true" />
            Accueil
          </button>

          {!isMatchEnd ? (
            isHost ? (
              <button
                type="button"
                onClick={onNextRound}
                className="inline-flex items-center gap-2 rounded-lg bg-[#D4AF37] hover:bg-[#C7A243] px-4 py-2.5 text-sm font-bold text-[#0B1410] cursor-pointer"
              >
                <span>Manche suivante</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            ) : (
              <span className="text-xs text-[#B7C4BC] italic">
                En attente de l’hôte...
              </span>
            )
          ) : (
            <button
              type="button"
              onClick={onReturnLobby}
              className="inline-flex items-center gap-2 rounded-lg bg-[#D4AF37] hover:bg-[#C7A243] px-4 py-2.5 text-sm font-bold text-[#0B1410] cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              Nouveau salon
            </button>
          )}
        </div>
      </motion.div>
    </div>
  );
}
