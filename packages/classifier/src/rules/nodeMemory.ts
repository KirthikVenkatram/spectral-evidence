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
 * Finds the Condition_Quote: the raw substring from `"type": "MemoryPressure"` through
 * the `"status": "<value>"` text of the same condition (no nested braces in a condition).
 * Whitespace between tokens is preserved as found (pretty-printed or compact).
 * Returns undefined when it cannot be located.
 */
function findStatusQuote(content: string, status: Status): string | undefined {
  const typeMatch = TYPE_PATTERN.exec(content);
  if (!typeMatch) return undefined;
  const start = typeMatch.index;
  const closeIdx = content.indexOf("}", start);
  if (closeIdx < 0) return undefined;
  // Tail of the same condition object, from the `type` text to its closing brace.
  const tail = content.slice(start, closeIdx);
  const statusMatch = STATUS_PATTERN.exec(tail);
  if (!statusMatch || statusMatch[1] !== status) return undefined;
  const quote = tail.slice(0, statusMatch.index + statusMatch[0].length);
  return content.includes(quote) ? quote : undefined;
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
