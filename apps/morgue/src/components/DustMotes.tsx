import type { CSSProperties } from "react";
import { useReducedMotion } from "../hooks/useReducedMotion.js";
import "./DustMotes.css";

export const MOTE_COUNT = 14;

/** Every fifth mote (indices 4, 9) is mint (Req 15.6). */
export function isMintMote(index: number): boolean {
  return (index + 1) % 5 === 0;
}

const MOTES = Array.from({ length: MOTE_COUNT }, (_, i) => ({
  left: `${(i * 37 + 7) % 96}%`,
  top: `${30 + ((i * 53) % 60)}%`,
  delay: `${-(i * 0.65).toFixed(2)}s`,
  mint: isMintMote(i),
}));

/** Fourteen tiny motes rising and fading. Decorative, pointer-transparent. */
export function DustMotes() {
  const reduced = useReducedMotion();
  return (
    <div className="dust-motes" data-testid="dust-motes" data-motion={reduced ? "off" : "on"} aria-hidden="true">
      {MOTES.map((m, i) => (
        <span
          key={i}
          className={m.mint ? "dust-mote dust-mote--mint" : "dust-mote"}
          data-testid="dust-mote"
          data-mint={m.mint ? "true" : "false"}
          style={{ left: m.left, top: m.top, animationDelay: m.delay } as CSSProperties}
        />
      ))}
    </div>
  );
}
