import type { Citation, EvidenceBundle } from "@spectral/schema";
import { safeParseEvent } from "../content/event.js";
import type { RuleResult } from "./types.js";

type Hit = { id: string; quote: string };

const LIVENESS_PREFIX = "Liveness probe failed";
const READINESS_PREFIX = "Readiness probe failed";

function firstById(hits: Hit[]): Hit | undefined {
  let best: Hit | undefined;
  for (const hit of hits) {
    if (best === undefined || hit.id < best.id) best = hit;
  }
  return best;
}

/** Returns the quote only when it appears verbatim in the raw content. */
function verbatim(content: string, quote: string): string | undefined {
  return quote.length > 0 && content.includes(quote) ? quote : undefined;
}

function livenessHit(id: string, content: string): Hit | undefined {
  const event = safeParseEvent(content);
  if (!event || event.reason !== "Unhealthy") return undefined;
  if (event.message.startsWith(READINESS_PREFIX)) return undefined;
  if (!event.message.startsWith(LIVENESS_PREFIX)) return undefined;
  const quote = verbatim(content, LIVENESS_PREFIX);
  return quote === undefined ? undefined : { id, quote };
}

function killingHit(id: string, content: string): Hit | undefined {
  const event = safeParseEvent(content);
  if (!event || event.reason !== "Killing") return undefined;
  const mention = /liveness probe/i.exec(event.message);
  if (!mention || !/fail/i.test(event.message)) return undefined;
  const quote = verbatim(content, mention[0]);
  return quote === undefined ? undefined : { id, quote };
}

function logHit(id: string, content: string): Hit | undefined {
  for (const raw of content.split("\n")) {
    const line = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
    if (line.includes("kube-probe") && /(?<![0-9.])404(?![0-9])/.test(line)) {
      const quote = verbatim(content, line);
      if (quote !== undefined) return { id, quote };
    }
  }
  return undefined;
}

const toCitation = (hit: Hit): Citation => ({ evidenceId: hit.id, quote: hit.quote });

export function probeRule(bundle: EvidenceBundle): RuleResult | undefined {
  const liveness: Hit[] = [];
  const killing: Hit[] = [];
  const logs: Hit[] = [];

  for (const item of bundle.evidence) {
    let hit: Hit | undefined;
    if (item.kind === "event") {
      hit = livenessHit(item.id, item.content);
      if (hit) liveness.push(hit);
      hit = killingHit(item.id, item.content);
      if (hit) killing.push(hit);
    } else if (item.kind === "current_logs" || item.kind === "previous_logs") {
      hit = logHit(item.id, item.content);
      if (hit) logs.push(hit);
    }
  }

  const unhealthy = firstById(liveness);
  const kill = firstById(killing);
  const logLine = firstById(logs);

  if (unhealthy && kill) {
    return {
      id: "probe",
      level: "confirmed",
      text: "liveness probe failed and the container was killed for the failed liveness probe",
      citations: [toCitation(unhealthy), toCitation(kill)],
      category: "PROBE",
    };
  }

  const single = unhealthy ?? kill;
  if (single) {
    const text = unhealthy
      ? "liveness probe failed; the kill is not proven because no Killing event for the failed liveness probe was captured"
      : "a Killing event mentions a failed liveness probe; the liveness failure itself is not proven because no Unhealthy liveness event was captured";
    return {
      id: "probe",
      level: "probable",
      text,
      citations: [toCitation(single)],
      category: "PROBE",
    };
  }

  if (logLine) {
    return {
      id: "probe",
      level: "probable",
      text: "probes failed (kube-probe requests returned 404); the kill itself is not proven",
      citations: [toCitation(logLine)],
      category: "PROBE",
    };
  }

  return undefined;
}

export const probe = probeRule;
