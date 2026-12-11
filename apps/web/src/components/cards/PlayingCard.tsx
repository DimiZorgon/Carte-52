'use client';

import type { CardBackId, ClientCard } from '@carte52/shared';
import { motion } from 'framer-motion';
import { CardBack } from './CardBack';
import { CardFace } from './CardFace';

interface PlayingCardProps {
  card: ClientCard;
  backId?: CardBackId;
  selected?: boolean;
  highlighted?: boolean;
  disabled?: boolean;
  className?: string;
  useLayoutId?: boolean;
  onClick?: () => void;
}

export function PlayingCard({
  card,
  backId = 'classic_red',
  selected = false,
  highlighted = false,
  disabled = false,
  className = '',
  useLayoutId = true,
  onClick,
}: PlayingCardProps) {
  const showFace = card.isVisible && card.suit !== undefined && card.rank !== undefined;
  const accessibleLabel = showFace
    ? `${card.rank} de ${card.suit!.toLowerCase()}`
    : 'Carte face cachée';

  return (
    <motion.div
      layoutId={useLayoutId ? card.instanceId : undefined}
      animate={{
        y: selected ? -14 : 0,
        scale: selected ? 1.03 : 1,
      }}
      transition={{ type: 'spring', stiffness: 420, damping: 28 }}
      onClick={disabled ? undefined : onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick && !disabled ? 0 : undefined}
      aria-label={onClick ? accessibleLabel : undefined}
      aria-pressed={onClick ? selected : undefined}
      aria-disabled={onClick && disabled ? true : undefined}
      onKeyDown={
        onClick && !disabled
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onClick();
              }
            }
          : undefined
      }
      data-card-id={card.instanceId}
      data-selected={selected ? 'true' : 'false'}
      className={`relative rounded-lg overflow-hidden select-none transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37] ${
        selected
          ? 'ring-2 ring-[#D4AF37]'
          : highlighted
            ? 'ring-2 ring-[#B82D2D]'
            : 'ring-1 ring-[#0B1410]/45'
      } ${onClick && !disabled ? 'cursor-pointer' : ''} ${className}`}
    >
      {showFace ? (
        <CardFace suit={card.suit!} rank={card.rank!} />
      ) : (
        <CardBack backId={backId} />
      )}
    </motion.div>
  );
}
