import type { ClaimLevel } from "@spectral/schema";
import "./CertaintyMeter.css";

const ORDER: readonly ClaimLevel[] = ["hypothesis", "probable", "confirmed"];

/** Number of lit segments for a level: hypothesis 1, probable 2, confirmed 3. */
export function filledSegments(level: ClaimLevel): number {
  return ORDER.indexOf(level) + 1;
}

export interface CertaintyMeterProps {
  level: ClaimLevel;
}

/**
 * Three segments filled up to the headline claim's level, with the three level names beneath.
 * The fill colour follows the level and eases between levels over 300ms (the global reduced-motion block
 * turns the transition off). The accessible name states the level.
 */
export function CertaintyMeter({ level }: CertaintyMeterProps) {
  const filled = filledSegments(level);
  return (
    <div
      className={`certainty certainty--${level}`}
      role="img"
      aria-label={`Certainty: ${level}`}
      data-level={level}
      data-filled={filled}
      data-testid="certainty-meter"
    >
      <div className="certainty__bar" aria-hidden="true">
        {ORDER.map((name, i) => (
          <span key={name} className={`certainty__segment certainty__segment--${name}${i < filled ? " certainty__segment--on" : ""}`} />
        ))}
      </div>
      <div className="certainty__labels" aria-hidden="true">
        {ORDER.map((name) => (
          <span key={name} className={`certainty__label certainty__label--${name}${name === level ? " certainty__label--current" : ""}`}>
            {name}
          </span>
        ))}
      </div>
    </div>
  );
}
