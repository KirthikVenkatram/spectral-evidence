import { useSyncExternalStore } from "react";
import { parseRoute, type Route } from "../domain/route.js";

function subscribe(onChange: () => void): () => void {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

function getHash(): string {
  return window.location.hash;
}

/**
 * The current route, parsed from `location.hash` (`#/` or `#/incident/<id>`).
 * Re-renders on `hashchange`; a refresh re-parses the same hash (4.2).
 */
export function useHashRoute(): Route {
  const hash = useSyncExternalStore(subscribe, getHash, () => "");
  return parseRoute(hash);
}
