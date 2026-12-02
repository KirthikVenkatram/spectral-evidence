import type { Citation, EvidenceBundle } from "@spectral/schema";
import { safeParseContainerStatus } from "../content/containerStatus.js";
import { safeParseEvent } from "../content/event.js";
import type { RuleResult } from "./types.js";

const PULL_REASONS = ["ErrImagePull", "ImagePullBackOff"] as const;
const PULL_PHRASE = "Failed to pull image";

const TEXT_BOTH =
  "image pull failed: the container is waiting on an image pull error and a pull failure event was recorded";
const TEXT_WAITING = "image pull failed: the container is waiting with an image pull error";
const TEXT_EVENT = "image pull failed: a pull failure event was recorded";

/** Returns the lowest `id` (code-unit order) with its citation, or undefined. */
function pickFirst(candidates: Array<{ id: string; quote: string }>): Citation | undefined {
  let best: { id: string; quote: string } | undefined;
  for (const c of candidates) {
    if (best === undefined || c.id < best.id) best = c;
  }
  return best ? { evidenceId: best.id, quote: best.quote } : undefined;
}

export function imageRule(bundle: EvidenceBundle): RuleResult | undefined {
  const waiting: Array<{ id: string; quote: string }> = [];
  const events: Array<{ id: string; quote: string }> = [];

  for (const item of bundle.evidence) {
    if (item.kind === "container_status") {
      const parsed = safeParseContainerStatus(item.content);
      if (!parsed) continue;
      const reasons = [parsed.state?.waiting?.reason, parsed.lastState?.waiting?.reason];
      const reason = PULL_REASONS.find((r) => reasons.includes(r));
      if (reason && item.content.includes(reason)) waiting.push({ id: item.id, quote: reason });
    } else if (item.kind === "event") {
      const parsed = safeParseEvent(item.content);
      if (!parsed) continue;
      if (parsed.reason === "Failed" && parsed.message === "Error: ErrImagePull") continue;
      if (!parsed.message.includes(PULL_PHRASE)) continue;
      // Prefer the whole message when it appears verbatim in the raw content.
      const quote = item.content.includes(parsed.message) ? parsed.message : PULL_PHRASE;
      if (item.content.includes(quote)) events.push({ id: item.id, quote });
    }
  }

  const fromStatus = pickFirst(waiting);
  const fromEvent = pickFirst(events);
  const citations = [fromStatus, fromEvent].filter((c): c is Citation => c !== undefined);
  if (citations.length === 0) return undefined;

  return {
    id: "image",
    level: "confirmed",
    text: fromStatus && fromEvent ? TEXT_BOTH : fromStatus ? TEXT_WAITING : TEXT_EVENT,
    citations,
    category: "IMAGE",
  };
}

export const image = imageRule;
