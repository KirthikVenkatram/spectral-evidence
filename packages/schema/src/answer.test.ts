import { describe, expect, it } from "vitest";
import { Answer, Claim } from "./answer.js";

const claim = (over: Record<string, unknown> = {}) => ({
  id: "C1",
  text: "The probe path returned 404.",
  level: "confirmed",
  citations: [{ evidenceId: "E003", quote: "HTTP probe failed with statuscode: 404" }],
  ...over,
});

const answer = (over: Record<string, unknown> = {}) => ({
  question: "Why did it die?",
  verdict: "PROBE",
  claims: [claim()],
  cannotEstablish: [],
  silent: false,
  ...over,
});

describe("Claim", () => {
  it("accepts a valid claim at each level", () => {
    for (const level of ["confirmed", "probable", "hypothesis"]) {
      expect(Claim.safeParse(claim({ level })).success, level).toBe(true);
    }
  });

  it("rejects a claim with no citations", () => {
    expect(Claim.safeParse(claim({ citations: [] })).success).toBe(false);
    const { citations: _omitted, ...rest } = claim();
    expect(Claim.safeParse(rest).success).toBe(false);
  });

  it("rejects bad levels, evidence IDs, empty quotes and empty text", () => {
    expect(Claim.safeParse(claim({ level: "certain" })).success).toBe(false);
    expect(Claim.safeParse(claim({ citations: [{ evidenceId: "E3", quote: "q" }] })).success).toBe(false);
    expect(Claim.safeParse(claim({ citations: [{ evidenceId: "E003", quote: "" }] })).success).toBe(false);
    expect(Claim.safeParse(claim({ text: "" })).success).toBe(false);
    expect(Claim.safeParse(claim({ id: "" })).success).toBe(false);
  });

  it("rejects unknown keys", () => {
    expect(Claim.safeParse(claim({ extra: 1 })).success).toBe(false);
    expect(Claim.safeParse(claim({ citations: [{ evidenceId: "E003", quote: "q", extra: 1 }] })).success).toBe(false);
  });
});

describe("Answer", () => {
  it("accepts a normal answer", () => {
    expect(Answer.safeParse(answer()).success).toBe(true);
  });

  it("accepts a silent answer with no claims", () => {
    const silent = answer({ verdict: "THE SPIRITS ARE SILENT", claims: [], silent: true, cannotEstablish: ["cause"] });
    expect(Answer.safeParse(silent).success).toBe(true);
  });

  it("rejects a silent answer that has claims", () => {
    expect(Answer.safeParse(answer({ silent: true })).success).toBe(false);
  });

  it("accepts a non-silent answer with no claims", () => {
    expect(Answer.safeParse(answer({ claims: [] })).success).toBe(true);
  });

  it("limits the verdict to 1 to 32 characters", () => {
    expect(Answer.safeParse(answer({ verdict: "" })).success).toBe(false);
    expect(Answer.safeParse(answer({ verdict: "x".repeat(32) })).success).toBe(true);
    expect(Answer.safeParse(answer({ verdict: "x".repeat(33) })).success).toBe(false);
  });

  it("rejects duplicate claim IDs", () => {
    expect(Answer.safeParse(answer({ claims: [claim(), claim()] })).success).toBe(false);
    expect(Answer.safeParse(answer({ claims: [claim(), claim({ id: "C2" })] })).success).toBe(true);
  });

  it("rejects unknown keys and non-string cannotEstablish entries", () => {
    expect(Answer.safeParse(answer({ extra: 1 })).success).toBe(false);
    expect(Answer.safeParse(answer({ cannotEstablish: [1] })).success).toBe(false);
  });
});
