import { readFileSync } from "node:fs";
import { classify, type Findings } from "@spectral/classifier";
import { parseBundle, withoutEvidence, type EvidenceBundle } from "@spectral/schema";
import { describe, expect, it } from "vitest";
import { investigate, type InvestigateOptions } from "./investigate.js";
import { buildPrompt } from "./prompt.js";
import { fakeAwsKey } from "./testing/fake-secrets.js";
import { createMockProvider, okStep } from "./testing/mockProvider.js";

const fixtureUrl = new URL("../../../fixtures/captured/oom-ghost.json", import.meta.url);
const QUESTION = "What killed this pod?";

function loadBundle(): EvidenceBundle {
  const parsed = parseBundle(JSON.parse(readFileSync(fixtureUrl, "utf8")));
  if (!parsed.success) throw new Error("fixture failed to parse");
  return parsed.data;
}

function options(fetch: typeof globalThis.fetch, extra: Partial<InvestigateOptions> = {}): InvestigateOptions {
  return {
    fetch,
    clock: () => new Date("2026-01-01T00:00:00Z"),
    sleep: async () => {},
    env: { LLM_BASE_URL: "http://localhost:11434/v1", LLM_MODEL: "m" },
    readEnvFile: () => undefined,
    ...extra,
  };
}

const badClaim = (quote: string, id = "E001") => ({
  id: "a1",
  level: "hypothesis",
  text: "Made up.",
  citations: [{ evidenceId: id, quote }],
});
const output = (claims: unknown[], verdict: string) =>
  JSON.stringify({ question: QUESTION, verdict, claims, cannotEstablish: [], silent: false });

describe("failureReasons (Requirement 19.1 to 19.4)", () => {
  it("stores the messages of both attempts for a silent answer", async () => {
    const bundle = loadBundle();
    const verdict = classify(bundle).verdict;
    const mock = createMockProvider([
      okStep(output([badClaim("not in the evidence one")], verdict)),
      okStep(output([badClaim("not in the evidence two")], verdict)),
    ]);
    const result = await investigate(bundle, QUESTION, options(mock.fetch));
    expect(result.answer.silent).toBe(true);
    const reasons = result.provenance.failureReasons;
    expect(reasons.length).toBeGreaterThanOrEqual(2);
    expect(reasons.some((r) => r.startsWith("attempt 1: "))).toBe(true);
    expect(reasons.some((r) => r.startsWith("attempt 2: "))).toBe(true);
    expect(reasons.join("\n")).toContain("a1");
  });

  it("redacts secrets that appear in a failure reason", async () => {
    const bundle = loadBundle();
    const secret = fakeAwsKey(5);
    const verdict = classify(bundle).verdict;
    const mock = createMockProvider(() => okStep(output([badClaim(`quote with ${secret}`)], verdict)));
    const result = await investigate(bundle, QUESTION, options(mock.fetch));
    expect(result.answer.silent).toBe(true);
    expect(JSON.stringify(result.provenance.failureReasons)).not.toContain(secret);
  });

  it("leaves failureReasons empty for a non-silent answer, even after a retry", async () => {
    const bundle = loadBundle();
    const findings = classify(bundle);
    const item = bundle.evidence[0]!;
    const good = output(
      [{ id: "a1", level: "hypothesis", text: "Seen.", citations: [{ evidenceId: item.id, quote: item.content.slice(0, 10) }] }],
      findings.verdict,
    );
    const mock = createMockProvider([okStep("not json"), okStep(good)]);
    const result = await investigate(bundle, QUESTION, options(mock.fetch));
    expect(result.provenance.attempts).toBe(2);
    expect(result.answer.silent).toBe(false);
    expect(result.provenance.failureReasons).toEqual([]);
  });
});

describe("challenge section in the prompt (Requirement 19.5, 19.6)", () => {
  const findings: Findings = { verdict: "UNKNOWN", claims: [], cannotEstablish: [] };

  it("states removed id, kind, no-cite rule and the exact verdict", () => {
    const reduced = withoutEvidence(loadBundle(), "E001");
    if (!reduced.success) throw new Error("withoutEvidence failed");
    const user = buildPrompt({ bundle: reduced.data, findings, question: QUESTION, removedEvidenceId: "E001" })[1]!.content;
    expect(user).toContain("Evidence Challenge:");
    expect(user).toContain("Evidence item E001 (kind container_status) was removed");
    expect(user).toContain("must not be cited");
    expect(user).toContain('must be exactly "UNKNOWN"');
    expect(user).toContain('"SILENT"');
  });

  it("without the ID option, still states the kind and verdict", () => {
    const reduced = withoutEvidence(loadBundle(), "E001");
    if (!reduced.success) throw new Error("withoutEvidence failed");
    const user = buildPrompt({ bundle: reduced.data, findings, question: QUESTION })[1]!.content;
    expect(user).toContain("An evidence item (kind container_status) was removed");
    expect(user).toContain('must be exactly "UNKNOWN"');
  });

  it("is absent for an unchallenged bundle", () => {
    const user = buildPrompt({ bundle: loadBundle(), findings, question: QUESTION })[1]!.content;
    expect(user).not.toContain("Evidence Challenge:");
  });

  it("reaches the provider request from investigate", async () => {
    const reduced = withoutEvidence(loadBundle(), "E001");
    if (!reduced.success) throw new Error("withoutEvidence failed");
    const verdict = classify(reduced.data).verdict;
    const mock = createMockProvider(() => okStep(output([badClaim("x")], verdict)));
    await investigate(reduced.data, QUESTION, options(mock.fetch, { removedEvidenceId: "E001" }));
    expect(JSON.stringify(mock.requests[0]!.json)).toContain(`Evidence item E001`);
    expect(JSON.stringify(mock.requests[0]!.json)).toContain(`must be exactly \\"${verdict}\\"`);
  });
});
