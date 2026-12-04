import { useReducedMotion } from "../hooks/useReducedMotion.js";
import "./AmbientFog.css";

/**
 * Two blurred fog layers drifting in opposite directions (Req 15.5).
 * Decorative: hidden from assistive technology and never intercepts the pointer.
 */
export function AmbientFog() {
  const reduced = useReducedMotion();
  return (
    <div className="ambient-fog" data-testid="ambient-fog" data-motion={reduced ? "off" : "on"} aria-hidden="true">
      <div className="ambient-fog__layer ambient-fog__layer--a" data-testid="ambient-fog-a" />
      <div className="ambient-fog__layer ambient-fog__layer--b" data-testid="ambient-fog-b" />
    </div>
  );
}
