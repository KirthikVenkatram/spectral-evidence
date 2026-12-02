import type { EvidenceBundle } from "@spectral/schema";
import { safeParseContainerStatus, type TerminatedBlock } from "../content/containerStatus.js";
import type { RuleResult } from "./types.js";

type Support = { level: "confirmed" | "probable"; id: string; quote: string };

const OOM_TEXT = "container was terminated with reason OOMKilled";
const SIGKILL_TEXT = "container was killed by SIGKILL (exit code 137); OOM is not proven";

function findQuote(content: string, level: "confirmed" | "probable"): string | undefined {
  if (level === "confirmed") {
    return content.includes("OOMKilled") ? "OOMKilled" : undefined;
  }
  const match = /"exitCode"\s*:\s*137(?![0-9.])/.exec(content);
  if (match) return match[0];
  return undefined;
}

function supportOf(blocks: Array<TerminatedBlock | null | undefined>): "confirmed" | "probable" | undefined {
  const terminated = blocks.filter((b): b is TerminatedBlock => b != null);
  if (terminated.some((b) => b.reason === "OOMKilled")) return "confirmed";
  if (terminated.some((b) => b.exitCode === 137)) return "probable";
  return undefined;
}

export function oomRule(bundle: EvidenceBundle): RuleResult | undefined {
  let best: Support | undefined;

  for (const item of bundle.evidence) {
    if (item.kind !== "container_status") continue;
    const parsed = safeParseContainerStatus(item.content);
    if (!parsed) continue;

    const level = supportOf([parsed.lastState?.terminated, parsed.state?.terminated]);
    if (!level) continue;
    const quote = findQuote(item.content, level);
    if (quote === undefined) continue;

    const better =
      best === undefined ||
      (level === "confirmed" && best.level === "probable") ||
      (level === best.level && item.id < best.id);
    if (better) best = { level, id: item.id, quote };
  }

  if (!best) return undefined;
  return {
    id: "oom",
    level: best.level,
    text: best.level === "confirmed" ? OOM_TEXT : SIGKILL_TEXT,
    citations: [{ evidenceId: best.id, quote: best.quote }],
    category: "OOM",
  };
}

export const oom = oomRule;
