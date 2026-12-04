import type { Claim } from "@spectral/schema";
import { verdictClaim } from "./verdictClaim.js";

/** True when a claim produced the verdict but cites no evidence (the verdict comes from the trigger). */
export function isTriggerOnly(verdict: string, claims: readonly Claim[]): boolean {
  const claim = verdictClaim(verdict, claims);
  if (!claim) return verdict === "DELETED";
  return claim.citations.length === 0;
}

/** "<level> · <id>" for a citing claim; "<VERDICT> · from trigger <trigger>" for a trigger-only
 *  verdict; "no claim supported" only when no claim produced the verdict at all. */
export function verdictLabel(verdict: string, claims: readonly Claim[], trigger: string): string {
  const claim = verdictClaim(verdict, claims);
  // DELETED comes from the trigger alone; the classifier emits no claim when no evidence says the pod is gone.
  if (!claim) return verdict === "DELETED" ? `${verdict} · from trigger ${trigger}` : "no claim supported";
  const id = claim.citations[0]?.evidenceId;
  return id ? `${claim.level} · ${id}` : `${verdict} · from trigger ${trigger}`;
}
