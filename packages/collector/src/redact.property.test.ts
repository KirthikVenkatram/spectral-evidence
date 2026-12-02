import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { EventContent, SCHEMA_VERSION } from "@spectral/schema";
import { buildBundle } from "./assemble.js";
import { seededSecretArb } from "./arbitraries.js";
import { redact } from "./redact.js";

// Feature: collector, Property 1: Redaction leaves no seeded secret in the output
// **Validates: Requirements 13.1, 13.2, 16.6**

const chars = (alphabet: string, min: number, max: number): fc.Arbitrary<string> =>
  fc.array(fc.constantFrom(...alphabet.split("")), { minLength: min, maxLength: max }).map((a) => a.join(""));

const UPPER_DIGIT = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
const ALNUM = UPPER_DIGIT + "abcdefghijklmnopqrstuvwxyz";
const URLSAFE = ALNUM + "_-";

// Surrounding text: lowercase words, spaces and newlines. It has no "=", so it
// cannot form an assignment, and it is always separated from the secret by a
// delimiter so word boundaries around the secret hold.
const surroundingArb = chars("abcdefghijklmnopqrstuvwxyz \n", 0, 60);

// Marker prefix keeps seeded values distinguishable from the lowercase surroundings.
const marker = "Zq9";

interface Seeded {
  type: string;
  secret: string; // the value that must not survive
  embedded: string; // what is placed in the text (may include a key or prefix)
  placeholder: string;
}

const awsArb: fc.Arbitrary<Seeded> = fc
  .tuple(fc.constantFrom("AKIA", "ASIA"), chars(UPPER_DIGIT, 16, 16))
  .map(([p, rest]) => {
    const s = p + rest;
    return { type: "aws_access_key", secret: s, embedded: s, placeholder: "[REDACTED:aws_access_key]" };
  });

const bearerArb: fc.Arbitrary<Seeded> = chars(ALNUM, 12, 40).map((t) => {
  const s = marker + t;
  return { type: "bearer_token", secret: s, embedded: `Bearer ${s}`, placeholder: "[REDACTED:bearer_token]" };
});

const jwtArb: fc.Arbitrary<Seeded> = fc
  .tuple(chars(URLSAFE, 5, 30), chars(URLSAFE, 5, 30), chars(URLSAFE, 5, 30))
  .map(([a, b, c]) => {
    const s = `eyJ${a}.${b}.${c}`;
    return { type: "jwt", secret: s, embedded: s, placeholder: "[REDACTED:jwt]" };
  });

const assignmentArb: fc.Arbitrary<Seeded> = fc
  .tuple(fc.constantFrom("password", "token", "secret", "api_key"), chars(ALNUM, 12, 40))
  .map(([key, v]) => {
    const s = marker + v;
    return {
      type: "credential_assignment",
      secret: s,
      embedded: `${key}=${s}`,
      placeholder: "[REDACTED:credential_assignment]",
    };
  });

const pemArb: fc.Arbitrary<Seeded> = fc
  .tuple(
    fc.constantFrom("RSA ", "EC ", "OPENSSH ", ""),
    fc.array(chars(ALNUM, 8, 64), { minLength: 1, maxLength: 5 }),
  )
  .map(([kind, lines]) => {
    const s = `-----BEGIN ${kind}PRIVATE KEY-----\n${lines.join("\n")}\n-----END ${kind}PRIVATE KEY-----`;
    return { type: "pem_private_key", secret: s, embedded: s, placeholder: "[REDACTED:pem_private_key]" };
  });

const perType: Record<string, fc.Arbitrary<Seeded>> = {
  aws_access_key: awsArb,
  bearer_token: bearerArb,
  jwt: jwtArb,
  credential_assignment: assignmentArb,
  pem_private_key: pemArb,
};

describe("Property 1: Redaction leaves no seeded secret in the output", () => {
  for (const [type, arb] of Object.entries(perType)) {
    it(`removes a seeded ${type} at a random offset and emits its placeholder`, () => {
      fc.assert(
        fc.property(arb, surroundingArb, surroundingArb, (seeded, before, after) => {
          const input = `${before}\n${seeded.embedded}\n${after}`;
          const { text, count } = redact(input);
          expect(text).not.toContain(seeded.secret);
          expect(text).toContain(seeded.placeholder);
          expect(count).toBeGreaterThanOrEqual(1);
        }),
        { numRuns: 100 },
      );
    });
  }

  it("removes every seeded secret when all five types are embedded in one text", () => {
    fc.assert(
      fc.property(
        awsArb,
        bearerArb,
        jwtArb,
        assignmentArb,
        pemArb,
        fc.array(surroundingArb, { minLength: 6, maxLength: 6 }),
        (a, b, j, c, p, gaps) => {
          const all = [a, b, j, c, p];
          const input = all.map((s, i) => `${gaps[i]}\n${s.embedded}\n`).join("") + gaps[5];
          const { text } = redact(input);
          for (const s of all) {
            expect(text).not.toContain(s.secret);
            expect(text).toContain(s.placeholder);
          }
        },
      ),
      { numRuns: 100 },
    );
  });
});

// Feature: collector, Property 2: Redaction is idempotent
// **Validates: Requirements 13.7, 16.7**

const fragmentArb: fc.Arbitrary<string> = fc.oneof(
  fc.string({ maxLength: 40 }),
  surroundingArb,
  fc.constantFrom("Bearer ", "password=", "token = ", "eyJ", "AKIA", "[REDACTED:jwt]", "-----BEGIN PRIVATE KEY-----", "\n"),
  ...Object.values(perType).map((arb) => arb.map((s) => s.embedded)),
);

const mixedTextArb: fc.Arbitrary<string> = fc
  .array(fragmentArb, { maxLength: 8 })
  .map((parts) => parts.join(""));

describe("Property 2: Redaction is idempotent", () => {
  it("redacting redacted text changes nothing and adds zero to the count", () => {
    fc.assert(
      fc.property(fc.oneof(fc.string({ maxLength: 200 }), mixedTextArb), (t) => {
        const once = redact(t);
        const twice = redact(once.text);
        expect(twice.text).toBe(once.text);
        expect(twice.count).toBe(0);
      }),
      { numRuns: 200 },
    );
  });
});

// Feature: collector, Property 11: Event redaction preserves valid JSON and removes seeded secrets
// **Validates: Requirements 13.2, 13.4, 13.5, 13.6, 13.8, 6.4**

const TS = "2026-10-31T23:12:10Z";

// No "b" so filler can never spell "bearer"; no "=" so it cannot form an assignment.
const plainArb = chars("acdfghijklmnopqrstuvwxyz ", 0, 20);
const edgeArb = fc.constantFrom('"', "\\", "'", " ", "\n", '\\"', "\\\\");

interface EventString {
  value: string;
  seed: string | null;
}

// A string value holding at most one seed, flanked by quotes, backslashes and whitespace.
// One seed per value keeps the expected replacement count exact.
const eventStringArb: fc.Arbitrary<EventString> = fc.oneof(
  plainArb.map((value) => ({ value, seed: null })),
  fc
    .tuple(plainArb, edgeArb, seededSecretArb, edgeArb, plainArb)
    .map(([a, e1, s, e2, b]) => ({ value: `${a}${e1}${s.snippet}${e2}${b}`, seed: s.secret })),
);

interface GeneratedEvent {
  event: Record<string, unknown>;
  seeds: string[];
  seededCount: number;
}

const eventArb: fc.Arbitrary<GeneratedEvent> = fc
  .record({
    type: eventStringArb,
    reason: eventStringArb,
    message: eventStringArb,
    note: eventStringArb,
    list: fc.array(eventStringArb, { maxLength: 3 }),
    count: fc.integer({ min: 0, max: 50 }),
    flag: fc.boolean(),
    tsPick: fc.constantFrom(0, 1, 2),
  })
  .map((r) => {
    const strings = [r.type, r.reason, r.message, r.note, ...r.list];
    const ts = (i: number): string | null => (r.tsPick === i ? TS : null);
    return {
      event: {
        type: r.type.value,
        reason: r.reason.value,
        message: r.message.value,
        firstTimestamp: ts(0),
        lastTimestamp: ts(1),
        eventTime: ts(2),
        count: r.count,
        flag: r.flag,
        extra: { note: r.note.value, list: r.list.map((s) => s.value), nothing: null },
      },
      seeds: strings.flatMap((s) => (s.seed === null ? [] : [s.seed])),
      seededCount: strings.filter((s) => s.seed !== null).length,
    };
  });

function keyPaths(value: unknown, prefix = ""): string[] {
  if (Array.isArray(value)) return value.flatMap((v, i) => keyPaths(v, `${prefix}[${i}]`));
  if (value !== null && typeof value === "object") {
    return Object.entries(value).flatMap(([k, v]) => [`${prefix}.${k}`, ...keyPaths(v, `${prefix}.${k}`)]);
  }
  return [];
}

function stringValues(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(stringValues);
  if (value !== null && typeof value === "object") return Object.values(value).flatMap(stringValues);
  return [];
}

describe("Property 11: Event redaction preserves valid JSON and removes seeded secrets", () => {
  it("keeps event content valid, seed-free, same-keyed, and counts exactly the replacements", () => {
    fc.assert(
      fc.property(fc.array(eventArb, { minLength: 1, maxLength: 3 }), (events) => {
        const { bundle, redactedCount } = buildBundle({
          schemaVersion: SCHEMA_VERSION,
          bundleId: "bundle-1",
          collectedAt: TS,
          cluster: "kind-test",
          namespace: "crypt",
          pod: { name: "ghost-1", uid: "uid-1", node: "node-1", labels: {}, ownerReferences: [] },
          trigger: "container_terminated",
          rawEvidence: events.map((e) => ({
            kind: "event" as const,
            source: "events involvedObject.name=ghost-1",
            capturedAt: TS,
            timing: "after_termination" as const,
            content: JSON.stringify(e.event),
          })),
          missingEvidence: [],
        });

        expect(bundle.evidence).toHaveLength(events.length);
        events.forEach((e, i) => {
          const parsed: unknown = JSON.parse(bundle.evidence[i]!.content);
          expect(EventContent.safeParse(parsed).success).toBe(true);
          const strings = stringValues(parsed);
          for (const seed of e.seeds) {
            for (const s of strings) expect(s).not.toContain(seed);
          }
          expect(keyPaths(parsed)).toEqual(keyPaths(e.event));
        });
        const expected = events.reduce((n, e) => n + e.seededCount, 0);
        expect(redactedCount).toBe(expected);
        expect(bundle.redaction.redactedCount).toBe(expected);
      }),
      { numRuns: 200 },
    );
  });
});
