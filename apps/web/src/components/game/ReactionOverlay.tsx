'use client';

import { ALLOWED_REACTION_EMOJIS } from '@carte52/shared';
import { AnimatePresence, motion } from 'framer-motion';
import { SmilePlus } from 'lucide-react';
import { useEffect, useState } from 'react';

export interface ActiveReactionBurst {
  id: string;
  playerId: string;
  playerName: string;
  emoji: string;
  timestamp: number;
}

interface ReactionBurstOverlayProps {
  bursts: ActiveReactionBurst[];
}

export function ReactionBurstOverlay({ bursts }: ReactionBurstOverlayProps) {
  return (
    <div
      className="pointer-events-none fixed inset-x-0 top-14 z-40 flex flex-col items-center gap-2 px-4"
      aria-live="polite"
    >
      <AnimatePresence>
        {bursts.map((burst) => (
          <motion.div
            key={burst.id}
            initial={{ opacity: 0, y: 18, scale: 0.6 }}
            animate={{ opacity: 1, y: 0, scale: 1.05 }}
            exit={{ opacity: 0, y: -26, scale: 0.8 }}
            transition={{ type: 'spring', stiffness: 360, damping: 22 }}
            className="flex items-center gap-2 rounded-full bg-[#0B1410] border border-[#C7A243]/60 px-3.5 py-1.5"
          >
            <span className="text-xl leading-none">{burst.emoji}</span>
            <span className="text-xs font-medium text-[#D4AF37]">
              {burst.playerName}
            </span>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

interface ReactionPickerProps {
  onSend: (emoji: string) => void;
  disabled?: boolean;
}

export function ReactionPicker({ onSend, disabled = false }: ReactionPickerProps) {
  const [open, setOpen] = useState(false);
  const [cooldownUntil, setCooldownUntil] = useState(0);

  useEffect(() => {
    if (!open) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  const handleSelect = (emoji: string) => {
    const now = Date.now();
    if (now < cooldownUntil) {
      return;
    }
    setCooldownUntil(now + 1500);
    onSend(emoji);
    setOpen(false);
  };

  return (
    <div className="relative">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((prev) => !prev)}
        aria-label="Envoyer une réaction"
        aria-expanded={open}
        aria-haspopup="menu"
        className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg bg-[#131E19] border border-[#F2EFE8]/15 px-2.5 py-2 text-[#F2EFE8] hover:border-[#C7A243] disabled:opacity-40 cursor-pointer"
      >
        <SmilePlus className="w-4 h-4 text-[#D4AF37]" aria-hidden="true" />
      </button>

      <AnimatePresence>
        {open ? (
          <motion.div
            role="menu"
            aria-label="Choix de réaction"
            initial={{ opacity: 0, scale: 0.9, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9, y: 8 }}
            className="absolute bottom-12 right-0 z-40 grid grid-cols-4 gap-1.5 rounded-xl bg-[#0B1410] border border-[#C7A243]/60 p-2"
          >
            {ALLOWED_REACTION_EMOJIS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                role="menuitem"
                aria-label={`Réagir avec ${emoji}`}
                onClick={() => handleSelect(emoji)}
                className="w-11 h-11 flex items-center justify-center rounded-lg bg-[#131E19] border border-[#F2EFE8]/10 hover:border-[#D4AF37] text-xl transition-transform active:scale-90 cursor-pointer"
              >
                {emoji}
              </button>
            ))}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
