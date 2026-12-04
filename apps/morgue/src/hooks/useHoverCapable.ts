import { useState } from "react";

const QUERY = "(hover: none)";

/** True unless the device reports `(hover: none)`. True when `matchMedia` is unavailable. */
export function isHoverCapable(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return true;
  return !window.matchMedia(QUERY).matches;
}

/** Read once on mount. False on touch-only devices, where the hero cursor light stays off (Req 15.3). */
export function useHoverCapable(): boolean {
  const [capable] = useState<boolean>(isHoverCapable);
  return capable;
}
