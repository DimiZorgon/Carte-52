'use client';

import type { Rank, Suit } from '@carte52/shared';
import { useId } from 'react';

interface CardFaceProps {
  suit: Suit;
  rank: Rank;
  className?: string;
}

function SuitGlyph({
  suit,
  x,
  y,
  size,
  color,
  inverted = false,
}: {
  suit: Suit;
  x: number;
  y: number;
  size: number;
  color: string;
  inverted?: boolean;
}) {
  const half = size / 2;
  const content = (() => {
    switch (suit) {
      case 'HEARTS':
        return (
          <path
            d={`M ${x} ${y + half * 0.86} C ${x - size * 0.65} ${y + half * 0.14} ${x - half} ${y - half * 0.56} ${x - half * 0.45} ${y - half * 0.82} C ${x - half * 0.12} ${y - half * 0.96} ${x} ${y - half * 0.5} ${x} ${y - half * 0.34} C ${x} ${y - half * 0.5} ${x + half * 0.12} ${y - half * 0.96} ${x + half * 0.45} ${y - half * 0.82} C ${x + half} ${y - half * 0.56} ${x + size * 0.65} ${y + half * 0.14} ${x} ${y + half * 0.86} Z`}
            fill={color}
          />
        );
      case 'DIAMONDS':
        return (
          <path
            d={`M ${x} ${y - half * 0.92} L ${x + half * 0.72} ${y} L ${x} ${y + half * 0.92} L ${x - half * 0.72} ${y} Z`}
            fill={color}
          />
        );
      case 'SPADES':
        return (
          <path
            d={`M ${x} ${y - half * 0.92} C ${x - size * 0.62} ${y - half * 0.14} ${x - half} ${y + half * 0.48} ${x - half * 0.35} ${y + half * 0.56} C ${x - half * 0.15} ${y + half * 0.58} ${x - half * 0.08} ${y + half * 0.42} ${x - half * 0.08} ${y + half * 0.42} C ${x - half * 0.12} ${y + half * 0.7} ${x - half * 0.36} ${y + half * 0.88} ${x - half * 0.36} ${y + half * 0.88} L ${x + half * 0.36} ${y + half * 0.88} C ${x + half * 0.36} ${y + half * 0.88} ${x + half * 0.12} ${y + half * 0.7} ${x + half * 0.08} ${y + half * 0.42} C ${x + half * 0.08} ${y + half * 0.42} ${x + half * 0.15} ${y + half * 0.58} ${x + half * 0.35} ${y + half * 0.56} C ${x + half} ${y + half * 0.48} ${x + size * 0.62} ${y - half * 0.14} ${x} ${y - half * 0.92} Z`}
            fill={color}
          />
        );
      case 'CLUBS':
        return (
          <g fill={color}>
            <circle cx={x} cy={y - half * 0.42} r={half * 0.36} />
            <circle cx={x - half * 0.38} cy={y + half * 0.12} r={half * 0.35} />
            <circle cx={x + half * 0.38} cy={y + half * 0.12} r={half * 0.35} />
            <path
              d={`M ${x - half * 0.12} ${y + half * 0.14} L ${x - half * 0.32} ${y + half * 0.88} L ${x + half * 0.32} ${y + half * 0.88} L ${x + half * 0.12} ${y + half * 0.14} Z`}
            />
          </g>
        );
    }
  })();

  if (inverted) {
    return <g transform={`rotate(180 ${x} ${y})`}>{content}</g>;
  }
  return content;
}

type PipSpot = { x: number; y: number; inverted?: boolean };

const PIP_LAYOUTS: Record<'2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '10', PipSpot[]> = {
  '2': [
    { x: 60, y: 42 },
    { x: 60, y: 130, inverted: true },
  ],
  '3': [
    { x: 60, y: 39 },
    { x: 60, y: 86 },
    { x: 60, y: 133, inverted: true },
  ],
  '4': [
    { x: 43, y: 42 },
    { x: 77, y: 42 },
    { x: 43, y: 130, inverted: true },
    { x: 77, y: 130, inverted: true },
  ],
  '5': [
    { x: 43, y: 42 },
    { x: 77, y: 42 },
    { x: 60, y: 86 },
    { x: 43, y: 130, inverted: true },
    { x: 77, y: 130, inverted: true },
  ],
  '6': [
    { x: 43, y: 39 },
    { x: 77, y: 39 },
    { x: 43, y: 86 },
    { x: 77, y: 86 },
    { x: 43, y: 133, inverted: true },
    { x: 77, y: 133, inverted: true },
  ],
  '7': [
    { x: 43, y: 39 },
    { x: 77, y: 39 },
    { x: 60, y: 62 },
    { x: 43, y: 86 },
    { x: 77, y: 86 },
    { x: 43, y: 133, inverted: true },
    { x: 77, y: 133, inverted: true },
  ],
  '8': [
    { x: 43, y: 39 },
    { x: 77, y: 39 },
    { x: 60, y: 62 },
    { x: 43, y: 86 },
    { x: 77, y: 86 },
    { x: 60, y: 110, inverted: true },
    { x: 43, y: 133, inverted: true },
    { x: 77, y: 133, inverted: true },
  ],
  '9': [
    { x: 43, y: 37 },
    { x: 77, y: 37 },
    { x: 43, y: 69 },
    { x: 77, y: 69 },
    { x: 60, y: 86 },
    { x: 43, y: 103, inverted: true },
    { x: 77, y: 103, inverted: true },
    { x: 43, y: 135, inverted: true },
    { x: 77, y: 135, inverted: true },
  ],
  '10': [
    { x: 43, y: 37 },
    { x: 77, y: 37 },
    { x: 60, y: 53 },
    { x: 43, y: 69 },
    { x: 77, y: 69 },
    { x: 43, y: 103, inverted: true },
    { x: 77, y: 103, inverted: true },
    { x: 60, y: 119, inverted: true },
    { x: 43, y: 135, inverted: true },
    { x: 77, y: 135, inverted: true },
  ],
};

function CourtIllustration({
  rank,
  suit,
  color,
}: {
  rank: 'J' | 'Q' | 'K';
  suit: Suit;
  color: string;
}) {
  const gold = '#C7A243';
  const slate = '#131A16';

  const renderHalf = () => (
    <g>
      {/* Subtle royal court arch */}
      <path
        d="M 32 82 L 32 45 C 32 34 88 34 88 45 L 88 82"
        fill="none"
        stroke={gold}
        strokeWidth="1"
        strokeOpacity="0.65"
      />
      <SuitGlyph suit={suit} x={41} y={44} size={11} color={color} />

      {rank === 'K' ? (
        <g>
          {/* Classic royal crown */}
          <path
            d="M 46 62 L 49 47 L 55 54 L 60 44 L 65 54 L 71 47 L 74 62 Z"
            fill={gold}
            stroke={slate}
            strokeWidth="1"
            strokeLinejoin="round"
          />
          <rect x="46" y="63" width="28" height="4" rx="1" fill={color} />
          <circle cx="60" cy="43" r="1.8" fill={color} />
          <circle cx="49" cy="46" r="1.4" fill={color} />
          <circle cx="71" cy="46" r="1.4" fill={color} />
          <path d="M 44 74 L 76 74" stroke={gold} strokeWidth="1.2" />
        </g>
      ) : null}

      {rank === 'Q' ? (
        <g>
          {/* Refined coronet & fleur crest */}
          <path
            d="M 47 62 C 47 54 53 49 60 45 C 67 49 73 54 73 62 Z"
            fill={gold}
            stroke={slate}
            strokeWidth="1"
          />
          <path
            d="M 52 57 C 55 52 65 52 68 57"
            fill="none"
            stroke={color}
            strokeWidth="1.4"
          />
          <circle cx="60" cy="44" r="2.1" fill={color} />
          <circle cx="53" cy="50" r="1.3" fill={color} />
          <circle cx="67" cy="50" r="1.3" fill={color} />
          <path
            d="M 60 66 L 64 72 L 60 78 L 56 72 Z"
            fill={color}
            fillOpacity="0.85"
          />
        </g>
      ) : null}

      {rank === 'J' ? (
        <g>
          {/* Knightly crest & shield */}
          <path
            d="M 50 48 L 70 48 L 70 61 C 70 68 60 74 60 74 C 60 74 50 68 50 61 Z"
            fill={gold}
            fillOpacity="0.85"
            stroke={slate}
            strokeWidth="1"
          />
          <path d="M 53 55 L 67 55" stroke={color} strokeWidth="1.8" />
          <path d="M 60 50 L 60 69" stroke={color} strokeWidth="1.8" />
          <path
            d="M 55 44 L 60 39 L 65 44"
            fill="none"
            stroke={color}
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        </g>
      ) : null}
    </g>
  );

  return (
    <g>
      <rect
        x="27"
        y="24"
        width="66"
        height="124"
        rx="5"
        fill="#EFECE3"
        fillOpacity="0.65"
        stroke={gold}
        strokeWidth="1.2"
      />
      {renderHalf()}
      <g transform="rotate(180 60 86)">{renderHalf()}</g>
      <line
        x1="31"
        y1="86"
        x2="89"
        y2="86"
        stroke={gold}
        strokeWidth="1"
        strokeOpacity="0.6"
      />
      <path d="M 60 81 L 65 86 L 60 91 L 55 86 Z" fill={color} />
    </g>
  );
}

export function CardFace({ suit, rank, className = 'w-full h-full' }: CardFaceProps) {
  const gradientId = useId();
  const isRed = suit === 'HEARTS' || suit === 'DIAMONDS';
  const color = isRed ? '#B82D2D' : '#131A16';
  const rankFontSize = rank === '10' ? 17 : 19;

  const isCourt = rank === 'J' || rank === 'Q' || rank === 'K';
  const isAce = rank === 'A';
  const pips = !isCourt && !isAce ? PIP_LAYOUTS[rank] : null;

  return (
    <svg
      viewBox="0 0 120 172"
      className={className}
      role="img"
      aria-label={`${rank} de ${suit.toLowerCase()}`}
    >
      <defs>
        <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FAF8F3" />
          <stop offset="100%" stopColor="#EFECE3" />
        </linearGradient>
      </defs>

      <rect
        x="1.5"
        y="1.5"
        width="117"
        height="169"
        rx="9"
        fill={`url(#${gradientId})`}
        stroke="#C7BFA9"
        strokeWidth="1.8"
      />

      {/* Top-left corner index */}
      <text
        x="13.5"
        y="25"
        textAnchor="middle"
        fontFamily="var(--font-fraunces), Georgia, serif"
        fontWeight="700"
        fontSize={rankFontSize}
        letterSpacing={rank === '10' ? '-0.8' : '0'}
        fill={color}
      >
        {rank}
      </text>
      <SuitGlyph suit={suit} x={13.5} y={38} size={11.5} color={color} />

      {/* Bottom-right corner index */}
      <g transform="rotate(180 60 86)">
        <text
          x="13.5"
          y="25"
          textAnchor="middle"
          fontFamily="var(--font-fraunces), Georgia, serif"
          fontWeight="700"
          fontSize={rankFontSize}
          letterSpacing={rank === '10' ? '-0.8' : '0'}
          fill={color}
        >
          {rank}
        </text>
        <SuitGlyph suit={suit} x={13.5} y={38} size={11.5} color={color} />
      </g>

      {/* Subtle hairline inner border for Ace & Number cards */}
      {!isCourt ? (
        <rect
          x="25"
          y="22"
          width="70"
          height="128"
          rx="5"
          fill="none"
          stroke={isRed ? 'rgba(184, 45, 45, 0.14)' : 'rgba(19, 26, 22, 0.12)'}
          strokeWidth="1"
        />
      ) : null}

      {/* Ace centerpiece */}
      {isAce ? (
        <g>
          {suit === 'SPADES' ? (
            <g>
              <circle
                cx="60"
                cy="86"
                r="28"
                fill="none"
                stroke="#C7A243"
                strokeWidth="1.2"
              />
              <circle
                cx="60"
                cy="86"
                r="24"
                fill="none"
                stroke="#131A16"
                strokeWidth="0.9"
                strokeDasharray="2.5 2"
              />
            </g>
          ) : null}
          <SuitGlyph
            suit={suit}
            x={60}
            y={86}
            size={suit === 'SPADES' ? 38 : 44}
            color={color}
          />
        </g>
      ) : null}

      {/* Traditional multi-pip layout for 2–10 */}
      {pips
        ? pips.map((spot, idx) => (
            <SuitGlyph
              key={idx}
              suit={suit}
              x={spot.x}
              y={spot.y}
              size={pips.length >= 9 ? 18 : pips.length >= 6 ? 20 : 23}
              color={color}
              inverted={spot.inverted}
            />
          ))
        : null}

      {/* Royal court artwork for J, Q, K */}
      {isCourt ? (
        <CourtIllustration
          rank={rank as 'J' | 'Q' | 'K'}
          suit={suit}
          color={color}
        />
      ) : null}
    </svg>
  );
}
