import { readFileSync } from "node:fs";
import { classify } from "@spectral/classifier";
import { parseBundle, type EvidenceBundle } from "@spectral/schema";
import { describe, expect, it } from "vitest";
import { investigate, type InvestigateOptions } from "./investigate.js";
import { redactEvidence } from "./redact.js";
import { fakeAwsKey, fakePasswordLine } from "./testing/fake-secrets.js";
import { createMockProvider, okStep } from "./testing/mockProvider.js";

// End to end proof that a seeded secret never leaves in a provider request or in provenance.

const fixtureUrl = new URL("../../../fixtures/captured/oom-ghost.json", import.meta.url);
const QUESTION = "What killed this pod?";
const AWS = fakeAwsKey(3);
const PW = fakePasswordLine("seeded-hunter2-value");

function seededBundle(): EvidenceBundle {
  const parsed = parseBundle(JSON.parse(readFileSync(fixtureUrl, "utf8")));
  if (!parsed.success) throw new Error("fixture failed to parse");
  const b = parsed.data;
  return {
    ...b,
    evidence: b.evidence.map((e) => {
      if (e.kind === "neighbor_pod") return { ...e, content: `${e.content}\naws key ${AWS} leaked` };
      if (e.kind === "event") return { ...e, content: `${e.content}\n${PW.line}` };
      return e;
    }),
  };
}

function options(fetch: typeof globalThis.fetch): InvestigateOptions {
  return {
    fetch,
    clock: () => new Date("2026-01-01T00:00:00Z"),
    sleep: async () => {},
    env: { LLM_BASE_URL: "http://localhost:11434/v1", LLM_MODEL: "m" },
    readEnvFile: () => undefined,
  };
}

describe("seeded secrets are replaced before leaving the process", () => {
  it("the seeded bundle really contains the raw secrets (guards against a vacuous test)", () => {
    const text = seededBundle().evidence.map((e) => e.content).join("\n");
    expect(text).toContain(AWS);
    expect(text).toContain(PW.value);
    const { bundle, changedCount } = redactEvidence(seededBundle());
    expect(changedCount).toBeGreaterThan(0);
    const redactedText = bundle.evidence.map((e) => e.content).join("\n");
    expect(redactedText).not.toContain(AWS);
    expect(redactedText).not.toContain(PW.value);
  });

  it("replaces the secret in the prompt of both attempts and in failureReasons", async () => {
    const bundle = seededBundle();
    const verdict = classify(redactEvidence(bundle).bundle).verdict;
    const neighbor = bundle.evidence.find((e) => e.kind === "neighbor_pod")!;
    // The model echoes the raw secret in its claim id and quote. The quote is not in the redacted evidence,
    // so validation fails and the failure message carries the model's own claim id.
    const echoing = JSON.stringify({
      question: QUESTION,
      verdict,
      claims: [
        {
          id: AWS,
          level: "hypothesis",
          text: "A key was exposed.",
          citations: [{ evidenceId: neighbor.id, quote: `aws key ${AWS} leaked` }],
        },
      ],
      cannotEstablish: [],
      silent: false,
    });
    const mock = createMockProvider(() => okStep(echoing));
    const stderrWrites: string[] = [];
    const original = process.stderr.write.bind(process.stderr);
    process.stderr.write = ((c: unknown) => (stderrWrites.push(String(c)), true)) as typeof process.stderr.write;
    let result;
    try {
      result = await investigate(bundle, QUESTION, options(mock.fetch));
    } finally {
      process.stderr.write = original;
    }

    // Both attempts were sent.
    expect(mock.requests).toHaveLength(2);

    for (const req of mock.requests) {
      const body = req.bodyText ?? "";
      expect(body).not.toContain(AWS);
      expect(body).not.toContain(PW.value);
    }
    // The first prompt shows the placeholders, so the secret was replaced rather than dropped.
    const first = mock.requests[0]!.bodyText ?? "";
    expect(first).toContain("[REDACTED:aws_access_key]");
    expect(first).toContain("[REDACTED:credential_assignment]");

    // The retry prompt carries the attempt-1 failure message, redacted.
    const second = JSON.stringify(mock.requests[1]!.json);
    expect(second).toContain("Your previous attempt was rejected");
    expect(second).toContain("[REDACTED:aws_access_key]");

    // The answer is silent and failureReasons carry the placeholder, never the secret.
    expect(result.answer.silent).toBe(true);
    const reasons = result.provenance.failureReasons;
    expect(reasons.length).toBeGreaterThan(0);
    expect(reasons.join("\n")).toContain("[REDACTED:aws_access_key]");
    expect(JSON.stringify(result)).not.toContain(AWS);
    expect(JSON.stringify(result)).not.toContain(PW.value);

    // The stderr warning is a count only.
    expect(stderrWrites.join("")).not.toContain(AWS);
    expect(stderrWrites.join("")).not.toContain(PW.value);
  });
});
