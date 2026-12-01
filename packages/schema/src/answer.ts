import { z } from "zod";
import { ClaimLevel, EvidenceId } from "./primitives.js";

export const Citation = z.strictObject({
  evidenceId: EvidenceId,
  /** Verbatim text from the cited evidence. The investigator's validator checks it. */
  quote: z.string().min(1),
});
export type Citation = z.infer<typeof Citation>;

export const Claim = z.strictObject({
  id: z.string().min(1),
  text: z.string().min(1),
  level: ClaimLevel,
  citations: z.array(Citation).min(1, "A claim needs at least one citation"),
});
export type Claim = z.infer<typeof Claim>;

export const VERDICT_MAX_LENGTH = 32;

export const Answer = z
  .strictObject({
    question: z.string().min(1),
    /** One short word or phrase for the board. */
    verdict: z.string().min(1).max(VERDICT_MAX_LENGTH),
    claims: z.array(Claim),
    cannotEstablish: z.array(z.string()),
    silent: z.boolean(),
  })
  .superRefine((answer, ctx) => {
    if (answer.silent && answer.claims.length > 0) {
      ctx.addIssue({ code: "custom", path: ["claims"], message: "A silent answer must have no claims" });
    }
    const ids = new Set<string>();
    answer.claims.forEach((claim, i) => {
      if (ids.has(claim.id)) {
        ctx.addIssue({ code: "custom", path: ["claims", i, "id"], message: `Duplicate claim ID ${claim.id}` });
      }
      ids.add(claim.id);
    });
  });
export type Answer = z.infer<typeof Answer>;
