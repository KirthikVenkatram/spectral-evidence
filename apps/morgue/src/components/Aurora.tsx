import { useReducedMotion } from "../hooks/useReducedMotion.js";
import "./Aurora.css";

export type AuroraVariant = "home" | "incident";

export interface AuroraProps {
  variant: AuroraVariant;
}

/**
 * Two blurred glows behind the page (Req 2.1, 2.2). Sizes, colours, blur and drift
 * come from docs/mockup/*.dc.html. Decorative: hidden from assistive technology
 * and never intercepts the pointer.
 */
export function Aurora({ variant }: AuroraProps) {
  const reduced = useReducedMotion();
  const motion = reduced ? "off" : "on";
  return (
    <div className="aurora-root" data-testid="aurora" data-variant={variant} data-motion={motion} aria-hidden="true">
      <div className="aurora aurora--a" data-testid="aurora-a" />
      <div className="aurora aurora--b" data-testid="aurora-b" />
    </div>
  );
}
