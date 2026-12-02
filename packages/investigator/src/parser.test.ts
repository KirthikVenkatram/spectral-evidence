import { Answer } from "@spectral/schema";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { parseModelOutput } from "./parser.js";
import { answerArb, claimArb } from "./testing/arbitraries.js";
import { validBundleArb } from "@spectral/schema/testing";

const NOT_JSON = "Model output is not valid JSON.";

const sample: Answer = {
  question: "Why did the pod die?",
  verdict: "OOM",
  claims: [],
  cannotEstablish: ["no previous logs"],
  silent: false,
};

const answers = validBundleArb({ minEvidence: 0, maxEvidence: 4 }).chain((bundle) =>
  answerArb(fc.array(claimArb(bundle).map((g) => g.claim), { maxLength: 3 })),
);

const fenceOpen = fc.constantFrom("```json\n", "```JSON\n", "```\n", "```", "```json ", "``` \n");
const pad = fc.constantFrom("", " ", "\n", "\t", "\r\n", " \n\t ");

describe("parseModelOutput", () => {
  // Feature: investigator, Property 6: The Response_Parser never throws and round-trips valid Answers
  // **Validates: Requirements 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.8, 17.5**
  it("Property 6: never throws on any string", () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.string({ unit: "binary" }),
          fc.string({ unit: "grapheme" }).map((s) => `\`\`\`${s}`),
          fc.string().map((s) => `${s}\`\`\``),
          fc.jsonValue().map((v) => JSON.stringify(v)),
          fc.constant("[".repeat(5000)),
        ),
        (raw) => {
          const out = parseModelOutput(raw);
          expect(typeof out.ok).toBe("boolean");
          if (!out.ok) expect(out.messages.length).toBeGreaterThan(0);
        },
      ),
      { numRuns: 200 },
    );
  });

  // Feature: investigator, Property 6: The Response_Parser never throws and round-trips valid Answers
  // **Validates: Requirements 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.8, 17.5**
  it("Property 6: round-trips valid Answers, fenced or not, with whitespace", () => {
    fc.assert(
      fc.property(
        answers,
        fc.option(fenceOpen, { nil: undefined }),
        pad,
        pad,
        (answer, open, before, after) => {
          const json = JSON.stringify(answer);
          const body = open === undefined ? json : `${open}${json}\n\`\`\``;
          const out = parseModelOutput(`${before}${body}${after}`);
          expect(out).toEqual({ ok: true, answer });
        },
      ),
      { numRuns: 200 },
    );
  });

  it("parses unfenced JSON", () => {
    expect(parseModelOutput(JSON.stringify(sample))).toEqual({ ok: true, answer: sample });
  });

  it("parses fenced JSON with and without a language tag", () => {
    const json = JSON.stringify(sample);
    expect(parseModelOutput(`\`\`\`json\n${json}\n\`\`\``)).toEqual({ ok: true, answer: sample });
    expect(parseModelOutput(`\`\`\`\n${json}\n\`\`\``)).toEqual({ ok: true, answer: sample });
  });

  it("tolerates surrounding whitespace", () => {
    const json = JSON.stringify(sample, null, 2);
    expect(parseModelOutput(`\n\n  ${json}\n\t `)).toEqual({ ok: true, answer: sample });
    expect(parseModelOutput(`  \n\`\`\`json\n${json}\n\`\`\`\n `)).toEqual({ ok: true, answer: sample });
  });

  it("fails without throwing on unpaired fence markers", () => {
    const json = JSON.stringify(sample);
    for (const raw of [`\`\`\`json\n${json}`, `${json}\n\`\`\``, "```", "``````json"]) {
      expect(parseModelOutput(raw)).toEqual({ ok: false, messages: [NOT_JSON] });
    }
  });

  it("fails on the empty and whitespace-only string", () => {
    expect(parseModelOutput("")).toEqual({ ok: false, messages: [NOT_JSON] });
    expect(parseModelOutput("  \n ")).toEqual({ ok: false, messages: [NOT_JSON] });
  });

  it("fails on invalid JSON", () => {
    expect(parseModelOutput("{ not json")).toEqual({ ok: false, messages: [NOT_JSON] });
    expect(parseModelOutput("Here is the answer: {}")).toEqual({ ok: false, messages: [NOT_JSON] });
  });

  it("reports schema violations with a path and no thrown error", () => {
    const out = parseModelOutput(JSON.stringify({ ...sample, verdict: "" }));
    expect(out.ok).toBe(false);
    if (!out.ok) {
      expect(out.messages.length).toBeGreaterThan(0);
      expect(out.messages.every((m) => m.startsWith("Schema issue at "))).toBe(true);
      expect(out.messages.some((m) => m.includes("verdict"))).toBe(true);
    }
  });

  it("reports a root-level schema violation for non-object JSON", () => {
    const out = parseModelOutput("[1, 2]");
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.messages[0]).toContain("(root)");
  });

  it("reports missing fields and unknown keys", () => {
    const { claims: _claims, ...missing } = sample;
    const a = parseModelOutput(JSON.stringify(missing));
    expect(a.ok).toBe(false);
    if (!a.ok) expect(a.messages.some((m) => m.includes("claims"))).toBe(true);
    expect(parseModelOutput(JSON.stringify({ ...sample, extra: 1 })).ok).toBe(false);
  });
});
