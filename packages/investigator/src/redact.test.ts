import { readFileSync } from "node:fs";
import { parseBundle, type EvidenceBundle } from "@spectral/schema";
import { describe, expect, it } from "vitest";
import { redactEvidence } from "./redact.js";
import { fakeAwsKey, fakePasswordLine } from "./testing/fake-secrets.js";

const fixtureUrl = new URL("../../../fixtures/captured/oom-ghost.json", import.meta.url);

function loadBundle(): EvidenceBundle {
  const parsed = parseBundle(JSON.parse(readFileSync(fixtureUrl, "utf8")));
  if (!parsed.success) throw new Error("fixture failed to parse");
  return parsed.data;
}

// Synthetic secret shapes only.
const AWS_KEY = fakeAwsKey();
const PW = fakePasswordLine();
const PASSWORD_LINE = PW.line;

function withContents(bundle: EvidenceBundle, contents: string[]): EvidenceBundle {
  return {
    ...bundle,
    evidence: bundle.evidence.map((e, i) => (i < contents.length ? { ...e, content: contents[i] as string } : e)),
  };
}

describe("redactEvidence (Requirements 8.1, 8.2, 8.3)", () => {
  it("removes secrets from content and counts the changed items", () => {
    const base = loadBundle();
    const bundle = withContents(base, [`key ${AWS_KEY} here`, `config\n${PASSWORD_LINE}\n`]);
    const { bundle: out, changedCount } = redactEvidence(bundle);

    expect(changedCount).toBe(2);
    const text = out.evidence.map((e) => e.content).join("\n");
    expect(text).not.toContain(AWS_KEY);
    expect(text).not.toContain(PW.value);
  });

  it("reports zero changes when nothing is secret", () => {
    const bundle = withContents(loadBundle(), ["plain text one", "plain text two"]);
    const { bundle: out, changedCount } = redactEvidence(bundle);
    expect(changedCount).toBe(0);
    expect(out.evidence.map((e) => e.content)).toEqual(bundle.evidence.map((e) => e.content));
  });

  it("counts an item once however many secrets it holds", () => {
    const bundle = withContents(loadBundle(), [`${AWS_KEY}\n${PASSWORD_LINE}`]);
    expect(redactEvidence(bundle).changedCount).toBe(1);
  });

  it("does not mutate the input bundle and returns new objects", () => {
    const bundle = withContents(loadBundle(), [`key ${AWS_KEY}`]);
    const before = structuredClone(bundle);
    const { bundle: out } = redactEvidence(bundle);

    expect(bundle).toEqual(before);
    expect(out).not.toBe(bundle);
    expect(out.evidence).not.toBe(bundle.evidence);
    expect(out.evidence[0]).not.toBe(bundle.evidence[0]);
  });

  it("changes only content and keeps every other field", () => {
    const bundle = withContents(loadBundle(), [`key ${AWS_KEY}`]);
    const { bundle: out } = redactEvidence(bundle);
    expect({ ...out, evidence: [] }).toEqual({ ...bundle, evidence: [] });
    out.evidence.forEach((item, i) => {
      const { content: _a, ...rest } = item;
      const { content: _b, ...origRest } = bundle.evidence[i] as (typeof bundle.evidence)[number];
      expect(rest).toEqual(origRest);
    });
  });

  // The stderr warning (a count only) is emitted by `investigate` and is tested with task 10.1.
  it("exposes only a number for the warning, never the secret text", () => {
    const bundle = withContents(loadBundle(), [`key ${AWS_KEY}`]);
    const { changedCount } = redactEvidence(bundle);
    expect(typeof changedCount).toBe("number");
    expect(`${changedCount} item(s) redacted`).not.toContain(AWS_KEY);
  });
});
