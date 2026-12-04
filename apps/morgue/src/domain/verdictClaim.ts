import type { Claim } from "@spectral/schema";

/** Classifier rule id that produces each verdict. UNKNOWN has no claim. */
const VERDICT_RULE: Readonly<Record<string, string>> = {
  OOM: "oom",
  PROBE: "probe",
  IMAGE: "image",
  ROLLOUT: "rollout",
  DELETED: "deleted",
};

/** The classifier claim that produced the verdict, or undefined (UNKNOWN or the rule gave no claim). */
export function verdictClaim<T extends Pick<Claim, "id">>(verdict: string, claims: readonly T[]): T | undefined {
  const rule = VERDICT_RULE[verdict];
  return rule === undefined ? undefined : claims.find((c) => c.id === rule);
}

/** "confirmed by E001" from the claim that produced the verdict. */
export function verdictLine(verdict: string, claims: readonly Claim[]): string {
  const claim = verdictClaim(verdict, claims);
  if (!claim) return "no claim supported";
  const id = claim.citations[0]?.evidenceId;
  return id ? `${claim.level} by ${id}` : claim.level;
}
