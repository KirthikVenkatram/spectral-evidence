import { z } from "zod";
import { Answer } from "./answer.js";
import { EvidenceId } from "./primitives.js";

/** Run metadata attached to every investigation result, including silent answers. */
export const Provenance = z.strictObject({
  model: z.string().min(1),
  providerHost: z.string().min(1),
  timestamp: z.iso.datetime(),
  attempts: z.union([z.literal(1), z.literal(2)]),
  levelCapChanged: z.boolean(),
  /** True when the prompt was reduced to fit the token budget. Defaults keep older files readable. */
  promptTrimmed: z.boolean().default(false),
  /** Sorted IDs of evidence items shown to the model in reduced form. */
  trimmedEvidenceIds: z.array(EvidenceId).default([]),
  /** For silent answers: validation failures of both attempts, redacted. Empty otherwise. */
  failureReasons: z.array(z.string()).default([]),
  /** Citations whose quote was corrected to the exact evidence text (whitespace-only differences). */
  quotesSnapped: z.number().int().nonnegative().default(0),
});
export type Provenance = z.infer<typeof Provenance>;

export const InvestigationResult = z.strictObject({
  answer: Answer,
  provenance: Provenance,
});
export type InvestigationResult = z.infer<typeof InvestigationResult>;

/** One precomputed answer file, for the full bundle or a bundle with one evidence item removed. */
export const PrecomputedAnswer = z.strictObject({
  bundleId: z.string().min(1),
  question: z.string().min(1),
  removedEvidenceId: EvidenceId.nullable(),
  answer: Answer,
  provenance: Provenance,
});
export type PrecomputedAnswer = z.infer<typeof PrecomputedAnswer>;

export const AnswerIndexEntry = z.strictObject({
  file: z.string().min(1),
  bundleId: z.string().min(1),
  question: z.string().min(1),
  removedEvidenceId: EvidenceId.nullable(),
  verdict: z.string().min(1),
  silent: z.boolean(),
});
export type AnswerIndexEntry = z.infer<typeof AnswerIndexEntry>;

export const AnswerIndex = z.array(AnswerIndexEntry);
export type AnswerIndex = z.infer<typeof AnswerIndex>;
