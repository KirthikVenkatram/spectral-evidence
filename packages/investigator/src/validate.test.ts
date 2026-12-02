import type { Findings } from "@spectral/classifier";
import { validateCitations, type Answer, type Claim, type EvidenceBundle } from "@spectral/schema";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { bundleArb, claimArb, type GeneratedClaim } from "./testing/arbitraries.js";
import { validateAttempt } from "./validate.js";

const RUNS = { numRuns: 100 };

function makeBundle(): EvidenceBundle {
  const content = "OOMKilled exit code 137\nsecond line";
  return {
    evidence: [
      { id: "E001", kind: "current_logs", source: "s", capturedAt: "2024-01-01T00:00:00.000Z", timing: "unknown", content },
    ],
  } as unknown as EvidenceBundle;
}

const findings = (over: Partial<Findings> = {}): Findings => ({ verdict: "OOM", claims: [], cannotEstablish: [], ...over });

const good: Claim = { id: "c1", text: "t", level: "probable", citations: [{ evidenceId: "E001", quote: "OOMKilled" }] };

const answer = (over: Partial<Answer> = {}): Answer => ({
  question: "model question",
  verdict: "OOM",
  claims: [good],
  cannotEstablish: [],
  silent: false,
  ...over,
});

const run = (parsed: Answer, f: Findings = findings(), question = "asked?") =>
  validateAttempt({ parsed, bundle: makeBundle(), findings: f, question });

const messagesOf = (r: ReturnType<typeof run>): string[] => {
  if (r.ok) throw new Error("expected failure");
  return r.messages;
};

describe("validateAttempt unit tests", () => {
  it("accepts a valid answer", () => {
    expect(run(answer()).ok).toBe(true);
  });

  it("fails on unknown evidence ID and names claim and evidence", () => {
    const claim = { ...good, citations: [{ evidenceId: "E999", quote: "x" }] };
    const msgs = messagesOf(run(answer({ claims: [claim] })));
    expect(msgs.join("\n")).toContain("c1");
    expect(msgs.join("\n")).toContain("E999");
  });

  it("fails on a quote that is not in the evidence", () => {
    const claim = { ...good, citations: [{ evidenceId: "E001", quote: "never appears" }] };
    const msgs = messagesOf(run(answer({ claims: [claim] })));
    expect(msgs.join("\n")).toContain("c1");
    expect(msgs.join("\n")).toContain("E001");
  });

  it("matches quotes case-sensitively", () => {
    const claim = { ...good, citations: [{ evidenceId: "E001", quote: "oomkilled" }] };
    expect(run(answer({ claims: [claim] })).ok).toBe(false);
  });

  it("fails on a claim with no citations", () => {
    const claim = { ...good, citations: [] };
    const msgs = messagesOf(run(answer({ claims: [claim] })));
    expect(msgs.join("\n")).toContain("c1");
  });

  it("fails the whole attempt when one of several claims is bad", () => {
    const bad = { ...good, id: "c2", citations: [{ evidenceId: "E404", quote: "x" }] };
    const r = run(answer({ claims: [good, bad] }));
    expect(r.ok).toBe(false);
    expect(messagesOf(r).join("\n")).toContain("c2");
  });

  it("fails a non-silent answer with no claims", () => {
    expect(run(answer({ claims: [] })).ok).toBe(false);
  });

  it("fails a verdict that is neither the Findings verdict nor SILENT", () => {
    const msgs = messagesOf(run(answer({ verdict: "PROBE" })));
    expect(msgs.join("\n")).toContain("PROBE");
  });

  it("fails silent: true with a non-SILENT verdict", () => {
    expect(run(answer({ silent: true, claims: [], verdict: "OOM" })).ok).toBe(false);
  });

  it("accepts a silent answer with verdict SILENT and no claims", () => {
    expect(run(answer({ silent: true, claims: [], verdict: "SILENT" })).ok).toBe(true);
  });

  it("assigns question from the asked question", () => {
    const r = run(answer({ question: "model-made" }), findings(), "the real question");
    expect(r.ok && r.answer.question).toBe("the real question");
  });

  it("merges cannotEstablish with model entries first, adding only missing ones", () => {
    const r = run(answer({ cannotEstablish: ["b", "a"] }), findings({ cannotEstablish: ["a", "c", "b", "d"] }));
    expect(r.ok && r.answer.cannotEstablish).toEqual(["b", "a", "c", "d"]);
  });
});

describe("validateAttempt property tests", () => {
  const scenarioArb = bundleArb({ variant: "any" }).chain((bundle) =>
    fc.tuple(
      fc.constant(bundle),
      fc.array(claimArb(bundle), { minLength: 1, maxLength: 4 }),
      fc.constantFrom("OOM", "PROBE", "IMAGE"),
    ),
  );

  const renumber = (gs: GeneratedClaim[]) => gs.map((g, i) => ({ ...g, claim: { ...g.claim, id: `c${i + 1}` } }));

  it("Feature: investigator, Property 9: any unknown ID, non-substring quote or missing citation fails the whole attempt; no claim without a valid citation survives", () => {
    // Validates: Requirements 9.2, 9.3, 9.4, 9.5, 9.9, 17.2
    fc.assert(
      fc.property(scenarioArb, ([bundle, generated, verdict]) => {
        const gs = renumber(generated);
        const claims = gs.map((g) => g.claim);
        const outcome = validateAttempt({
          parsed: { question: "m", verdict, claims, cannotEstablish: [], silent: false },
          bundle,
          findings: { verdict, claims: [], cannotEstablish: [] },
          question: "q",
        });
        const anyBad = gs.some((g) => g.kinds.some((k) => k !== "valid"));
        if (anyBad) {
          expect(outcome.ok).toBe(false);
        } else {
          expect(outcome.ok).toBe(true);
        }
        if (outcome.ok) {
          expect(validateCitations(bundle, outcome.answer.claims).ok).toBe(true);
          expect(outcome.answer.claims).toHaveLength(claims.length);
        }
      }),
      RUNS,
    );
  });

  it("Feature: investigator, Property 9: a claim with no citations fails the attempt", () => {
    // Validates: Requirements 9.2, 9.9
    fc.assert(
      fc.property(bundleArb(), (bundle) => {
        const claim: Claim = { id: "c1", text: "t", level: "hypothesis", citations: [] };
        const outcome = validateAttempt({
          parsed: { question: "m", verdict: "OOM", claims: [claim], cannotEstablish: [], silent: false },
          bundle,
          findings: { verdict: "OOM", claims: [], cannotEstablish: [] },
          question: "q",
        });
        expect(outcome.ok).toBe(false);
      }),
      RUNS,
    );
  });
});
