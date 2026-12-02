import { NO_CHANGE_CAUSE_ENTRY, OWNERSHIP_UNESTABLISHED_ENTRY } from "../cannotEstablish.js";
import { deletedRule } from "./deleted.js";
import { imageRule } from "./image.js";
import { nodeMemoryRule } from "./nodeMemory.js";
import { oomRule } from "./oom.js";
import { probeRule } from "./probe.js";
import { rolloutRule } from "./rollout.js";
import type { NamedRule, RuleOutput, RuleResult } from "./types.js";

/** Adapts a Rule that returns a Claim or undefined to the uniform RuleOutput. */
function fromResult(r: RuleResult | undefined): RuleOutput {
  if (r === undefined) return {};
  return r.category === undefined
    ? { claim: r }
    : { claim: r, verdictCandidate: { category: r.category, level: r.level } };
}

/** The six Rules in a fixed order. Internal, not exported from index.ts. */
export const RULES: readonly NamedRule[] = [
  { name: "oom", run: (b) => fromResult(oomRule(b)) },
  { name: "probe", run: (b) => fromResult(probeRule(b)) },
  { name: "image", run: (b) => fromResult(imageRule(b)) },
  {
    name: "rollout",
    run: (b) => {
      const o = rolloutRule(b);
      const notes: string[] = [];
      if (o.noChangeCause) notes.push(NO_CHANGE_CAUSE_ENTRY);
      if (o.ownershipUnestablished) notes.push(OWNERSHIP_UNESTABLISHED_ENTRY);
      return { ...fromResult(o.result), notes };
    },
  },
  { name: "node-memory", run: (b) => fromResult(nodeMemoryRule(b)) },
  {
    name: "deleted",
    run: (b) => {
      const d = deletedRule(b);
      const out: RuleOutput = d.claim ? { claim: d.claim } : {};
      if (d.verdictCandidate || d.claim) out.verdictCandidate = { category: "DELETED", level: "confirmed" };
      return out;
    },
  },
];
