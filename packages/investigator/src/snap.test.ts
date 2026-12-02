import { readFileSync } from "node:fs";
import { classify } from "@spectral/classifier";
import { parseBundle, validateCitations, type Claim, type EvidenceBundle } from "@spectral/schema";
import { describe, expect, it } from "vitest";
import { investigate, type InvestigateOptions } from "./investigate.js";
import { snapClaims, snapQuote } from "./snap.js";
import { createMockProvider, okStep } from "./testing/mockProvider.js";

const PRETTY = '{\n  "state": {\n    "terminated": {\n      "reason": "OOMKilled",\n      "exitCode": 137\n    }\n  }\n}';

describe("snapQuote (Requirement 21.1 to 21.5)", () => {
  it("snaps a single-line quote of pretty-printed JSON to the original multi-line text", () => {
    const snapped = snapQuote(PRETTY, '"reason": "OOMKilled", "exitCode": 137');
    expect(snapped).toBe('"reason": "OOMKilled",\n      "exitCode": 137');
    expect(PRETTY.includes(snapped!)).toBe(true);
  });

  it("snaps differing runs of spaces and tabs", () => {
    expect(snapQuote("a  b\t\tc", "a b c")).toBe("a  b\t\tc");
    expect(snapQuote("a b c", "a   b\n c")).toBe("a b c");
  });

  it("returns undefined for a verbatim quote", () => {
    expect(snapQuote(PRETTY, '"exitCode": 137')).toBeUndefined();
  });

  it("does not fold case", () => {
    expect(snapQuote(PRETTY, '"REASON": "OOMKilled"')).toBeUndefined();
  });

  it("does not ignore punctuation differences", () => {
    expect(snapQuote(PRETTY, '"reason": "OOMKilled" "exitCode": 137')).toBeUndefined(); // missing comma
    expect(snapQuote("a, b", "a b")).toBeUndefined();
  });

  it("does not trim or match approximately", () => {
    expect(snapQuote("one two", "one tw")).toBeUndefined(); // verbatim, no change needed
    expect(snapQuote("one  two", "one thre")).toBeUndefined(); // not a whitespace-only difference
    expect(snapQuote("one  two", "one tw")).toBe("one  tw"); // a prefix match is still exact text, only whitespace differs
  });

  it("leaves an ambiguous quote unchanged", () => {
    expect(snapQuote("x  y ... x\ny", "x y")).toBeUndefined();
  });

  it("returns undefined for a blank quote", () => {
    expect(snapQuote("a  b", "   ")).toBeUndefined();
    expect(snapQuote("a  b", "")).toBeUndefined();
  });

  it("handles a quote that starts or ends with whitespace", () => {
    const snapped = snapQuote("key:\n\n  value", "key: value");
    expect(snapped).toBe("key:\n\n  value");
    const edge = snapQuote("a\n\nb", " b");
    expect(edge === undefined || "a\n\nb".includes(edge)).toBe(true);
  });
});

describe("snapClaims", () => {
  const bundle = {
    evidence: [{ id: "E001", kind: "container_status", content: PRETTY }],
  } as unknown as EvidenceBundle;
  const claim = (id: string, evidenceId: string, quote: string): Claim => ({
    id,
    level: "hypothesis",
    text: "t",
    citations: [{ evidenceId, quote }],
  });

  it("counts snapped citations and changes only quotes", () => {
    const input = [claim("a1", "E001", '"reason": "OOMKilled", "exitCode": 137'), claim("a2", "E001", '"exitCode": 137')];
    const { claims, snapped } = snapClaims(bundle, input);
    expect(snapped).toBe(1);
    expect(claims[0]!.citations[0]!.quote).toBe('"reason": "OOMKilled",\n      "exitCode": 137');
    expect(claims[1]).toEqual(input[1]);
    expect({ ...claims[0], citations: undefined }).toEqual({ ...input[0], citations: undefined });
    expect(input[0]!.citations[0]!.quote).toBe('"reason": "OOMKilled", "exitCode": 137'); // input not mutated
  });

  it("leaves a citation to an unknown evidence ID unchanged", () => {
    const input = [claim("a1", "E099", "anything  at all")];
    expect(snapClaims(bundle, input)).toEqual({ claims: input, snapped: 0 });
  });
});

describe("investigate with quote snapping (Requirement 21.7, 21.8)", () => {
  const fixtureUrl = new URL("../../../fixtures/captured/oom-ghost.json", import.meta.url);
  const QUESTION = "What killed this pod?";

  function options(fetch: typeof globalThis.fetch): InvestigateOptions {
    return {
      fetch,
      clock: () => new Date("2026-01-01T00:00:00Z"),
      sleep: async () => {},
      env: { LLM_BASE_URL: "http://localhost:11434/v1", LLM_MODEL: "m" },
      readEnvFile: () => undefined,
    };
  }

  function loadBundle(): EvidenceBundle {
    const parsed = parseBundle(JSON.parse(readFileSync(fixtureUrl, "utf8")));
    if (!parsed.success) throw new Error("fixture failed to parse");
    return parsed.data;
  }

  /** Bundle whose E001 content is pretty-printed JSON with a unique multi-line span. */
  function pretty(): EvidenceBundle {
    const b = loadBundle();
    return { ...b, evidence: b.evidence.map((e) => (e.id === "E001" ? { ...e, content: PRETTY } : e)) };
  }

  const answer = (bundle: EvidenceBundle, quote: string): string =>
    JSON.stringify({
      question: QUESTION,
      verdict: classify(bundle).verdict,
      claims: [{ id: "a1", level: "hypothesis", text: "Terminated.", citations: [{ evidenceId: "E001", quote }] }],
      cannotEstablish: [],
      silent: false,
    });

  it("turns a whitespace-only mismatch into a valid answer and records quotesSnapped", async () => {
    const bundle = pretty();
    const mock = createMockProvider(() => okStep(answer(bundle, '"reason": "OOMKilled", "exitCode": 137')));
    const result = await investigate(bundle, QUESTION, options(mock.fetch));
    expect(mock.requests).toHaveLength(1);
    expect(result.answer.silent).toBe(false);
    expect(result.provenance.quotesSnapped).toBe(1);
    expect(validateCitations(bundle, result.answer.claims).ok).toBe(true);
    expect(result.answer.claims[0]!.citations[0]!.quote).toBe('"reason": "OOMKilled",\n      "exitCode": 137');
  });

  it("still fails a quote that differs by more than whitespace, and reports 0 snapped", async () => {
    const bundle = pretty();
    const mock = createMockProvider(() => okStep(answer(bundle, '"reason": "oomkilled", "exitCode": 137')));
    const result = await investigate(bundle, QUESTION, options(mock.fetch));
    expect(result.answer.silent).toBe(true);
    expect(result.provenance.quotesSnapped).toBe(0);
    expect(mock.requests).toHaveLength(2);
  });

  it("reports 0 when nothing needed snapping", async () => {
    const bundle = pretty();
    const mock = createMockProvider(() => okStep(answer(bundle, '"exitCode": 137')));
    const result = await investigate(bundle, QUESTION, options(mock.fetch));
    expect(result.provenance.quotesSnapped).toBe(0);
  });

  it("asks for short single-line quotes in the system message", async () => {
    const bundle = pretty();
    const mock = createMockProvider(() => okStep(answer(bundle, '"exitCode": 137')));
    await investigate(bundle, QUESTION, options(mock.fetch));
    expect(JSON.stringify(mock.requests[0]!.json)).toContain("Prefer short single-line quotes");
  });
});
