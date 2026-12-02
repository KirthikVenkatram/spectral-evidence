import { describe, expect, it } from "vitest";
import type { Claim } from "./answer.js";
import { validateCitations } from "./citations.js";
import { buildBundle, buildItem } from "./test-helpers.js";

const bundle = buildBundle([
  buildItem("E001", "container_status", "reason: OOMKilled\nexitCode: 137"),
  buildItem("E002", "previous_logs", "Allocating 512MiB\nKilled"),
]);

function claim(id: string, citations: Claim["citations"]): Claim {
  return { id, text: `claim ${id}`, level: "confirmed", citations };
}

describe("validateCitations", () => {
  it("accepts verbatim quotes of existing evidence", () => {
    const result = validateCitations(bundle, [
      claim("C1", [
        { evidenceId: "E001", quote: "OOMKilled" },
        { evidenceId: "E002", quote: "Allocating 512MiB\nKilled" },
      ]),
    ]);
    expect(result).toEqual({ ok: true });
  });

  it("accepts empty claims", () => {
    expect(validateCitations(bundle, [])).toEqual({ ok: true });
  });

  it("reports unknown_evidence", () => {
    const result = validateCitations(bundle, [claim("C1", [{ evidenceId: "E999", quote: "OOMKilled" }])]);
    expect(result).toEqual({
      ok: false,
      issues: [{ claimId: "C1", citationIndex: 0, evidenceId: "E999", reason: "unknown_evidence" }],
    });
  });

  it("reports quote_not_found, case-sensitively", () => {
    const result = validateCitations(bundle, [claim("C1", [{ evidenceId: "E001", quote: "oomkilled" }])]);
    expect(result).toEqual({
      ok: false,
      issues: [{ claimId: "C1", citationIndex: 0, evidenceId: "E001", reason: "quote_not_found" }],
    });
  });

  it("does not match a quote found only in a different evidence item", () => {
    const result = validateCitations(bundle, [claim("C1", [{ evidenceId: "E001", quote: "Allocating" }])]);
    expect(result.ok).toBe(false);
  });

  it("fails an empty quote", () => {
    const result = validateCitations(bundle, [claim("C1", [{ evidenceId: "E001", quote: "" }])]);
    expect(result).toEqual({
      ok: false,
      issues: [{ claimId: "C1", citationIndex: 0, evidenceId: "E001", reason: "quote_not_found" }],
    });
  });

  it("reports no_citations with null index and evidence ID", () => {
    const result = validateCitations(bundle, [claim("C1", [])]);
    expect(result).toEqual({
      ok: false,
      issues: [{ claimId: "C1", citationIndex: null, evidenceId: null, reason: "no_citations" }],
    });
  });

  it("reports all issues in claim order, then citation order", () => {
    const result = validateCitations(bundle, [
      claim("C1", [
        { evidenceId: "E001", quote: "OOMKilled" },
        { evidenceId: "E002", quote: "nope" },
        { evidenceId: "E404", quote: "x" },
      ]),
      claim("C2", []),
      claim("C3", [{ evidenceId: "E001", quote: "missing" }]),
    ]);
    expect(result).toEqual({
      ok: false,
      issues: [
        { claimId: "C1", citationIndex: 1, evidenceId: "E002", reason: "quote_not_found" },
        { claimId: "C1", citationIndex: 2, evidenceId: "E404", reason: "unknown_evidence" },
        { claimId: "C2", citationIndex: null, evidenceId: null, reason: "no_citations" },
        { claimId: "C3", citationIndex: 0, evidenceId: "E001", reason: "quote_not_found" },
      ],
    });
  });

  it("does not mutate its inputs", () => {
    const claims = [claim("C1", [{ evidenceId: "E999", quote: "x" }]), claim("C2", [])];
    const bundleBefore = structuredClone(bundle);
    const claimsBefore = structuredClone(claims);
    validateCitations(bundle, claims);
    expect(bundle).toEqual(bundleBefore);
    expect(claims).toEqual(claimsBefore);
  });
});
