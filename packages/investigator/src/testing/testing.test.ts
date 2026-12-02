import { Findings } from "@spectral/classifier";
import { Answer, EvidenceBundle, validateCitations } from "@spectral/schema";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  INJECTED_INSTRUCTION,
  bundleArb,
  claimArb,
  findingsArb,
  modelOutputForBundleArb,
  validClaimArb,
} from "./arbitraries.js";
import { createMockProvider, okStep, rateLimitStep } from "./mockProvider.js";

describe("Mock_Provider", () => {
  it("returns scripted steps in order and records requests", async () => {
    const mock = createMockProvider([rateLimitStep("3"), okStep("hello", { reasoning: "ignored" })]);
    const first = await mock.fetch("https://x.test/chat", {
      method: "POST",
      headers: { Authorization: "Bearer k" },
      body: JSON.stringify({ a: 1 }),
    });
    expect(first.status).toBe(429);
    expect(first.headers.get("retry-after")).toBe("3");
    const second = await mock.fetch("https://x.test/chat", { method: "POST", body: "{}" });
    const parsed = (await second.json()) as { choices: { message: { content: string } }[] };
    expect(parsed.choices[0]?.message.content).toBe("hello");
    expect(mock.requests).toHaveLength(2);
    expect(mock.requests[0]).toMatchObject({ url: "https://x.test/chat", method: "POST", json: { a: 1 } });
    expect(mock.requests[0]?.headers["authorization"]).toBe("Bearer k");
  });

  it("rejects when the script is exhausted, throws scripted errors, and aborts a hang", async () => {
    const boom = new Error("boom");
    const mock = createMockProvider([{ throws: boom }, { hang: true }]);
    await expect(mock.fetch("https://x.test")).rejects.toBe(boom);
    const controller = new AbortController();
    const pending = mock.fetch("https://x.test", { signal: controller.signal });
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    await expect(mock.fetch("https://x.test")).rejects.toThrow(/exhausted/);
  });

  it("supports a function script", async () => {
    const mock = createMockProvider((_req, i) => okStep(`n${i}`));
    const res = await mock.fetch("https://x.test");
    expect(res.status).toBe(200);
  });
});

describe("arbitraries", () => {
  it("bundleArb yields valid bundles and plants controlled content", () => {
    fc.assert(
      fc.property(bundleArb({ variant: "injected" }), (bundle) => {
        expect(EvidenceBundle.safeParse(bundle).success).toBe(true);
        expect(bundle.evidence.some((e) => e.content.includes(INJECTED_INSTRUCTION))).toBe(true);
      }),
    );
    fc.assert(
      fc.property(bundleArb({ variant: "secret" }), (bundle) => {
        expect(EvidenceBundle.safeParse(bundle).success).toBe(true);
        expect(bundle.evidence.some((e) => /AKIA|ghp_|Bearer |password=|API_KEY=/.test(e.content))).toBe(true);
      }),
    );
  });

  it("claim kinds match what the citation validator reports", () => {
    fc.assert(
      fc.property(
        bundleArb().chain((bundle) =>
          fc.tuple(fc.constant(bundle), claimArb(bundle), validClaimArb(bundle)),
        ),
        ([bundle, generated, valid]) => {
          expect(validateCitations(bundle, [valid]).ok).toBe(true);
          const bad = generated.kinds.some((k) => k !== "valid");
          expect(validateCitations(bundle, [generated.claim]).ok).toBe(!bad);
        },
      ),
    );
  });

  it("findingsArb yields schema-valid Findings with valid citations", () => {
    fc.assert(
      fc.property(
        bundleArb().chain((bundle) => fc.tuple(fc.constant(bundle), findingsArb(bundle))),
        ([bundle, findings]) => {
          expect(Findings.safeParse(findings).success).toBe(true);
          expect(validateCitations(bundle, findings.claims).ok).toBe(true);
        },
      ),
    );
  });

  it("modelOutputArb kinds behave as labelled", () => {
    const seen = new Set<string>();
    fc.assert(
      fc.property(
        bundleArb().chain((bundle) => modelOutputForBundleArb(bundle)),
        (out) => {
          seen.add(out.kind);
          const stripped = out.text.trim().replace(/^```[a-zA-Z]*\n?/, "").replace(/\n?```$/, "");
          if (out.kind === "valid") expect(Answer.safeParse(JSON.parse(out.text)).success).toBe(true);
          if (out.kind === "fenced") expect(Answer.safeParse(JSON.parse(stripped)).success).toBe(true);
          if (out.kind === "malformed") expect(() => JSON.parse(out.text.trim())).toThrow();
          if (out.kind === "schemaViolating") {
            expect(Answer.safeParse(JSON.parse(out.text)).success).toBe(false);
          }
        },
      ),
      { numRuns: 200 },
    );
    expect([...seen].sort()).toEqual(["fenced", "malformed", "schemaViolating", "valid"]);
  });
});
