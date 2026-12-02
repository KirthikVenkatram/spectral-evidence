import { EVIDENCE_KINDS, SCHEMA_VERSION, type EvidenceItem } from "@spectral/schema";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { buildBundle, type AssembleInput } from "./assemble.js";
import { secretSeededTextArb } from "./arbitraries.js";
import { redact } from "./redact.js";

const TS = "2026-10-31T23:11:21Z";

type Raw = Omit<EvidenceItem, "id">;

const nonEventKinds = EVIDENCE_KINDS.filter((k) => k !== "event");

/** Independent walk: sum redact() counts over every string value in parsed JSON (keys are not redacted). */
function countJsonStrings(value: unknown): number {
  if (typeof value === "string") return redact(value).count;
  if (Array.isArray(value)) return value.reduce<number>((n, v) => n + countJsonStrings(v), 0);
  if (value !== null && typeof value === "object") {
    return Object.values(value).reduce<number>((n, v) => n + countJsonStrings(v), 0);
  }
  return 0;
}

const rawItemArb: fc.Arbitrary<Raw> = fc.oneof(
  fc
    .record({ kind: fc.constantFrom(...nonEventKinds), seeded: secretSeededTextArb })
    .map(({ kind, seeded }): Raw => ({
      kind,
      source: "synthetic",
      capturedAt: TS,
      timing: "after_termination",
      content: seeded.text,
    })),
  fc
    .record({ message: secretSeededTextArb, note: secretSeededTextArb })
    .map(({ message, note }): Raw => ({
      kind: "event",
      source: "synthetic events",
      capturedAt: TS,
      timing: "after_termination",
      content: JSON.stringify({ type: "Warning", message: message.text, nested: { list: [note.text, 3, null] } }),
    })),
);

const missingArb = fc.record({
  kind: fc.constantFrom("previous_logs", "current_logs", "event"),
  reason: fc.oneof(secretSeededTextArb.map((s) => s.text), fc.constant("plain reason")),
});

function makeInput(rawEvidence: Raw[], missingEvidence: AssembleInput["missingEvidence"]): AssembleInput {
  return {
    schemaVersion: SCHEMA_VERSION,
    bundleId: "bundle-1",
    collectedAt: TS,
    cluster: "kind-test",
    namespace: "crypt",
    pod: { name: "ghost-1", uid: "uid-1", node: "node-1", labels: {}, ownerReferences: [] },
    trigger: "container_terminated",
    rawEvidence,
    missingEvidence,
  };
}

describe("buildBundle redaction accounting", () => {
  // Feature: collector, Property 3: Total redaction count equals total replacements
  // **Validates: Requirements 13.3, 13.6, 16.9**
  it("redactedCount equals the independent sum of redact() counts", () => {
    fc.assert(
      fc.property(
        fc.array(rawItemArb, { maxLength: 6 }),
        fc.array(missingArb, { maxLength: 4 }),
        (raw, missing) => {
          const { bundle, redactedCount } = buildBundle(makeInput(raw, missing));

          const evidenceSum = raw.reduce(
            (n, item) =>
              n + (item.kind === "event" ? countJsonStrings(JSON.parse(item.content)) : redact(item.content).count),
            0,
          );
          const missingSum = missing.reduce((n, m) => n + redact(m.reason).count, 0);
          const expected = evidenceSum + missingSum;

          expect(bundle.redaction.redactedCount).toBe(expected);
          expect(redactedCount).toBe(expected);
        },
      ),
      { numRuns: 100 },
    );
  });

  it("counts at least one replacement per seeded item", () => {
    fc.assert(
      fc.property(secretSeededTextArb, (seeded) => {
        const { redactedCount } = buildBundle(
          makeInput(
            [{ kind: "current_logs", source: "s", capturedAt: TS, timing: "after_termination", content: seeded.text }],
            [],
          ),
        );
        expect(redactedCount).toBeGreaterThanOrEqual(1);
      }),
      { numRuns: 100 },
    );
  });
});
