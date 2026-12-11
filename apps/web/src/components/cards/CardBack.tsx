'use client';

import type { CardBackId } from '@carte52/shared';
import { useId } from 'react';

interface CardBackProps {
  backId?: CardBackId;
  className?: string;
}

const BACK_THEMES: Record<
  CardBackId,
  { primary: string; secondary: string; accent: string; pattern: string }
> = {
  classic_red: {
    primary: '#B82D2D',
    secondary: '#761818',
    accent: '#FAF8F3',
    pattern: '#D95D5D',
  },
  royal_blue: {
    primary: '#1E3A5F',
    secondary: '#12243C',
    accent: '#D4AF37',
    pattern: '#3B6496',
  },
  emerald_gold: {
    primary: '#143D2B',
    secondary: '#0B1410',
    accent: '#D4AF37',
    pattern: '#2B6E4F',
  },
  obsidian_noir: {
    primary: '#1A2420',
    secondary: '#0B1410',
    accent: '#D4AF37',
    pattern: '#3B4A43',
  },
  bordeaux_vintage: {
    primary: '#6B1D2F',
    secondary: '#3D0E19',
    accent: '#D4AF37',
    pattern: '#9A3B52',
  },
  purple_ornate: {
    primary: '#4A1C2A',
    secondary: '#2A0F18',
    accent: '#D4AF37',
    pattern: '#7E354B',
  },
};

export function CardBack({
  backId = 'classic_red',
  className = 'w-full h-full',
}: CardBackProps) {
  const patternId = useId();
  const theme = BACK_THEMES[backId] ?? BACK_THEMES.classic_red;

  return (
    <svg
      viewBox="0 0 120 172"
      className={className}
      role="img"
      aria-label={`Dos de carte ${backId}`}
    >
      <defs>
        <pattern
          id={patternId}
          width="12"
          height="12"
          patternUnits="userSpaceOnUse"
        >
          <path
            d="M 6 0 L 12 6 L 6 12 L 0 6 Z"
            fill="none"
            stroke={theme.pattern}
            strokeWidth="1"
            strokeOpacity="0.6"
          />
          <circle cx="6" cy="6" r="1.1" fill={theme.accent} fillOpacity="0.45" />
        </pattern>
      </defs>

      <rect
        x="1.5"
        y="1.5"
        width="117"
        height="169"
        rx="9"
        fill="#FAF8F3"
        stroke="#C7BFA9"
        strokeWidth="1.8"
      />
      <rect
        x="7.5"
        y="7.5"
        width="105"
        height="157"
        rx="6"
        fill={theme.secondary}
      />
      <rect
        x="10.5"
        y="10.5"
        width="99"
        height="151"
        rx="4.5"
        fill={theme.primary}
        stroke={theme.accent}
        strokeWidth="1.2"
      />
      <rect
        x="13.5"
        y="13.5"
        width="93"
        height="145"
        rx="3.5"
        fill={`url(#${patternId})`}
      />
      <rect
        x="17"
        y="17"
        width="86"
        height="138"
        rx="2.5"
        fill="none"
        stroke={theme.accent}
        strokeWidth="0.8"
        strokeOpacity="0.65"
      />

      {/* Center guilloché medallion */}
      <circle
        cx="60"
        cy="86"
        r="20"
        fill={theme.secondary}
        stroke={theme.accent}
        strokeWidth="1.6"
      />
      <circle
        cx="60"
        cy="86"
        r="15.5"
        fill="none"
        stroke={theme.accent}
        strokeWidth="0.7"
        strokeOpacity="0.7"
      />
      <path
        d="M60 73 L70 86 L60 99 L50 86 Z"
        fill={theme.accent}
        fillOpacity="0.92"
      />
      <circle cx="60" cy="86" r="3.5" fill={theme.secondary} />
    </svg>
  );
}
