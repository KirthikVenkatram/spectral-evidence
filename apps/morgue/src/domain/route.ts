export type Route = { kind: "home" } | { kind: "incident"; bundleId: string };

const HOME: Route = { kind: "home" };
const INCIDENT_PREFIX = "/incident/";

/**
 * Parse a location hash (`#/`, `#/incident/<bundleId>`) into a Route.
 * Anything unrecognised (empty hash, unknown path, empty or malformed
 * bundle ID) falls back to the home route.
 */
export function parseRoute(hash: string): Route {
  const path = hash.startsWith("#") ? hash.slice(1) : hash;
  if (!path.startsWith(INCIDENT_PREFIX)) return { ...HOME };
  const encoded = path.slice(INCIDENT_PREFIX.length);
  if (encoded === "" || encoded.includes("/")) return { ...HOME };
  try {
    const bundleId = decodeURIComponent(encoded);
    return bundleId === "" ? { ...HOME } : { kind: "incident", bundleId };
  } catch {
    return { ...HOME };
  }
}

/** Format a Route as a location hash. Bundle IDs are percent-encoded. */
export function formatRoute(route: Route): string {
  return route.kind === "home"
    ? "#/"
    : `#${INCIDENT_PREFIX}${encodeURIComponent(route.bundleId)}`;
}
