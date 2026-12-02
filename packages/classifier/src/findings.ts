import { z } from "zod";
import { Claim, VERDICT_MAX_LENGTH } from "@spectral/schema";

export const Verdict = z.enum(["OOM", "PROBE", "IMAGE", "ROLLOUT", "DELETED", "UNKNOWN"]);
export type Verdict = z.infer<typeof Verdict>;

export const Findings = z.strictObject({
  verdict: Verdict.refine((v) => v.length <= VERDICT_MAX_LENGTH, "Verdict is too long"),
  claims: z.array(Claim),
  cannotEstablish: z.array(z.string()),
});
export type Findings = z.infer<typeof Findings>;
