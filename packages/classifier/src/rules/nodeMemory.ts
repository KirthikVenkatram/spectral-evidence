import type { EvidenceBundle } from "@spectral/schema";
import { safeParseNodeCondition } from "../content/nodeCondition.js";
import type { RuleResult } from "./types.js";

type Status = "True" | "False";
type Support = { id: string; status: Status; quote: string };

const NOT_PRESSURED_TEXT = "node was not under memory pressure";
const PRESSURED_TEXT = "node memory pressure was a contributing factor";

const STATUS_PATTERN = /"status"\s*:\s*"(True|False)"/;
const TYPE_PATTERN = /"type"\s*:\s*"MemoryPressure"/;

/**
 * Finds the status text of the MemoryPressure condition in the raw content.
 * Looks inside the same JSON object as the `type` key (no nested braces in a condition).
 * Returns a substring of `content`, or undefined when it cannot be located.
 */
function findStatusQuote(content: string, status: Status): string | undefined {
  const typeMatch = TYPE_PATTERN.exec(content);
  if (!typeMatch) return undefined;
  const open = content.lastIndexOf("{", typeMatch.index);
  const closeIdx = content.indexOf("}", typeMatch.index);
  if (open < 0 || closeIdx < 0) return undefined;
  const span = content.slice(open, closeIdx + 1);
  const statusMatch = STATUS_PATTERN.exec(span);
  if (!statusMatch || statusMatch[1] !== status) return undefined;
  return statusMatch[0];
}

export function nodeMemoryRule(bundle: EvidenceBundle): RuleResult | undefined {
  let best: Support | undefined;

  for (const item of bundle.evidence) {
    if (item.kind !== "node_condition") continue;
    const parsed = safeParseNodeCondition(item.content);
    if (!parsed) continue;

    const condition = parsed.conditions.find((c) => c.type === "MemoryPressure");
    if (!condition) continue;
    if (condition.status !== "True" && condition.status !== "False") continue;

    const quote = findStatusQuote(item.content, condition.status);
    if (quote === undefined || !item.content.includes(quote)) continue;

    if (best === undefined || item.id < best.id) {
      best = { id: item.id, status: condition.status, quote };
    }
  }

  if (!best) return undefined;
  return {
    id: "node-memory",
    level: best.status === "False" ? "confirmed" : "probable",
    text: best.status === "False" ? NOT_PRESSURED_TEXT : PRESSURED_TEXT,
    citations: [{ evidenceId: best.id, quote: best.quote }],
  };
}

export const nodeMemory = nodeMemoryRule;
