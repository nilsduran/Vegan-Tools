/**
 * @file LeafRating.tsx
 * @description Letterboxd-style 5-leaf rating component: chosen in half leaves (0.5 to 5.0), shown to the tenth.
 * Features a single static leaf icon (modeled after the Vegan Tools logo with an elegant, thinner stem),
 * left-half / right-half interaction, all left leaves fully painted green, and empty outlines when unrated.
 */

import { useState, useId, type MouseEvent, type KeyboardEvent } from "react";
import { tx } from "../i18n";

interface LeafRatingProps {
  /** Numeric rating between 0 and 5, drawn to the tenth */
  value?: number;
  /** Max leaves (defaults to 5) */
  max?: number;
  /** Whether user can interact, hover, and click */
  interactive?: boolean;
  /** Callback on rating selection */
  onChange?: (value: number) => void;
  /** Icon size in pixels (defaults to 26 for interactive, 16 for compact) */
  size?: number;
  /** Color when leaf is active (defaults to the green of the app) */
  activeColor?: string;
  /** Color of empty leaf interior (defaults to the card behind it) */
  emptyFill?: string;
  /** Color of stem and contours (defaults to the green of the app) */
  stemColor?: string;
  /** Optional accessible label */
  ariaLabel?: string;
  /** Show numeric score badge beside leaves */
  showScore?: boolean;
}

/**
 * How far the colour reaches, out of the 24 of the drawing, at 10 %, 20 %… 90 %. Each step paints the same
 * area inside the outline: by width alone, 10 % looked empty and 90 % full.
 */
const TENTH_EDGES = [7.2, 8.8, 10.2, 11.5, 12.8, 14.2, 15.5, 16.9, 18.3];

/**
 * Single static leaf SVG with high-contrast botanical stem and crisp white-filled unrated state.
 */
function StaticLeafIcon({
  tenths,
  size,
  activeColor,
  emptyFill,
  stemColor,
  gradientId,
}: {
  /** 0 is empty and 10 is full */
  tenths: number;
  size: number;
  activeColor: string;
  emptyFill: string;
  stemColor: string;
  gradientId: string;
}) {
  const edge = TENTH_EDGES[tenths - 1];
  const bladeFill = edge ? `url(#${gradientId})` : tenths > 0 ? activeColor : emptyFill;
  const strokeColor = stemColor;

  return (
    <svg
      className="leaf-rating-svg"
      data-static-leaf="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      style={{
        width: `${size}px`,
        height: `${size}px`,
        minWidth: `${size}px`,
        minHeight: `${size}px`,
        display: "block",
        transition: "transform 0.12s ease, filter 0.12s ease",
        filter: tenths === 0
          ? "drop-shadow(0 1px 2px rgba(0, 0, 0, 0.06))"
          : "drop-shadow(0 2px 5px rgba(22, 163, 74, 0.28))",
      }}
    >
      {edge && (
        <defs>
          <linearGradient id={gradientId} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="24" y2="0">
            <stop offset={edge / 24} stopColor={activeColor} />
            <stop offset={edge / 24} stopColor={emptyFill} />
          </linearGradient>
        </defs>
      )}

      {/* Leaf Body (blade) */}
      <path
        d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z"
        fill={bladeFill}
        stroke={strokeColor}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />

      {/* High-contrast botanical stem */}
      <path
        d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"
        fill="none"
        stroke={strokeColor}
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function LeafRating({
  value = 0,
  max = 5,
  interactive = false,
  onChange,
  size,
  activeColor = "var(--green)",
  emptyFill = "var(--bg-card)",
  stemColor = "var(--green)",
  ariaLabel,
  showScore = false,
}: LeafRatingProps) {
  const compId = useId().replace(/:/g, "");
  const [hoverValue, setHoverValue] = useState<number | null>(null);

  // Rounded like the number written next to it.
  const displayScore = Number((hoverValue ?? value).toFixed(1));
  const leafSize = size ?? (interactive ? 26 : 16);

  const handleMouseMove = (index: number, e: MouseEvent<HTMLDivElement>) => {
    if (!interactive) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const isLeftHalf = e.clientX - rect.left < rect.width / 2;
    const ratingValue = isLeftHalf ? index + 0.5 : index + 1.0;
    setHoverValue(ratingValue);
  };

  const handleClick = (index: number, e: MouseEvent<HTMLDivElement>) => {
    if (!interactive || !onChange) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const isLeftHalf = e.clientX - rect.left < rect.width / 2;
    const newRating = isLeftHalf ? index + 0.5 : index + 1.0;
    onChange(newRating);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!interactive || !onChange) return;
    if (e.key === "ArrowRight" || e.key === "ArrowUp") {
      e.preventDefault();
      onChange(Math.min(max, (value || 0) + 0.5));
    } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
      e.preventDefault();
      onChange(Math.max(0.5, (value || 0) - 0.5));
    }
  };

  const leaves = Array.from({ length: max }, (_, index) => {
    const tenths = Math.min(10, Math.max(0, Math.round((displayScore - index) * 10)));
    const gradId = `leaf-grad-${compId}-${index}`;

    return (
      <div
        key={index}
        className={`leaf-slot ${interactive ? "interactive-leaf" : ""}`}
        data-testid={`leaf-slot-${index}`}
        onMouseMove={(e) => handleMouseMove(index, e)}
        onClick={(e) => handleClick(index, e)}
        style={{
          display: "inline-flex",
          cursor: interactive ? "pointer" : "default",
          padding: interactive ? "3px" : "1px",
          userSelect: "none",
        }}
      >
        <StaticLeafIcon
          tenths={tenths}
          size={leafSize}
          activeColor={activeColor}
          emptyFill={emptyFill}
          stemColor={stemColor}
          gradientId={gradId}
        />
      </div>
    );
  });

  return (
    <div
      className={`leaf-rating-container ${interactive ? "is-interactive" : ""}`}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: interactive ? "4px" : "2px",
      }}
      role={interactive ? "slider" : "img"}
      aria-label={ariaLabel ?? `${displayScore} / ${max}`}
      aria-valuemin={interactive ? 0 : undefined}
      aria-valuemax={interactive ? max : undefined}
      aria-valuenow={interactive ? displayScore : undefined}
      aria-valuetext={interactive ? (displayScore > 0 ? `${displayScore} / ${max}` : tx("Not rated")) : undefined}
      tabIndex={interactive ? 0 : undefined}
      onKeyDown={handleKeyDown}
      onMouseLeave={() => interactive && setHoverValue(null)}
    >
      <div className="leaf-rating-track" style={{ display: "inline-flex", alignItems: "center" }}>
        {leaves}
      </div>

      {showScore && (
        <span
          className="leaf-rating-score-text"
          style={{
            marginLeft: "6px",
            fontSize: "var(--fs-sm)",
            fontWeight: 700,
            color: displayScore > 0 ? activeColor : "var(--color-muted)",
          }}
        >
          {displayScore > 0 ? displayScore.toFixed(1) : "—"}
        </span>
      )}
    </div>
  );
}
