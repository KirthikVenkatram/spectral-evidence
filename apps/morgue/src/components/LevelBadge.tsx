import type { ClaimLevel } from "@spectral/schema";
import type { ReactElement } from "react";
import "./Parchment.css";
import "./ClaimRow.css";

/** Distinct shape per level, so the level never depends on colour (5.6, 12.5). */
const ICONS: Record<ClaimLevel, ReactElement> = {
  // filled circle
  confirmed: <circle cx="8" cy="8" r="6" fill="currentColor" />,
  // half-filled diamond
  probable: (
    <>
      <path d="M8 1.5 14.5 8 8 14.5 1.5 8Z" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <path d="M8 1.5 14.5 8 8 14.5Z" fill="currentColor" />
    </>
  ),
  // dashed hollow triangle
  hypothesis: (
    <path
      d="M8 2 14.5 14H1.5Z"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeDasharray="3 2"
    />
  ),
};

export interface LevelBadgeProps {
  level: ClaimLevel;
}

export function LevelBadge({ level }: LevelBadgeProps) {
  return (
    <span className={`level-badge level-badge--${level}`}>
      <svg className="level-badge__icon" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false">
        {ICONS[level]}
      </svg>
      <span className="level-badge__text">{level}</span>
    </span>
  );
}
