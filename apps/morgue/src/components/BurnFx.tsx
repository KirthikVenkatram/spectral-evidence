import type { CSSProperties } from "react";
import { useReducedMotion } from "../hooks/useReducedMotion.js";
import "./BurnFx.css";

/** Burn_Sequence timeline (Req 12.2): ember at 0, grey and ash at 380, collapse at 760, commit at 1100. */
export const BURN_STAGE_MS = [0, 380, 760, 1100] as const;

export type BurnStage = 0 | 1 | 2 | 3;

export interface BurnFxProps {
  /** 0 = ember ring and sparks, 1 = grey with ash overlay, 2 = collapsed, 3 = committed (nothing left). */
  stage: BurnStage;
  /** A card (paper) or a compact row (ember wash, slide, collapse). */
  kind: "card" | "row";
}

const SPARKS = [
  { left: "18%", delay: "0ms", dur: "900ms" },
  { left: "36%", delay: "140ms", dur: "820ms" },
  { left: "54%", delay: "60ms", dur: "980ms" },
  { left: "72%", delay: "220ms", dur: "860ms" },
  { left: "88%", delay: "100ms", dur: "940ms" },
] as const;

/**
 * Decorative, text-free burn overlay for one card or row (Req 12.1, 12.2, 12.5).
 * It animates transform, opacity, filter and box-shadow only; the stage-2 collapse of max-height
 * is the one allowed exception (Req 17.2, 17.3). Under Reduced_Motion it renders nothing.
 */
export function BurnFx({ stage, kind }: BurnFxProps) {
  const reduced = useReducedMotion();
  return (
    <div
      className="burn-fx"
      aria-hidden="true"
      data-motion={reduced ? "off" : "on"}
      data-stage={stage}
      data-kind={kind}
      style={reduced ? ({ display: "none" } satisfies CSSProperties) : undefined}
    >
      <div className="burn-fx__paper">
        <span className="burn-fx__ash" />
        {stage < 2
          ? SPARKS.map((s, i) => (
              <span
                key={i}
                className="burn-fx__spark"
                style={{ left: s.left, animationDelay: s.delay, animationDuration: s.dur }}
              />
            ))
          : null}
      </div>
    </div>
  );
}
