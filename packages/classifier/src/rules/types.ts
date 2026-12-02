import type { Citation, ClaimLevel, EvidenceBundle } from "@spectral/schema";
import type { Verdict } from "../findings.js";

export type RuleId = "oom" | "probe" | "image" | "rollout" | "node-memory" | "deleted";

export type RuleResult = {
  id: RuleId;
  level: ClaimLevel;
  text: string;
  /** Always non-empty. A Rule with nothing to cite returns undefined instead. */
  citations: Citation[];
  /** Present for Category_Rules only. */
  category?: Verdict;
};

export type VerdictCandidate = { category: Verdict; level: ClaimLevel };

/** Uniform output of every Rule. Internal, not exported from index.ts. */
export type RuleOutput = {
  /** At most one Claim per Rule. */
  claim?: RuleResult;
  /** Category_Rules and `deleted`. */
  verdictCandidate?: VerdictCandidate;
  /** cannotEstablish entries owned by the Rule (rollout notes). */
  notes?: string[];
};

export type NamedRule = { readonly name: RuleId; readonly run: (bundle: EvidenceBundle) => RuleOutput };

/**
 * The deleted Rule's verdict candidate comes from the trigger alone.
 * The claim exists only when an Evidence_Item states the pod no longer exists.
 */
export type DeletedRuleResult = {
  claim?: RuleResult;
  verdictCandidate: boolean;
};
