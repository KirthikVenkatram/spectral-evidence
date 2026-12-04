export type Route =
  | { kind: "home" }
  | { kind: "incident"; bundleId: string }
  | { kind: "local"; bundleId: string };

const HOME: Route = { kind: "home" };
const INCIDENT_PREFIX = "/incident/";
const LOCAL_PREFIX = "/local/";

function parseId(path: string, prefix: string): string | null {
  const encoded = path.slice(prefix.length);
  if (encoded === "" || encoded.includes("/")) return null;
  try {
    const id = decodeURIComponent(encoded);
    return id === "" ? null : id;
  } catch {
    return null;
  }
}

/**
 * Parse a location hash (`#/`, `#/incident/<bundleId>`, `#/local/<bundleId>`) into a Route.
 * Anything unrecognised (empty hash, unknown path, empty or malformed
 * bundle ID) falls back to the home route.
 */
export function parseRoute(hash: string): Route {
  const path = hash.startsWith("#") ? hash.slice(1) : hash;
  for (const [prefix, kind] of [
    [INCIDENT_PREFIX, "incident"],
    [LOCAL_PREFIX, "local"],
  ] as const) {
    if (!path.startsWith(prefix)) continue;
    const bundleId = parseId(path, prefix);
    return bundleId === null ? { ...HOME } : { kind, bundleId };
  }
  return { ...HOME };
}

/** Format a Route as a location hash. Bundle IDs are percent-encoded. */
export function formatRoute(route: Route): string {
  if (route.kind === "home") return "#/";
  const prefix = route.kind === "local" ? LOCAL_PREFIX : INCIDENT_PREFIX;
  return `#${prefix}${encodeURIComponent(route.bundleId)}`;
}
