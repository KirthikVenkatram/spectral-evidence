import type { EvidenceBundle, EvidenceItem } from "@spectral/schema";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { buildPrompt } from "./prompt.js";
import { redactEvidence } from "./redact.js";
import { bundleArb, findingsArb } from "./testing/arbitraries.js";

// All secrets below are synthetic. Each carries a distinctive "zq9" marker so a match in the
// rendered prompt can only come from the planted secret.

type Seeded = {
  /** Text planted in an evidence item. */
  embedded: string;
  /** Substrings that must not appear in the prompt. */
  raw: string[];
};

const chars = (alphabet: string, min: number, max: number): fc.Arbitrary<string> =>
  fc.array(fc.constantFrom(...alphabet), { minLength: min, maxLength: max }).map((a) => a.join(""));

const ALNUM = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
const UPPER_DIGIT = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
const URLSAFE = `${ALNUM}_-`;
const TOKEN = `${ALNUM}-._~+/`;
const B64 = `${ALNUM}+/`;

const awsArb: fc.Arbitrary<Seeded> = fc
  .tuple(fc.constantFrom("AKIA", "ASIA"), chars(UPPER_DIGIT, 16, 16))
  .map(([p, rest]) => {
    const s = p + rest;
    return { embedded: `aws key ${s} found`, raw: [s] };
  });

const bearerArb: fc.Arbitrary<Seeded> = chars(TOKEN, 12, 40).map((t) => {
  const s = `zq9${t}`;
  return { embedded: `Authorization: Bearer ${s}`, raw: [s] };
});

const jwtArb: fc.Arbitrary<Seeded> = fc
  .tuple(chars(URLSAFE, 8, 30), chars(URLSAFE, 8, 30), chars(URLSAFE, 8, 30))
  .map(([a, b, c]) => {
    const s = `eyJzq9${a}.${b}.${c}`;
    return { embedded: `token was ${s} here`, raw: [s] };
  });

const assignmentArb: fc.Arbitrary<Seeded> = fc
  .tuple(fc.constantFrom("password", "token", "secret", "api_key", "PASSWORD", "API_KEY"), chars(ALNUM, 12, 30))
  .map(([key, v]) => {
    const s = `zq9${v}`;
    return { embedded: `${key}=${s}`, raw: [s] };
  });

const pemArb: fc.Arbitrary<Seeded> = fc
  .tuple(fc.constantFrom("", "RSA ", "EC "), fc.array(chars(B64, 20, 40), { minLength: 1, maxLength: 4 }))
  .map(([kind, lines]) => {
    const body = lines.map((l, i) => (i === 0 ? `zq9${l}` : l));
    const s = `-----BEGIN ${kind}PRIVATE KEY-----\n${body.join("\n")}\n-----END ${kind}PRIVATE KEY-----`;
    return { embedded: s, raw: [...body, s] };
  });

const perType: Record<string, fc.Arbitrary<Seeded>> = {
  aws: awsArb,
  bearer: bearerArb,
  jwt: jwtArb,
  assignment: assignmentArb,
  pem: pemArb,
};

const seededArb: fc.Arbitrary<Seeded> = fc.oneof(...Object.values(perType));

function withSecretItems(bundle: EvidenceBundle, seeds: Seeded[]): EvidenceBundle {
  const base = bundle.evidence[0] as EvidenceItem;
  const added: EvidenceItem[] = seeds.map((s, i) => ({
    ...base,
    id: `E9${i}`,
    content: `before\n${s.embedded}\nafter`,
  }));
  return { ...bundle, evidence: [...bundle.evidence, ...added] };
}

describe("Feature: investigator, Property 8: Redacted evidence text never reaches the rendered prompt", () => {
  const scenarioArb = fc
    .tuple(bundleArb({ variant: "plain" }), fc.array(seededArb, { minLength: 1, maxLength: 4 }))
    .map(([bundle, seeds]) => ({ seeds, bundle: withSecretItems(bundle, seeds) }))
    .chain(({ seeds, bundle }) => {
      const redacted = redactEvidence(bundle);
      return findingsArb(redacted.bundle).map((findings) => ({ seeds, bundle, redacted, findings }));
    });

  it("no raw secret appears in any prompt message, for generated findings", () => {
    fc.assert(
      fc.property(scenarioArb, fc.string({ maxLength: 40 }), ({ seeds, redacted, findings }, question) => {
        expect(redacted.changedCount).toBeGreaterThanOrEqual(1);
        const messages = buildPrompt({ bundle: redacted.bundle, findings, question });
        const text = messages.map((m) => m.content).join("\n");
        for (const seed of seeds) {
          for (const raw of seed.raw) expect(text.includes(raw)).toBe(false);
        }
      }),
      { numRuns: 100 },
    );
  });

  it("no raw secret appears with a stub Findings and a retry block", () => {
    fc.assert(
      fc.property(scenarioArb, ({ seeds, redacted }) => {
        const stub = { verdict: "UNKNOWN" as const, claims: [], cannotEstablish: [] };
        const messages = buildPrompt({
          bundle: redacted.bundle,
          findings: stub,
          question: "Why did it die?",
          retry: { previousMessages: [], failureMessages: ["claim c1: unknown evidence id E999"] },
        });
        const text = messages.map((m) => m.content).join("\n");
        for (const seed of seeds) {
          for (const raw of seed.raw) expect(text.includes(raw)).toBe(false);
        }
      }),
      { numRuns: 100 },
    );
  });
});
